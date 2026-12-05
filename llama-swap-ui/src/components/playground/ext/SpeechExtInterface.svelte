<script lang="ts">
  // Local extension: Speech (text-to-speech) with a Controls panel. Options
  // follow oMLX's AudioSpeechRequest: voice, language, style instructions,
  // speed, sampling, output format, and voice cloning from a reference clip.
  import { onDestroy } from "svelte";
  import { hasListedModels } from "../../../stores/api";
  import { persistentStore } from "../../../stores/persistent";
  import { createPlaygroundInterface } from "../../../lib/playgroundInterface";
  import { apiUrl } from "../../../lib/apiPath";
  import { playgroundSessionHeaders } from "../../../lib/playgroundSession";
  import { extBusy, jsonHeaders, errorText, upstreamModelName, readFileAsDataUrl, downloadBlob, formatSeconds } from "../../../lib/ext/upstream";
  import { saveMedia, listMedia, deleteMedia, type MediaItem } from "../../../lib/ext/mediaHistory";
  import ModelSelector from "../ModelSelector.svelte";
  import EmptyState from "../../EmptyState.svelte";
  import ControlsLayout from "./ControlsLayout.svelte";
  import ControlSection from "./ControlSection.svelte";
  import SliderRow from "./SliderRow.svelte";
  import MediaHistoryMenu from "./MediaHistoryMenu.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Download, Trash2, RotateCcw, Mic, X, RefreshCw, Wand2 } from "@lucide/svelte";

  const iface = createPlaygroundInterface("playground-speech-model", extBusy.speech);
  const selectedModelStore = iface.selectedModel;
  const busyStore = iface.busy;
  const error = iface.error;

  interface Settings {
    voice: string;
    language: string;
    instructions: string;
    speed: number;
    format: string;
    temperature: number;
    topP: number;
    repetition: number;
    on: { temperature: boolean; topP: boolean; repetition: boolean };
  }
  const settings = persistentStore<Settings>("ext-speech-settings", {
    voice: "", language: "", instructions: "", speed: 1, format: "wav", temperature: 0.7, topP: 0.9, repetition: 1.1,
    on: { temperature: false, topP: false, repetition: false },
  });
  const set = (patch: Partial<Settings>) => settings.update((s) => ({ ...s, ...patch }));
  const voicesByModel = persistentStore<Record<string, string[]>>("ext-speech-voices", {});

  interface Clip { id: number; url: string; blob: Blob; text: string; info: string; used: Settings }

  let text = $state("");
  let clips = $state<Clip[]>([]);
  let refAudio = $state<{ data: string; name: string } | null>(null);
  let refText = $state("");
  let refInput = $state<HTMLInputElement | null>(null);
  let transcribing = $state(false);
  let loadingVoices = $state(false);
  let isBusy = $derived($busyStore);
  let s = $derived($settings);
  let voices = $derived($voicesByModel[$selectedModelStore] ?? []);
  let cloning = $derived(!!refAudio);

  onDestroy(() => clips.forEach((c) => URL.revokeObjectURL(c.url)));

  void listMedia("speech").then((items) => {
    const known = new Set(clips.map((c) => c.id));
    clips = [...clips, ...items.filter((i) => i.blob && !known.has(i.id)).slice(0, 20).map(toClip)];
  });
  function toClip(i: MediaItem): Clip {
    return { id: i.id, url: URL.createObjectURL(i.blob!), blob: i.blob!, text: i.title, info: i.info, used: i.settings as unknown as Settings };
  }
  function openFromHistory(i: MediaItem) {
    if (!clips.some((c) => c.id === i.id) && i.blob) clips = [toClip(i), ...clips];
    else clips = [...clips.filter((c) => c.id === i.id), ...clips.filter((c) => c.id !== i.id)];
    text = i.title;
    if (i.settings) settings.set(i.settings as unknown as Settings);
  }

  async function loadVoices(force = false) {
    const model = $selectedModelStore;
    if (!model || (!force && $voicesByModel[model])) return;
    loadingVoices = true;
    try {
      const backend = await upstreamModelName(model).catch(() => model);
      const r = await fetch(apiUrl(`/v1/audio/voices?model=${encodeURIComponent(backend)}`), { headers: jsonHeaders });
      const j = r.ok ? await r.json() : {};
      const list: string[] = (j?.voices ?? []).map((v: unknown) => (typeof v === "string" ? v : (v as { id?: string })?.id)).filter(Boolean);
      voicesByModel.update((m) => ({ ...m, [model]: list }));
    } catch {
      voicesByModel.update((m) => ({ ...m, [model]: [] }));
    } finally {
      loadingVoices = false;
    }
  }
  $effect(() => {
    void $selectedModelStore;
    void loadVoices();
  });
  // Keep the chosen voice valid for the selected model.
  $effect(() => {
    if (voices.length && !voices.includes(s.voice)) set({ voice: voices.includes("af_heart") ? "af_heart" : voices[0] });
  });

  async function pickRef(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = "";
    if (f) refAudio = { data: await readFileAsDataUrl(f), name: f.name };
  }

  /** Fill in the reference clip's words with the fast local ASR model. */
  async function transcribeRef() {
    if (!refAudio) return;
    transcribing = true;
    try {
      const blob = await (await fetch(refAudio.data)).blob();
      const fd = new FormData();
      fd.append("model", "stt-qwen3-asr");
      fd.append("file", blob, refAudio.name);
      const r = await fetch(apiUrl("/v1/audio/transcriptions"), { method: "POST", body: fd, headers: { ...playgroundSessionHeaders } });
      if (!r.ok) throw new Error(await errorText(r));
      refText = (await r.json()).text ?? "";
    } catch (e) {
      $error = e instanceof Error ? e.message : String(e);
    } finally {
      transcribing = false;
    }
  }

  async function speak() {
    if (!text.trim() || !$selectedModelStore || isBusy) return;
    const input = text.trim();
    const used = { ...s };
    await iface.run(async (signal) => {
      const body: Record<string, unknown> = { model: $selectedModelStore, input, response_format: s.format, speed: s.speed };
      if (s.voice && !cloning) body.voice = s.voice;
      if (s.language.trim()) body.language = s.language.trim();
      if (s.instructions.trim()) body.instructions = s.instructions.trim();
      if (s.on.temperature) body.temperature = s.temperature;
      if (s.on.topP) body.top_p = s.topP;
      if (s.on.repetition) body.repetition_penalty = s.repetition;
      if (refAudio) {
        body.ref_audio = refAudio.data.slice(refAudio.data.indexOf(",") + 1);
        body.ref_text = refText.trim();
      }
      const t0 = Date.now();
      const r = await fetch(apiUrl("/v1/audio/speech"), { method: "POST", headers: jsonHeaders, body: JSON.stringify(body), signal });
      if (!r.ok) throw new Error(await errorText(r));
      const blob = await r.blob();
      let secs = "";
      try {
        const ab = await blob.arrayBuffer();
        secs = `${(await new AudioContext().decodeAudioData(ab)).duration.toFixed(1)} s · `;
      } catch {
        /* pcm etc. */
      }
      const info = `${secs}${cloning ? `cloned from ${refAudio?.name}` : s.voice || "default voice"}${s.speed !== 1 ? ` · ${s.speed}×` : ""} · ${s.format} · ${formatSeconds(Date.now() - t0)}`;
      const saved = await saveMedia({ kind: "speech", model: $selectedModelStore, title: input, info, settings: { ...used }, blob });
      clips = [{ id: saved.id, url: URL.createObjectURL(blob), blob, text: input, info, used }, ...clips];
    });
  }

  function remove(id: number) {
    const c = clips.find((x) => x.id === id);
    if (c) URL.revokeObjectURL(c.url);
    clips = clips.filter((x) => x.id !== id);
    void deleteMedia(id);
  }
  const LANGS = ["", "English", "Chinese", "Japanese", "Korean", "German", "French", "Spanish", "Italian", "Portuguese", "Russian"];
</script>

<ControlsLayout key="speech">
  {#snippet main(toggle)}
    <div class="mb-3 flex shrink-0 flex-wrap gap-2">
      <MediaHistoryMenu kind="speech" disabled={isBusy} onSelect={openFromHistory} />
      <ModelSelector bind:value={$selectedModelStore} placeholder="Select a speech model..." disabled={isBusy} match={{ inputModalities: ["text"], outputModalities: ["audio"] }} />
      {@render toggle()}
    </div>
    {#if !$hasListedModels}
      <EmptyState message="No models configured." />
    {:else}
      <div class="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {#if clips.length === 0}
          <EmptyState message="Type something to say. Pick a voice in Controls, or attach a short clip of someone speaking to clone their voice." />
        {/if}
        {#each clips as c (c.id)}
          <div class="bg-card space-y-1.5 rounded-lg border p-3">
            <div class="line-clamp-3 text-sm">{c.text}</div>
            <audio src={c.url} controls class="w-full"></audio>
            <div class="flex items-center gap-1">
              <span class="text-muted-foreground min-w-0 flex-1 truncate text-xs">{c.info}</span>
              <Button variant="ghost" size="icon-sm" title="Reuse text and settings" aria-label="Reuse" onclick={() => { text = c.text; settings.set(c.used); }}><RotateCcw class="size-4" /></Button>
              <Button variant="ghost" size="icon-sm" title="Download" aria-label="Download" onclick={() => downloadBlob(c.blob, `speech-${Math.round(c.id)}.${c.used.format || "wav"}`)}><Download class="size-4" /></Button>
              <Button variant="ghost" size="icon-sm" title="Delete (also from history)" aria-label="Delete" onclick={() => remove(c.id)}><Trash2 class="size-4" /></Button>
            </div>
          </div>
        {/each}
      </div>
      <div class="mt-3 shrink-0 space-y-2">
        {#if refAudio}
          <div class="flex items-center gap-2 text-xs"><Mic class="size-4" /><span class="text-muted-foreground truncate">Cloning voice from {refAudio.name}</span>
            <Button variant="ghost" size="icon-xs" aria-label="Remove reference" onclick={() => { refAudio = null; refText = ""; }}><X /></Button></div>
        {/if}
        <Textarea rows={4} class="resize-y" placeholder="Type what to say…" bind:value={text} disabled={isBusy} />
        <div class="flex flex-wrap items-center gap-2">
          {#if isBusy}
            <Button variant="destructive" onclick={() => iface.cancel()}>Cancel</Button>
          {:else}
            <Button onclick={speak} disabled={!text.trim() || !$selectedModelStore || (cloning && !refText.trim())}>Speak</Button>
          {/if}
          <span class="text-muted-foreground text-xs">{text.length.toLocaleString()} characters</span>
          {#if $error}<span class="text-destructive text-sm">{$error}</span>{/if}
        </div>
      </div>
    {/if}
  {/snippet}

  {#snippet panel()}
    <ControlSection title="Voice">
      <div class="flex items-center gap-2">
        <select class="border-input bg-background h-8 min-w-0 flex-1 rounded-md border px-2 text-sm" value={s.voice} onchange={(e) => set({ voice: (e.target as HTMLSelectElement).value })} disabled={isBusy || cloning || voices.length === 0}>
          {#if voices.length === 0}<option value="">{loadingVoices ? "Loading…" : "No preset voices (clone one below)"}</option>{/if}
          {#each voices as v (v)}<option value={v}>{v}</option>{/each}
        </select>
        <Button variant="ghost" size="icon-sm" title="Reload voices" aria-label="Reload voices" onclick={() => loadVoices(true)}><RefreshCw class="size-4 {loadingVoices ? 'animate-spin' : ''}" /></Button>
      </div>
      <p class="text-muted-foreground text-[11px]">{voices.length ? `${voices.length} voices on this model.` : ""}{cloning ? " Using the cloned voice instead." : ""}</p>
    </ControlSection>

    <ControlSection title="Clone a voice" open={cloning}>
      <input bind:this={refInput} type="file" accept="audio/*" class="hidden" onchange={pickRef} />
      <Button variant="outline" size="sm" onclick={() => refInput?.click()} disabled={isBusy}><Mic class="size-3.5" />{refAudio ? "Replace reference clip" : "Reference clip (3–15 s)"}</Button>
      <div>
        <div class="mb-1 flex items-center justify-between">
          <Label class="text-xs" for="sp-reftext">What the clip says</Label>
          <Button variant="ghost" size="xs" onclick={transcribeRef} disabled={!refAudio || transcribing} title="Fill in with Qwen3 ASR"><Wand2 class="size-3" />{transcribing ? "Listening…" : "Transcribe"}</Button>
        </div>
        <Textarea id="sp-reftext" rows={2} class="text-sm" placeholder="Exact words spoken in the reference clip" bind:value={refText} disabled={isBusy || !refAudio} />
      </div>
      <p class="text-muted-foreground text-[11px]">For cloning models (Qwen3 TTS). The transcript is required and must match the clip.</p>
    </ControlSection>

    <ControlSection title="Delivery">
      <SliderRow label="Speed" value={s.speed} min={0.5} max={2} step={0.05} format={(v) => `${v.toFixed(2)}×`} onchange={(v) => set({ speed: v })} disabled={isBusy} />
      <div>
        <Label class="mb-1 text-xs" for="sp-lang">Language</Label>
        <select id="sp-lang" class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={s.language} onchange={(e) => set({ language: (e.target as HTMLSelectElement).value })} disabled={isBusy}>
          {#each LANGS as l (l)}<option value={l}>{l || "Auto-detect"}</option>{/each}
        </select>
      </div>
      <div>
        <Label class="mb-1 text-xs" for="sp-instr">Style instructions</Label>
        <Input id="sp-instr" class="h-8 text-sm" placeholder="warm and slow · excited · whispering" value={s.instructions} oninput={(e) => set({ instructions: (e.target as HTMLInputElement).value })} disabled={isBusy} />
        <p class="text-muted-foreground mt-1 text-[11px]">Used by models that take a style prompt; others ignore it.</p>
      </div>
    </ControlSection>

    <ControlSection title="Sampling" open={false}>
      <SliderRow label="Temperature" value={s.temperature} min={0} max={1.5} step={0.05} format={(v) => v.toFixed(2)} onchange={(v) => set({ temperature: v })}
        enabled={s.on.temperature} onenabled={(v) => set({ on: { ...s.on, temperature: v } })} disabled={isBusy} hint="Higher = more expressive and varied, lower = steadier." />
      <SliderRow label="Top P" value={s.topP} min={0.1} max={1} step={0.05} format={(v) => v.toFixed(2)} onchange={(v) => set({ topP: v })}
        enabled={s.on.topP} onenabled={(v) => set({ on: { ...s.on, topP: v } })} disabled={isBusy} />
      <SliderRow label="Repetition penalty" value={s.repetition} min={1} max={2} step={0.05} format={(v) => v.toFixed(2)} onchange={(v) => set({ repetition: v })}
        enabled={s.on.repetition} onenabled={(v) => set({ on: { ...s.on, repetition: v } })} disabled={isBusy} hint="Raise if a voice stutters or loops." />
      <p class="text-muted-foreground text-[11px]">For token-based voices (Qwen3 TTS, Ming, LFM3). Kokoro ignores these.</p>
    </ControlSection>

    <ControlSection title="Output" open={false}>
      <select class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={s.format} onchange={(e) => set({ format: (e.target as HTMLSelectElement).value })} disabled={isBusy}>
        <option value="wav">WAV (lossless)</option>
        <option value="mp3">MP3</option>
        <option value="opus">Opus</option>
        <option value="flac">FLAC</option>
      </select>
    </ControlSection>
  {/snippet}
</ControlsLayout>
