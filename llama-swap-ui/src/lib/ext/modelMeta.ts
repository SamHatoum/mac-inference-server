// Local extension: per-model metadata from /v1/models (meta.llamaswap), e.g. the
// thinking profile gen_config.py writes. Loaded once, refreshed on demand.
import { writable, get } from "svelte/store";
import { apiUrl } from "../apiPath";
import { playgroundSessionHeaders } from "../playgroundSession";

export type ThinkingProfile =
  | { mode: "toggle"; budget?: boolean }
  | { mode: "levels"; levels: string[]; default: string; budget?: boolean }
  | { mode: "dial"; min: number; max: number; step: number; default: number; budget?: boolean }
  | { mode: "always"; budget?: boolean }
  | { mode: "none" };

export interface ModelMeta {
  id: string;
  aliases: string[];
  thinking?: ThinkingProfile;
  [key: string]: unknown;
}

export const modelMeta = writable<Record<string, ModelMeta>>({});
let loading: Promise<void> | null = null;

export function loadModelMeta(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = (async () => {
    try {
      const r = await fetch(apiUrl("/v1/models"), { headers: { ...playgroundSessionHeaders } });
      if (!r.ok) return;
      const j = await r.json();
      const out: Record<string, ModelMeta> = {};
      for (const m of j?.data ?? []) {
        const ls = m?.meta?.llamaswap ?? {};
        const meta: ModelMeta = { ...ls, id: m.id, aliases: Array.isArray(ls.aliases) ? ls.aliases : [] };
        out[m.id] = meta;
        for (const a of meta.aliases) out[a] ??= meta;
      }
      modelMeta.set(out);
    } catch {
      /* the controls fall back to generic ones */
    }
  })();
  return loading;
}

export function metaFor(id: string): ModelMeta | undefined {
  return get(modelMeta)[id];
}
