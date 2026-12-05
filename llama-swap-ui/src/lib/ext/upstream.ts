// Local extension (not upstream llama-swap): helpers shared by the Video,
// Structured and Decide playground tabs.
import { writable } from "svelte/store";
import { apiUrl } from "../apiPath";
import { modelServerPath } from "../modelUtils";
import { playgroundSessionHeaders } from "../playgroundSession";

export const extBusy = {
  video: writable(false),
  structured: writable(false),
  decide: writable(false),
  images: writable(false),
  speech: writable(false),
  transcript: writable(false),
};

export const jsonHeaders = { "Content-Type": "application/json", ...playgroundSessionHeaders };

/** Read an error body into a short message. */
export async function errorText(response: Response): Promise<string> {
  let detail = "";
  try {
    const text = await response.text();
    try {
      const j = JSON.parse(text);
      detail = j?.error?.message ?? j?.error ?? j?.detail ?? j?.message ?? text;
      if (typeof detail !== "string") detail = JSON.stringify(detail);
    } catch {
      detail = text;
    }
  } catch {
    /* ignore */
  }
  detail = detail.trim().slice(0, 400);
  return `${response.status} ${response.statusText}${detail ? `: ${detail}` : ""}`;
}

/** URL for a path on the model's own server, via llama-swap's /upstream route. */
export function upstreamUrl(modelId: string, path: string): string {
  return modelServerPath(modelId) + path.replace(/^\//, "");
}

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal, extraHeaders: Record<string, string> = {}): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { ...jsonHeaders, ...extraHeaders },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(await errorText(response));
  return response.json() as Promise<T>;
}

export function chatUrl(): string {
  return apiUrl("/v1/chat/completions");
}

const realIds = new Map<string, string>();

/**
 * The model name the upstream server itself uses. /upstream/<id>/ passes the
 * body through untouched, so requests there must name the backend's own model.
 */
export async function upstreamModelName(modelId: string, signal?: AbortSignal): Promise<string> {
  const cached = realIds.get(modelId);
  if (cached) return cached;
  const response = await fetch(upstreamUrl(modelId, "v1/models"), { headers: playgroundSessionHeaders, signal });
  if (!response.ok) throw new Error(await errorText(response));
  const body = await response.json();
  const id = body?.data?.[0]?.id;
  if (typeof id !== "string") throw new Error("The model server did not report its model name");
  realIds.set(modelId, id);
  return id;
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsDataURL(file);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function formatSeconds(ms: number): string {
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

/**
 * Upstream keeps one conversation by default, which hides the History button.
 * Keep 50 instead, and lift a stored limit of 1 (the old default) once; a
 * deliberate 0 ("don't keep history") is left alone.
 */
export const EXT_HISTORY_LIMIT = 50;
export function bumpHistoryLimit(history: { limit: { subscribe: (fn: (v: number) => void) => () => void }; setLimit: (n: number) => unknown }, namespace: string): void {
  if (typeof window === "undefined") return;
  const flag = `${namespace}-history-limit-ext`;
  try {
    if (localStorage.getItem(flag)) return;
    let current = 0;
    history.limit.subscribe((v) => (current = v))();
    if (current === 1) void history.setLimit(EXT_HISTORY_LIMIT);
    localStorage.setItem(flag, "1");
  } catch {
    /* storage unavailable */
  }
}
