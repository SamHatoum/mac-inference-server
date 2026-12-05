// Local extension: saved generations (video clips, images, speech, transcripts)
// in this browser's IndexedDB, so the media tabs keep a history like Chat does.
import { openDB, type IDBPDatabase } from "idb";
import { writable } from "svelte/store";

export type MediaKind = "video" | "image" | "speech" | "transcript";

export interface MediaItem {
  id: number;
  kind: MediaKind;
  createdAt: number;
  model: string;
  /** Prompt, spoken text, or the transcribed file's name. */
  title: string;
  /** One-line description shown under the title. */
  info: string;
  /** Settings the item was made with, to reuse them. */
  settings: Record<string, unknown>;
  /** The output itself (absent for text-only items). */
  blob?: Blob;
  /** Text output (transcripts). */
  text?: string;
  /** Small data-URL preview for the menu. */
  thumb?: string;
}

/** Newest kept per kind; older ones are pruned on save. */
export const MEDIA_HISTORY_LIMIT = 100;
/** Bumped on every change so open menus refresh. */
export const mediaHistoryVersion = writable(0);

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  dbp ??= openDB("llama-swap-ext-media", 1, {
    upgrade(d) {
      const s = d.createObjectStore("items", { keyPath: "id" });
      s.createIndex("byKind", ["kind", "createdAt"]);
    },
  });
  return dbp;
}

export async function saveMedia(item: Omit<MediaItem, "id" | "createdAt"> & { id?: number }): Promise<MediaItem> {
  const full: MediaItem = { ...item, id: item.id ?? Date.now() + Math.random(), createdAt: Date.now() };
  try {
    const d = await db();
    await d.put("items", full);
    const keys = await d.getAllKeysFromIndex("items", "byKind", IDBKeyRange.bound([item.kind, 0], [item.kind, Infinity]));
    for (const k of keys.slice(0, Math.max(0, keys.length - MEDIA_HISTORY_LIMIT))) await d.delete("items", k);
    mediaHistoryVersion.update((v) => v + 1);
  } catch {
    /* private window or storage full: the item still shows for this session */
  }
  return full;
}

export async function listMedia(kind: MediaKind): Promise<MediaItem[]> {
  try {
    const d = await db();
    const rows = (await d.getAllFromIndex("items", "byKind", IDBKeyRange.bound([kind, 0], [kind, Infinity]))) as MediaItem[];
    return rows.reverse();
  } catch {
    return [];
  }
}

export async function deleteMedia(id: number): Promise<void> {
  try {
    await (await db()).delete("items", id);
    mediaHistoryVersion.update((v) => v + 1);
  } catch {
    /* ignore */
  }
}

export async function clearMedia(kind: MediaKind): Promise<void> {
  for (const it of await listMedia(kind)) await deleteMedia(it.id);
}

/** A small JPEG preview of an image or a video's first frame. */
export async function thumbnail(src: Blob, kind: "image" | "video", size = 96): Promise<string | undefined> {
  try {
    const url = URL.createObjectURL(src);
    let el: HTMLImageElement | HTMLVideoElement;
    if (kind === "image") {
      const img = new Image();
      img.src = url;
      await img.decode();
      el = img;
    } else {
      const v = document.createElement("video");
      v.muted = true;
      v.src = url;
      await new Promise<void>((res, rej) => {
        v.onloadeddata = () => res();
        v.onerror = () => rej(new Error("video"));
      });
      el = v;
    }
    const w = kind === "image" ? (el as HTMLImageElement).naturalWidth : (el as HTMLVideoElement).videoWidth;
    const h = kind === "image" ? (el as HTMLImageElement).naturalHeight : (el as HTMLVideoElement).videoHeight;
    const scale = size / Math.max(w, h);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    c.getContext("2d")?.drawImage(el, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    return c.toDataURL("image/jpeg", 0.7);
  } catch {
    return undefined;
  }
}
