// Local extension: one client for the three decision-model servers on this box.
//   jevstyle : jev-style serve      POST /v1/systemone, images in `assets` + TypeSafe header
//   llamacpp : patched llama-server POST /v1/systemone, images as `images: [dataURL]`, scores need 6 levels
//   w1       : W1-JEV server        POST /v1/chat/completions, system = schema JSON, user = state JSON
import { playgroundSessionHeaders } from "../playgroundSession";
import { chatUrl, errorText, jsonHeaders, upstreamUrl } from "./upstream";

export type DecisionServer = "jevstyle" | "llamacpp" | "w1";
export type QuestionType = "choice" | "noul" | "score";

export interface Question {
  id: string;
  type: QuestionType;
  instructions: string;
  /** choice: "name" or "name: description" per line; score: one level per line, lowest first. */
  options: string;
}

export interface Answer {
  id: string;
  type: QuestionType;
  headline: string;
  confidence: number | null;
  /** label -> probability, in the order the options were given. */
  probabilities: [string, number][];
}

export interface DecisionResult {
  answers: Answer[];
  raw: unknown;
  request: unknown;
  ms: number;
  server: DecisionServer;
}

const kinds = new Map<string, DecisionServer>();

export async function detectServer(modelId: string, signal?: AbortSignal): Promise<DecisionServer> {
  const known = kinds.get(modelId);
  if (known) return known;
  let kind: DecisionServer = "llamacpp";
  const hz = await fetch(upstreamUrl(modelId, "healthz"), { headers: playgroundSessionHeaders, signal });
  if (hz.ok) {
    try {
      const j = await hz.json();
      if (j && typeof j === "object" && "backend" in j) kind = "jevstyle";
    } catch {
      /* not jev-style */
    }
  }
  if (kind !== "jevstyle") {
    const h = await fetch(upstreamUrl(modelId, "health"), { headers: playgroundSessionHeaders, signal });
    if (h.ok) {
      try {
        const j = await h.json();
        if (j?.model === "w1-jev") kind = "w1";
      } catch {
        /* llama-server */
      }
    }
  }
  kinds.set(modelId, kind);
  return kind;
}

export function lines(text: string): string[] {
  return text.split("\n").map((l) => l.trim()).filter(Boolean);
}

function choiceOptions(q: Question): { name: string; description: string | null }[] {
  return lines(q.options).map((l) => {
    const i = l.indexOf(":");
    return i > 0 ? { name: l.slice(0, i).trim(), description: l.slice(i + 1).trim() || null } : { name: l, description: null };
  });
}

/** Problems to fix before sending, per question id. */
export function validate(questions: Question[], server: DecisionServer | null): Record<string, string> {
  const problems: Record<string, string> = {};
  const seen = new Set<string>();
  for (const q of questions) {
    if (!q.id.trim() || /[:\n]/.test(q.id)) problems[q.id] = "Give it an id without ':'";
    else if (seen.has(q.id)) problems[q.id] = "Duplicate id";
    seen.add(q.id);
    if (!q.instructions.trim()) problems[q.id] ??= "Add the question text";
    if (q.type === "choice" && choiceOptions(q).length < 2) problems[q.id] ??= "Needs at least two options";
    if (q.type === "score") {
      const n = lines(q.options).length;
      if (n < 2) problems[q.id] ??= "Needs at least two levels";
      else if (server === "llamacpp" && n !== 6) problems[q.id] ??= `This model needs exactly 6 levels (has ${n})`;
    }
  }
  return problems;
}

function systemoneBody(state: unknown, questions: Question[]): Record<string, unknown> {
  const qs: Record<string, unknown> = {};
  for (const q of questions) {
    const base = { type: q.type, instructions: q.instructions };
    if (q.type === "choice") qs[q.id] = { ...base, criteria: Object.fromEntries(choiceOptions(q).map((o) => [o.name, o.description])) };
    else if (q.type === "score") qs[q.id] = { ...base, criteria: lines(q.options) };
    else qs[q.id] = base;
  }
  return { state, questions: qs };
}

function w1Schema(questions: Question[]): unknown {
  return {
    questions: questions.map((q) => {
      const base = { id: q.id, type: q.type, instructions: q.instructions };
      if (q.type === "choice") return { ...base, options: choiceOptions(q).map((o) => (o.description ? o : o.name)) };
      if (q.type === "score") return { ...base, levels: lines(q.options) };
      return base;
    }),
  };
}

function parseState(text: string): unknown {
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    try {
      return JSON.parse(t);
    } catch {
      /* plain text */
    }
  }
  return text;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normalize(questions: Question[], answers: Record<string, any>): Answer[] {
  return questions.map((q) => {
    const a = answers?.[q.id] ?? {};
    const probs: Record<string, number> = a.probabilities ?? {};
    let ordered: [string, number][] = [];
    let headline = "—";
    if (q.type === "noul") {
      const yes = typeof a.noul === "number" ? a.noul : (probs.yes ?? probs.true ?? 0);
      ordered = [["Yes", yes], ["No", 1 - yes]];
      headline = yes >= 0.5 ? `Yes (${Math.round(yes * 100)}%)` : `No (${Math.round((1 - yes) * 100)}%)`;
    } else if (q.type === "choice") {
      ordered = choiceOptions(q).map((o) => [o.name, probs[o.name] ?? 0]);
      headline = a.choice ?? ordered.slice().sort((x, y) => y[1] - x[1])[0]?.[0] ?? "—";
    } else {
      const levels = lines(q.options);
      const legend: Record<string, string> = a.legend ?? {};
      ordered = levels.map((label, i) => [label, probs[String(i)] ?? probs[label] ?? probs[legend[String(i)]] ?? 0]);
      const expected = ordered.reduce((s, [, p], i) => s + p * i, 0);
      const best = ordered.slice().sort((x, y) => y[1] - x[1])[0]?.[0] ?? "—";
      headline = `${best} (score ${expected.toFixed(2)} of ${levels.length - 1})`;
    }
    return { id: q.id, type: q.type, headline, confidence: typeof a.confidence === "number" ? a.confidence : null, probabilities: ordered };
  });
}

export async function decide(
  modelId: string,
  stateText: string,
  image: string | null,
  questions: Question[],
  signal: AbortSignal
): Promise<DecisionResult> {
  const server = await detectServer(modelId, signal);
  let state = parseState(stateText);
  const t0 = performance.now();
  let url: string;
  let body: Record<string, unknown>;
  const headers: Record<string, string> = { ...jsonHeaders };

  if (server === "w1") {
    if (image) throw new Error("W1-JEV reads text only");
    url = chatUrl();
    body = {
      model: modelId,
      messages: [
        { role: "system", content: JSON.stringify(w1Schema(questions)) },
        { role: "user", content: typeof state === "string" ? JSON.stringify({ text: state }) : JSON.stringify(state) },
      ],
    };
  } else {
    url = upstreamUrl(modelId, "v1/systemone");
    if (image && server === "jevstyle") {
      const fmt = image.startsWith("data:image/png") ? "png" : "jpg";
      state = typeof state === "string" ? { text: state, image: "img1" } : { ...(state as object), image: "img1" };
      body = { ...systemoneBody(state, questions), assets: { img1: { type: "image", format: fmt, data_base64: image.slice(image.indexOf(",") + 1) } } };
      headers["TypeSafe-Danger-Zone-Images"] = "true";
    } else {
      body = systemoneBody(state, questions);
      if (image) body.images = [image];
    }
  }

  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
  if (!response.ok) throw new Error(await errorText(response));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let raw: any = await response.json();
  const ms = performance.now() - t0;
  let answers = raw?.answers;
  if (server === "w1") {
    const content = raw?.choices?.[0]?.message?.content;
    const inner = typeof content === "string" ? JSON.parse(content) : content;
    answers = inner?.answers;
    raw = { ...raw, parsed_content: inner };
  }
  const shown = JSON.parse(JSON.stringify(body));
  if (shown.assets?.img1) shown.assets.img1.data_base64 = "…";
  if (Array.isArray(shown.images)) shown.images = shown.images.map(() => "data:image/…");
  return { answers: normalize(questions, answers ?? {}), raw, request: shown, ms, server };
}
