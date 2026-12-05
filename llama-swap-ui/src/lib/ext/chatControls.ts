// Local extension: the Chat tab's extra controls (output format, tools,
// thinking, seed/stop/penalties) and how they turn into request fields.
import { get } from "svelte/store";
import { persistentStore } from "../../stores/persistent";
import { SCHEMA_TEMPLATES, TOOL_TEMPLATES, type ToolDef } from "./schemaFields";
import { metaFor, type ThinkingProfile } from "./modelMeta";

export type FormatMode = "text" | "json_object" | "json_schema";
export type Thinking = "auto" | "on" | "off";
export type ToolChoice = "auto" | "required" | "none";

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

export const formatMode = persistentStore<FormatMode>("chat-ext-format", "text");
export const schemaText = persistentStore<string>("chat-ext-schema", pretty(SCHEMA_TEMPLATES[0].schema));
export const schemaName = persistentStore<string>("chat-ext-schema-name", SCHEMA_TEMPLATES[0].name);
export const toolsOn = persistentStore<boolean>("chat-ext-tools-on", false);
export const toolsText = persistentStore<string>("chat-ext-tools", pretty([TOOL_TEMPLATES[0].tool, TOOL_TEMPLATES[2].tool]));
export const toolChoice = persistentStore<ToolChoice>("chat-ext-tool-choice", "auto");
/** Fallback control for models without a thinking profile. */
export const thinking = persistentStore<Thinking>("chat-ext-thinking", "auto");
/** Per model: "auto" (model default), "on"/"off", an effort level, or a dial value. */
export const thinkingByModel = persistentStore<Record<string, string | number>>("chat-ext-thinking-by-model", {});
/** Per model: max thinking tokens (0 = no cap). */
export const thinkingBudget = persistentStore<Record<string, number>>("chat-ext-thinking-budget", {});

export function thinkingProfile(model: string): ThinkingProfile | undefined {
  return metaFor(model)?.thinking;
}

/** Request fields for the chosen thinking setting of `model`. */
export function thinkingFields(model: string): { kwargs: Record<string, unknown>; top: Record<string, unknown> } {
  const kwargs: Record<string, unknown> = {};
  const top: Record<string, unknown> = {};
  const p = thinkingProfile(model);
  const v = get(thinkingByModel)[model] ?? "auto";
  if (!p) {
    const th = get(thinking);
    if (th !== "auto") kwargs.enable_thinking = th === "on";
    return { kwargs, top };
  }
  if (p.mode === "toggle" && (v === "on" || v === "off")) kwargs.enable_thinking = v === "on";
  if (p.mode === "levels" && v !== "auto" && p.levels.includes(String(v))) {
    if (v === "off") kwargs.enable_thinking = false;
    else kwargs.reasoning_effort = v;
  }
  if (p.mode === "dial" && typeof v === "number") kwargs.reasoning_effort = v;
  const budget = get(thinkingBudget)[model] ?? 0;
  const thinkingOff = v === "off" || v === "none";
  if ("budget" in p && p.budget && budget > 0 && !thinkingOff) top.thinking_budget = budget;
  return { kwargs, top };
}
export const extraParams = persistentStore<Record<string, string>>("chat-ext-params", {
  seed: "",
  stop: "",
  presence_penalty: "",
  frequency_penalty: "",
});
export const controlsOpen = persistentStore<boolean>("chat-ext-controls-open", true);

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Invalid JSON" };
  }
}

export function parseTools(text: string): { ok: true; value: ToolDef[] } | { ok: false; error: string } {
  const p = parseJson(text);
  if (!p.ok) return p;
  if (!Array.isArray(p.value)) return { ok: false, error: "Tools must be a list" };
  for (const t of p.value as ToolDef[]) {
    if (!t?.function?.name) return { ok: false, error: "Every tool needs a function name" };
  }
  return { ok: true, value: p.value as ToolDef[] };
}

export interface ChatExtras {
  /** Merged into the /v1/chat/completions body. */
  extra: Record<string, unknown>;
  tools?: { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }[];
  tool_choice?: ToolChoice;
  /** Remembered on the reply so it can be checked. */
  format?: "json_object" | "json_schema";
  schema?: unknown;
  /** Why sending is blocked, if it is. */
  problem?: string;
}

/** The request fields the controls ask for. Only /v1/chat/completions carries them. */
export function currentExtras(model = ""): ChatExtras {
  const out: ChatExtras = { extra: {} };
  const mode = get(formatMode);
  if (mode === "json_object") {
    out.extra.response_format = { type: "json_object" };
    out.format = "json_object";
  } else if (mode === "json_schema") {
    const p = parseJson(get(schemaText));
    if (!p.ok) return { ...out, problem: `Output schema is not valid JSON: ${p.error}` };
    out.extra.response_format = {
      type: "json_schema",
      json_schema: { name: get(schemaName).trim() || "response", schema: p.value, strict: true },
    };
    out.format = "json_schema";
    out.schema = p.value;
  }
  if (get(toolsOn)) {
    const t = parseTools(get(toolsText));
    if (!t.ok) return { ...out, problem: `Tools: ${t.error}` };
    if (t.value.length) {
      out.tools = t.value.map((x) => ({
        type: "function",
        function: { name: x.function.name, description: x.function.description ?? "", parameters: x.function.parameters ?? { type: "object", properties: {} } },
      }));
      out.tool_choice = get(toolChoice);
    }
  }
  const tf = thinkingFields(model);
  if (Object.keys(tf.kwargs).length) out.extra.chat_template_kwargs = tf.kwargs;
  Object.assign(out.extra, tf.top);
  const p = get(extraParams);
  if (p.seed?.trim()) out.extra.seed = Math.round(Number(p.seed));
  if (p.stop?.trim()) out.extra.stop = p.stop.split(",").map((s) => s.trim()).filter(Boolean);
  for (const k of ["presence_penalty", "frequency_penalty"]) if (p[k]?.trim()) out.extra[k] = Number(p[k]);
  return out;
}
