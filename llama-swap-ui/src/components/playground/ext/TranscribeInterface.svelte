<script lang="ts">
  // Local extension: Transcription with a Controls panel. Options follow
  // oMLX's /v1/audio/transcriptions: language, vocabulary prompt, temperature,
  // response format (text, JSON with segments, SRT/VTT subtitles, speaker
  // turns), live streaming, max tokens. Upload a file or record from the mic.
  import { hasListedModels } from "../../../stores/api";
  import { persistentStore } from "../../../stores/persistent";
  import { createPlaygroundInterface } from "../../../lib/playgroundInterface";
  import { apiUrl } from "../../../lib/apiPath";
  import { playgroundSessionHeaders } from "../../../lib/playgroundSession";
  import { extBusy, errorText, downloadBlob, formatSeconds } from "../../../lib/ext/upstream";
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
  import { Switch } from "$lib/components/ui/switch/index.js";
  import { Upload, Mic, Square, Copy, Check, Download, Trash2, X } from "@lucide/svelte";

  const iface = createPlaygroundInterface("playground-audio-model", extBusy.transcript);
  const selectedModelStore = iface.selectedModel;
  const busyStore = iface.busy;
  const error = iface.error;

  interface Settings { language: string; prompt: string; temperature: number; format: string; stream: boolean; maxTokens: number; capTokens: boolean }
  const settings = persistentStore<Settings>("ext-transcribe-settings", { language: "", prompt: "", temperature: 0, format: "json", stream: true, maxTokens: 8192, capTokens: false });
  const set = (patch: Partial<Settings>) => settings.update((s) => ({ ...s, ...patch }));

  interface Result { id: number; name: string; text: string; info: string; format: string }

  let file = $state<File | null>(null);
  let fileUrl = $state<string | null>(null);
  let results = $state<Result[]>([]);
  let live = $state("");
  let recorder: MediaRecorder | null = null;
  let recording = $state(false);
  let recStart = $state(0);
  let now = $state(Date.now());
  let tick: ReturnType<typeof setInterval> | null = null;
  let copied = $state<number | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let isBusy = $derived($busyStore);
  let s = $derived($settings);
  // Subtitle and speaker formats come back whole; streaming applies to text/json.
  let canStream = $derived(s.format === "json" || s.format === "text");

  void listMedia("transcript").then((items) => {
    const known = new Set(results.map((r) => r.id));
    results = [...results, ...items.filter((i) => !known.has(i.id)).slice(0, 20).map(toResult)];
  });
  function toResult(i: MediaItem): Result {
    return { id: i.id, name: i.title, text: i.text ?? "", info: i.info, format: String((i.settings as { format?: string })?.format ?? "text") };
  }
  function openFromHistory(i: MediaItem) {
    results = [toResult(i), ...results.filter((r) => r.id !== i.id)];
    if (i.settings) settings.set({ ...s, ...(i.settings as Partial<Settings>) });
  }

  function setFile(f: File | null) {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    file = f;
    fileUrl = f ? URL.createObjectURL(f) : null;
  }

  async function toggleRecord() {
    if (recording) {
      recorder?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        recording = false;
        if (tick) clearInterval(tick);
        const type = recorder?.mimeType || "audio/webm";
        setFile(new File(chunks, `recording-${new Date().toLocaleTimeString().replace(/\W/g, "")}.${type.includes("mp4") ? "m4a" : "webm"}`, { type }));
      };
      recorder.start();
      recording = true;
      recStart = Date.now();
      tick = setInterval(() => (now = Date.now()), 250);
    } catch (e) {
      $error = `Microphone: ${e instanceof Error ? e.message : e}`;
    }
  }

  async function transcribe() {
    if (!file || !$selectedModelStore || isBusy) return;
    const f = file;
    const used = { ...s };
    const stream = s.stream && canStream;
    live = "";
    await iface.run(async (signal) => {
      const fd = new FormData();
      fd.append("model", $selectedModelStore);
      fd.append("file", f, f.name);
      fd.append("response_format", s.format);
      if (s.language.trim()) fd.append("language", s.language.trim());
      if (s.prompt.trim()) fd.append("prompt", s.prompt.trim());
      if (s.temperature > 0) fd.append("temperature", String(s.temperature));
      if (s.capTokens) fd.append("max_tokens", String(s.maxTokens));
      if (stream) fd.append("stream", "true");
      const t0 = Date.now();
      const r = await fetch(apiUrl("/v1/audio/transcriptions"), { method: "POST", body: fd, headers: { ...playgroundSessionHeaders }, signal });
      if (!r.ok) throw new Error(await errorText(r));
      let text = "";
      let extra = "";
      if (stream && r.body) {
        const reader = r.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            try {
              const ev = JSON.parse(line.slice(5));
              if (ev.type === "transcript.text.delta") live += ev.delta ?? "";
              if (ev.type === "transcript.text.done") live = ev.text ?? live;
            } catch {
              /* keep-alive */
            }
          }
        }
        text = live;
      } else if (s.format === "json" || s.format === "verbose_json" || s.format === "diarized_json") {
        const j = await r.json();
        if (s.format === "diarized_json" && Array.isArray(j.segments)) {
          text = j.segments.map((seg: { speaker?: string; text?: string; start?: number }) => `[${seg.speaker ?? "?"}${seg.start !== undefined ? ` ${seg.start.toFixed(1)}s` : ""}] ${seg.text ?? ""}`).join("\n");
        } else if (s.format === "verbose_json" && Array.isArray(j.segments)) {
          text = j.segments.map((seg: { start: number; end: number; text: string }) => `[${seg.start.toFixed(1)}–${seg.end.toFixed(1)}s] ${seg.text.trim()}`).join("\n");
        } else text = j.text ?? JSON.stringify(j, null, 2);
        if (j.language) extra += ` · ${j.language}`;
        if (j.duration) extra += ` · ${Number(j.duration).toFixed(1)} s audio`;
      } else {
        text = await r.text();
      }
      const info = `${s.format}${extra} · ${formatSeconds(Date.now() - t0)} · ${$selectedModelStore}`;
      const saved = await saveMedia({ kind: "transcript", model: $selectedModelStore, title: f.name, info, settings: { ...used }, text });
      results = [{ id: saved.id, name: f.name, text, info, format: s.format }, ...results];
      live = "";
    });
  }

  async function copy(r: Result) {
    await navigator.clipboard.writeText(r.text);
    copied = r.id;
    setTimeout(() => (copied = null), 1200);
  }
  function download(r: Result) {
    const ext = r.format === "srt" ? "srt" : r.format === "vtt" ? "vtt" : "txt";
    downloadBlob(new Blob([r.text], { type: "text/plain" }), `${r.name.replace(/\.[^.]+$/, "")}.${ext}`);
  }
  function remove(id: number) {
    results = results.filter((r) => r.id !== id);
    void deleteMedia(id);
  }
</script>

<ControlsLayout key="transcribe">
  {#snippet main(toggle)}
    <div class="mb-3 flex shrink-0 flex-wrap gap-2">
      <MediaHistoryMenu kind="transcript" disabled={isBusy} onSelect={openFromHistory} />
      <ModelSelector bind:value={$selectedModelStore} placeholder="Select a transcription model..." disabled={isBusy} match={{ inputModalities: ["audio"], outputModalities: ["text"] }} />
      {@render toggle()}
    </div>
    {#if !$hasListedModels}
      <EmptyState message="No models configured." />
    {:else}
      <div class="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {#if live}
          <div class="bg-muted/40 rounded-lg border p-3 text-sm whitespace-pre-wrap">{live}<span class="ml-0.5 inline-block h-4 w-2 animate-pulse bg-current align-middle"></span></div>
        {/if}
        {#if results.length === 0 && !live}
          <EmptyState message="Upload an audio or video file, or record from the microphone, then transcribe." />
        {/if}
        {#each results as r (r.id)}
          <div class="bg-card rounded-lg border p-3">
            <div class="mb-1 flex items-center gap-1">
              <span class="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
              <Button variant="ghost" size="icon-sm" title="Copy" aria-label="Copy" onclick={() => copy(r)}>{#if copied === r.id}<Check class="size-4" />{:else}<Copy class="size-4" />{/if}</Button>
              <Button variant="ghost" size="icon-sm" title="Download" aria-label="Download" onclick={() => download(r)}><Download class="size-4" /></Button>
              <Button variant="ghost" size="icon-sm" title="Delete (also from history)" aria-label="Delete" onclick={() => remove(r.id)}><Trash2 class="size-4" /></Button>
            </div>
            <pre class="max-h-72 overflow-y-auto font-sans text-sm whitespace-pre-wrap">{r.text}</pre>
            <div class="text-muted-foreground mt-1 text-xs">{r.info}</div>
          </div>
        {/each}
      </div>
      <div class="mt-3 shrink-0 space-y-2">
        <input bind:this={fileInput} type="file" accept="audio/*,video/*" class="hidden" onchange={(e) => { const i = e.target as HTMLInputElement; setFile(i.files?.[0] ?? null); i.value = ""; }} />
        {#if file && fileUrl}
          <div class="flex items-center gap-2">
            <audio src={fileUrl} controls class="h-9 min-w-0 flex-1"></audio>
            <span class="text-muted-foreground max-w-48 truncate text-xs">{file.name} · {(file.size / 1e6).toFixed(1)} MB</span>
            <Button variant="ghost" size="icon-sm" aria-label="Remove file" onclick={() => setFile(null)} disabled={isBusy}><X class="size-4" /></Button>
          </div>
        {/if}
        <div class="flex flex-wrap items-center gap-2">
          {#if isBusy}
            <Button variant="destructive" onclick={() => iface.cancel()}>Cancel</Button>
          {:else}
            <Button onclick={transcribe} disabled={!file || !$selectedModelStore || recording}>Transcribe</Button>
            <Button variant="outline" onclick={() => fileInput?.click()} disabled={recording}><Upload class="size-4" />Upload</Button>
            <Button variant={recording ? "destructive" : "outline"} onclick={toggleRecord}>
              {#if recording}<Square class="size-4" />Stop {formatSeconds(now - recStart)}{:else}<Mic class="size-4" />Record{/if}
            </Button>
          {/if}
          {#if $error}<span class="text-destructive text-sm">{$error}</span>{/if}
        </div>
      </div>
    {/if}
  {/snippet}

  {#snippet panel()}
    <ControlSection title="Language & vocabulary">
      <div>
        <Label class="mb-1 text-xs" for="tr-lang">Language</Label>
        <Input id="tr-lang" class="h-8 text-sm" placeholder="Auto-detect (or en, de, ja…)" value={s.language} oninput={(e) => set({ language: (e.target as HTMLInputElement).value })} disabled={isBusy} />
      </div>
      <div>
        <Label class="mb-1 text-xs" for="tr-prompt">Vocabulary hint</Label>
        <Textarea id="tr-prompt" rows={3} class="text-sm" placeholder="Names, jargon and spellings to expect: llama-swap, oMLX, Tailscale, Kubernetes…" value={s.prompt} oninput={(e) => set({ prompt: (e.target as HTMLTextAreaElement).value })} disabled={isBusy} />
        <p class="text-muted-foreground mt-1 text-[11px]">Qwen3 ASR treats this as strong context; other models may ignore it.</p>
      </div>
    </ControlSection>

    <ControlSection title="Output">
      <select class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={s.format} onchange={(e) => set({ format: (e.target as HTMLSelectElement).value })} disabled={isBusy}>
        <option value="json">Text</option>
        <option value="verbose_json">Text with timestamps</option>
        <option value="srt">SRT subtitles</option>
        <option value="vtt">WebVTT subtitles</option>
        <option value="diarized_json">Speaker turns (who said what)</option>
      </select>
      <div class="flex items-center justify-between">
        <Label class="text-xs" for="tr-stream">Show text as it's recognized</Label>
        <Switch id="tr-stream" size="sm" checked={s.stream && canStream} onCheckedChange={(v) => set({ stream: v })} disabled={isBusy || !canStream} />
      </div>
      {#if !canStream}<p class="text-muted-foreground text-[11px]">Timestamps, subtitles and speaker turns arrive in one piece.</p>{/if}
      {#if s.format === "diarized_json"}<p class="text-muted-foreground text-[11px]">Needs a model with speaker labels; others return an error.</p>{/if}
    </ControlSection>

    <ControlSection title="Decoding" open={false}>
      <SliderRow label="Temperature" value={s.temperature} min={0} max={1} step={0.05} format={(v) => (v === 0 ? "0 (greedy)" : v.toFixed(2))} onchange={(v) => set({ temperature: v })} disabled={isBusy}
        hint="Keep at 0 for transcription; raise only if output loops." />
      <SliderRow label="Max tokens" value={s.maxTokens} min={1024} max={65536} step={1024} format={(v) => v.toLocaleString()} onchange={(v) => set({ maxTokens: v })}
        enabled={s.capTokens} onenabled={(v) => set({ capTokens: v })} offText="model default" disabled={isBusy} hint="Raise for very long recordings that get cut off." />
    </ControlSection>
  {/snippet}
</ControlsLayout>
