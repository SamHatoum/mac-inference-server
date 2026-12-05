<script lang="ts">
  // Local extension: text/image/audio-to-video through
  // /upstream/<model>/v1/video/generations (mlx-serve, LTX 2.5), encoded to MP4
  // in the browser. Controls follow mlx-serve's own Video pane (v26.11.4):
  // quality recipes, pipeline, size grid, frame rungs, CFG/STG, refine steps,
  // start/end keyframes and a driving soundtrack.
  import { onDestroy } from "svelte";
  import { hasListedModels } from "../../../stores/api";
  import { persistentStore } from "../../../stores/persistent";
  import { createPlaygroundInterface } from "../../../lib/playgroundInterface";
  import { extBusy, postJson, upstreamUrl, upstreamModelName, readFileAsDataUrl, downloadBlob, formatSeconds } from "../../../lib/ext/upstream";
  import { encodeMp4, type RawVideoResponse } from "../../../lib/ext/videoEncode";
  import { isSubmitEnter } from "../../../lib/ime";
  import ModelSelector from "../ModelSelector.svelte";
  import EmptyState from "../../EmptyState.svelte";
  import ControlsLayout from "./ControlsLayout.svelte";
  import MediaHistoryMenu from "./MediaHistoryMenu.svelte";
  import { saveMedia, listMedia, deleteMedia, thumbnail, type MediaItem } from "../../../lib/ext/mediaHistory";
  import ControlSection from "./ControlSection.svelte";
  import SliderRow from "./SliderRow.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { Download, ImagePlus, X, Trash2, Dices, Music, Lightbulb, RotateCcw, Lock, LockOpen } from "@lucide/svelte";

  const iface = createPlaygroundInterface("playground-video-model", extBusy.video);
  const selectedModelStore = iface.selectedModel;
  const busyStore = iface.busy;
  const error = iface.error;

  const FPS = 24;
  const MIN_FRAMES = 9;
  const MAX_FRAMES = 193;
  const FRAME_STEP = 8;

  type Pipeline = "one_stage" | "two_stage" | "two_stage_hq";
  interface Settings {
    quality: string;
    pipeline: Pipeline;
    width: number;
    height: number;
    frames: number;
    steps: number;
    cfg: number;
    stg: number;
    refine: number;
    audioGuidance: number;
    seed: number;
    lockSeed: boolean;
  }

  // mlx-serve's quality recipes for LTX (videoQuality in video-state.svelte.ts).
  const QUALITIES: { id: string; label: string; hint: string; s: Pick<Settings, "pipeline" | "steps" | "cfg" | "stg" | "frames"> }[] = [
    { id: "fast", label: "Fast", hint: "One pass, distilled model, 2 s clip. For trying prompts.", s: { pipeline: "one_stage", steps: 8, cfg: 1, stg: 0, frames: 49 } },
    { id: "good", label: "Good", hint: "One pass, distilled model, 4 s clip.", s: { pipeline: "one_stage", steps: 8, cfg: 1, stg: 0, frames: 97 } },
    { id: "quality", label: "Quality", hint: "Two passes: full model drafts at half size with guidance, then the distilled model upscales and refines. Several times slower.", s: { pipeline: "two_stage", steps: 30, cfg: 3, stg: 1, frames: 97 } },
    { id: "super", label: "Super", hint: "Two-pass HQ recipe. Slowest, most detail.", s: { pipeline: "two_stage_hq", steps: 15, cfg: 3, stg: 0, frames: 97 } },
  ];

  // mlx-serve's LTX size grid (ltxSizes).
  const SIZES: [number, number, string, string?][] = [
    [704, 448, "landscape 14:9", "fastest"],
    [448, 704, "portrait 9:14"],
    [768, 512, "landscape 3:2"],
    [512, 768, "portrait 2:3"],
    [1024, 576, "landscape 16:9"],
    [576, 1024, "portrait 9:16"],
    [1600, 896, "landscape 16:9", "recommended by LTX, slow here"],
    [896, 1600, "portrait 9:16"],
    [1920, 1088, "LTX's own canvas", "slowest"],
    [1088, 1920, "portrait", "slowest"],
  ];

  const PROMPT_IDEAS: { title: string; body: string }[] = [
    { title: "Talking character (dialogue)", body: 'Medium close-up of a woman in her thirties with short auburn hair, seated at a kitchen table in warm morning light. She looks into the camera and says warmly, "Good morning. I made coffee, it\'s still hot." She pauses, glancing toward the window, then adds with a small smile, "Come sit with me for a minute." Her voice is clear and natural, speaking English. Soft room tone with a faint clink of a cup. The camera holds steady at eye level.' },
    { title: "Cinematic character", body: "Medium shot of a young woman with dark curly hair and freckles, wearing a beige wool coat, walking slowly down a rain-slicked cobblestone street at dusk. She holds a folded paper map and glances up at the glowing shop windows. The camera tracks her from the side at eye level, then slowly dollies in as she stops. Warm amber light spills from the windows onto the wet stones. Light rain falls continuously, catching the light." },
    { title: "Nature aerial", body: "A wide aerial shot sweeps low over a pine forest at sunrise, mist clinging to the treetops in thick white ribbons. The camera glides forward steadily, revealing a narrow river cutting through the valley below, its surface catching the gold of the early sun. A flock of birds lifts off in a loose spiral. Soft, warm light from the right. Saturated emerald greens and amber golds." },
    { title: "Product close-up", body: "Close-up of hands in a sunlit kitchen kneading bread dough on a floured wooden counter. The camera holds steady at a low angle, focused tight on the rhythmic press-and-fold motion. Flour dust rises and catches in the shaft of morning light from a window on the left. Warm natural backlight, muted earth tones." },
  ];

  const settings = persistentStore<Settings>("ext-video-settings", {
    quality: "good",
    ...QUALITIES[1].s,
    width: 704,
    height: 448,
    refine: 0,
    audioGuidance: 7,
    seed: 42,
    lockSeed: false,
  });
  const set = (patch: Partial<Settings>) => settings.update((s) => ({ ...s, ...patch }));
  const setCustom = (patch: Partial<Settings>) => set({ ...patch, quality: "custom" });

  interface Clip {
    id: number;
    prompt: string;
    url: string;
    blob: Blob;
    info: string;
    used: Settings;
  }
  interface Media {
    data: string;
    name: string;
  }

  let prompt = $state("");
  let first = $state<Media | null>(null);
  let last = $state<Media | null>(null);
  let audio = $state<Media | null>(null);
  let pickTarget: "first" | "last" | "audio" = "first";
  let imageInput = $state<HTMLInputElement | null>(null);
  let audioInput = $state<HTMLInputElement | null>(null);
  let clips = $state<Clip[]>([]);
  let phase = $state<"" | "generating" | "encoding">("");
  let startedAt = $state(0);
  let now = $state(Date.now());
  let encodeProgress = $state(0);
  let isBusy = $derived($busyStore);
  let timer: ReturnType<typeof setInterval> | null = null;

  onDestroy(() => {
    if (timer) clearInterval(timer);
    for (const c of clips) URL.revokeObjectURL(c.url);
  });

  // Recent clips come back from this browser's history.
  void listMedia("video").then((items) => {
    const known = new Set(clips.map((c) => c.id));
    const restored = items.filter((i) => i.blob && !known.has(i.id)).slice(0, 6).map(toClip);
    clips = [...clips, ...restored];
  });
  function toClip(i: MediaItem): Clip {
    return { id: i.id, prompt: i.title, url: URL.createObjectURL(i.blob!), blob: i.blob!, info: i.info, used: i.settings as unknown as Settings };
  }
  function openFromHistory(i: MediaItem) {
    if (!clips.some((c) => c.id === i.id) && i.blob) clips = [toClip(i), ...clips];
    else clips = [...clips.filter((c) => c.id === i.id), ...clips.filter((c) => c.id !== i.id)];
    prompt = i.title;
    if (i.settings) settings.set({ ...(i.settings as unknown as Settings), lockSeed: true });
  }

  let s = $derived($settings);
  // A driving soundtrack needs the two-stage pipeline (mlx-serve upgrades one-stage requests).
  let effectivePipeline = $derived<Pipeline>(audio && s.pipeline === "one_stage" ? "two_stage" : s.pipeline);
  let twoStage = $derived(effectivePipeline !== "one_stage");
  let grid = $derived(twoStage ? 64 : 32);
  let outW = $derived(Math.round(s.width / grid) * grid);
  let outH = $derived(Math.round(s.height / grid) * grid);
  let seconds = $derived((s.frames / FPS).toFixed(1));
  let qualityHint = $derived(QUALITIES.find((q) => q.id === s.quality)?.hint ?? "Custom settings.");
  let sizeKnown = $derived(SIZES.some(([w, h]) => w === s.width && h === s.height));

  async function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    const m = { data: await readFileAsDataUrl(file), name: file.name };
    if (pickTarget === "first") first = m;
    else if (pickTarget === "last") last = m;
    else audio = m;
  }
  function chooseImage(target: "first" | "last") {
    pickTarget = target;
    imageInput?.click();
  }
  function chooseAudio() {
    pickTarget = "audio";
    audioInput?.click();
  }
  const b64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(",") + 1);

  async function generate() {
    if (!prompt.trim() || !$selectedModelStore || isBusy) return;
    const promptText = prompt.trim();
    const used = { ...s };
    let seed = s.seed;
    if (!s.lockSeed) {
      seed = Math.floor(Math.random() * 2 ** 31);
      set({ seed });
      used.seed = seed;
    }
    startedAt = Date.now();
    now = startedAt;
    timer = setInterval(() => (now = Date.now()), 500);
    phase = "generating";
    encodeProgress = 0;
    await iface.run(async (signal) => {
      try {
        const model = await upstreamModelName($selectedModelStore, signal);
        const body: Record<string, unknown> = {
          model,
          prompt: promptText,
          width: outW,
          height: outH,
          num_frames: s.frames,
          steps: s.steps,
          seed,
          pipeline: effectivePipeline,
          cfg_scale: s.cfg,
          stg_scale: s.stg,
        };
        if (twoStage && s.refine > 0) body.stage2_steps = s.refine;
        if (first) body.first_frame_image = b64(first.data);
        if (last) body.last_frame_image = b64(last.data);
        if (audio) {
          body.audio = b64(audio.data);
          body.cfg_audio_scale = s.audioGuidance;
        }
        const raw = await postJson<RawVideoResponse>(upstreamUrl($selectedModelStore, "v1/video/generations"), body, signal);
        const genMs = Date.now() - startedAt;
        phase = "encoding";
        const encoded = await encodeMp4(raw, (f) => (encodeProgress = f));
        const url = URL.createObjectURL(encoded.blob);
        const info = `${raw.width}×${raw.height} · ${encoded.seconds.toFixed(1)} s @ ${raw.fps} fps · ${encoded.hasAudio ? "with sound" : "no sound"} · ${effectivePipeline.replace("_", "-").replace("_", " ")}, ${s.steps} steps, seed ${seed} · ${formatSeconds(genMs)} · ${(encoded.blob.size / 1e6).toFixed(1)} MB`;
        const saved = await saveMedia({ kind: "video", model: $selectedModelStore, title: promptText, info, settings: { ...used }, blob: encoded.blob, thumb: await thumbnail(encoded.blob, "video") });
        clips = [{ id: saved.id, prompt: promptText, url, blob: encoded.blob, info, used }, ...clips];
      } finally {
        phase = "";
        if (timer) clearInterval(timer);
        timer = null;
      }
    });
  }

  function reuse(c: Clip) {
    settings.set({ ...c.used, lockSeed: true });
    prompt = c.prompt;
  }
  function removeClip(id: number) {
    const c = clips.find((x) => x.id === id);
    if (c) URL.revokeObjectURL(c.url);
    clips = clips.filter((x) => x.id !== id);
    void deleteMedia(id);
  }
  function onKey(e: KeyboardEvent) {
    if (isSubmitEnter(e)) {
      e.preventDefault();
      generate();
    }
  }
</script>

<ControlsLayout key="video">
  {#snippet main(toggle)}
    <div class="mb-3 flex shrink-0 flex-wrap gap-2">
      <MediaHistoryMenu kind="video" disabled={isBusy} onSelect={openFromHistory} />
      <ModelSelector bind:value={$selectedModelStore} placeholder="Select a video model..." disabled={isBusy} match={{ outputModalities: ["video"] }} />
      {@render toggle()}
    </div>

    {#if !$hasListedModels}
      <EmptyState message="No models configured." />
    {:else}
      <div class="min-h-0 flex-1 overflow-y-auto">
        {#if phase}
          <div class="bg-muted/40 mb-3 rounded-lg border p-4 text-sm">
            {#if phase === "generating"}
              <div class="flex items-center gap-2">
                <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
                Generating… {formatSeconds(now - startedAt)}
                <span class="text-muted-foreground">({outW}×{outH}, {seconds} s, {effectivePipeline.replaceAll("_", " ")}. The first run also loads the model.)</span>
              </div>
            {:else}
              <div class="mb-2">Encoding MP4 in the browser… {Math.round(encodeProgress * 100)}%</div>
              <div class="bg-muted h-1.5 overflow-hidden rounded"><div class="bg-primary h-full" style="width: {encodeProgress * 100}%"></div></div>
            {/if}
          </div>
        {/if}
        {#if clips.length === 0 && !phase}
          <EmptyState message="Describe a shot below: subject, action, camera move, light, and any dialogue in quotes. Add start/end frames or a soundtrack to steer it." />
        {/if}
        <div class="grid gap-4 xl:grid-cols-2">
          {#each clips as clip (clip.id)}
            <figure class="bg-card overflow-hidden rounded-lg border">
              <!-- svelte-ignore a11y_media_has_caption -->
              <video src={clip.url} controls loop playsinline class="max-h-[60dvh] w-full bg-black"></video>
              <figcaption class="flex items-start gap-1 p-3 text-sm">
                <div class="min-w-0 flex-1">
                  <div class="line-clamp-2">{clip.prompt}</div>
                  <div class="text-muted-foreground mt-1 text-xs">{clip.info}</div>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label="Reuse prompt and settings" title="Reuse prompt and settings (same seed)" onclick={() => reuse(clip)}><RotateCcw class="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Download MP4" title="Download MP4" onclick={() => downloadBlob(clip.blob, `video-${clip.id}.mp4`)}><Download class="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon-sm" aria-label="Delete" title="Delete (also from history)" onclick={() => removeClip(clip.id)}><Trash2 class="h-4 w-4" /></Button>
              </figcaption>
            </figure>
          {/each}
        </div>
      </div>

      <div class="mt-3 shrink-0 space-y-2">
        <input bind:this={imageInput} type="file" accept="image/png,image/jpeg" class="hidden" onchange={pick} />
        <input bind:this={audioInput} type="file" accept="audio/wav,audio/x-wav,audio/*" class="hidden" onchange={pick} />
        {#if first || last || audio}
          <div class="flex flex-wrap items-center gap-3 text-xs">
            {#each [["Start frame", first, () => (first = null)], ["End frame", last, () => (last = null)]] as const as [label, m, clear] (label)}
              {#if m}
                <div class="flex items-center gap-1.5">
                  <img src={m.data} alt={label} class="h-12 rounded border object-cover" />
                  <span class="text-muted-foreground">{label}</span>
                  <Button variant="ghost" size="icon-xs" aria-label={`Remove ${label}`} onclick={clear} disabled={isBusy}><X /></Button>
                </div>
              {/if}
            {/each}
            {#if audio}
              <div class="flex items-center gap-1.5">
                <Music class="size-4" /><span class="text-muted-foreground max-w-40 truncate">Soundtrack: {audio.name}</span>
                <Button variant="ghost" size="icon-xs" aria-label="Remove soundtrack" onclick={() => (audio = null)} disabled={isBusy}><X /></Button>
              </div>
            {/if}
          </div>
        {/if}
        <Label class="sr-only" for="video-prompt">Prompt</Label>
        <Textarea id="video-prompt" rows={4} class="resize-y" placeholder="Medium shot, slow dolly-in: a fisherman mends a net on a misty pier at dawn, gulls overhead. He looks up and says, &quot;Storm's coming.&quot; Waves lap the pilings." bind:value={prompt} onkeydown={onKey} disabled={isBusy} />
        <div class="flex flex-wrap items-center gap-2">
          {#if isBusy}
            <Button variant="destructive" onclick={() => iface.cancel()}>Cancel</Button>
          {:else}
            <Button onclick={generate} disabled={!prompt.trim() || !$selectedModelStore}>Generate {seconds} s video</Button>
            <Button variant="outline" onclick={() => chooseImage("first")} title="Image-to-video: the clip starts on this image"><ImagePlus class="h-4 w-4" />Start frame</Button>
            <Button variant="outline" onclick={() => chooseImage("last")} title="The clip ends on this image"><ImagePlus class="h-4 w-4" />End frame</Button>
            <Button variant="outline" onclick={chooseAudio} title="Drive the clip from audio: speech for lip sync, or music/ambience (uses the two-stage pipeline)"><Music class="h-4 w-4" />Soundtrack</Button>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}<Button {...props} variant="ghost"><Lightbulb class="h-4 w-4" />Prompt ideas</Button>{/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="start" class="w-64">
                {#each PROMPT_IDEAS as idea (idea.title)}
                  <DropdownMenu.Item onSelect={() => (prompt = idea.body)}>{idea.title}</DropdownMenu.Item>
                {/each}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          {/if}
          {#if $error}<span class="text-destructive text-sm">{$error}</span>{/if}
        </div>
      </div>
    {/if}
  {/snippet}

  {#snippet panel()}
    <ControlSection title="Quality">
      <ToggleGroup.Root type="single" variant="outline" size="sm" class="w-full" value={s.quality}
        onValueChange={(v) => { const q = QUALITIES.find((x) => x.id === v); if (q) set({ quality: q.id, ...q.s }); }} disabled={isBusy}>
        {#each QUALITIES as q (q.id)}<ToggleGroup.Item value={q.id} class="flex-1">{q.label}</ToggleGroup.Item>{/each}
      </ToggleGroup.Root>
      <p class="text-muted-foreground text-[11px]">{qualityHint}</p>
    </ControlSection>

    <ControlSection title="Size">
      <select class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={sizeKnown ? `${s.width}x${s.height}` : "custom"} disabled={isBusy}
        onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v !== "custom") { const [w, h] = v.split("x").map(Number); set({ width: w, height: h }); } }}>
        {#each SIZES as [w, h, shape, note] (`${w}x${h}`)}
          <option value={`${w}x${h}`}>{w} × {h} · {shape}{note ? ` · ${note}` : ""}</option>
        {/each}
        <option value="custom">Custom…</option>
      </select>
      <div class="flex items-center gap-2">
        <Input type="number" min="256" max="1920" step={grid} class="h-8 text-sm" value={s.width} onchange={(e) => set({ width: Number((e.target as HTMLInputElement).value) })} disabled={isBusy} aria-label="Width" />
        <span class="text-muted-foreground">×</span>
        <Input type="number" min="256" max="1920" step={grid} class="h-8 text-sm" value={s.height} onchange={(e) => set({ height: Number((e.target as HTMLInputElement).value) })} disabled={isBusy} aria-label="Height" />
      </div>
      {#if outW !== s.width || outH !== s.height}
        <p class="text-[11px] text-amber-600 dark:text-amber-400">Rounded to {outW} × {outH} (multiples of {grid}{twoStage ? " for two-stage" : ""}).</p>
      {/if}
      <p class="text-muted-foreground text-[11px]">Cost grows faster than the pixel count. Start small, then re-render a good seed bigger.</p>
    </ControlSection>

    <ControlSection title="Length">
      <SliderRow label="Duration" value={s.frames} min={MIN_FRAMES} max={MAX_FRAMES} step={FRAME_STEP}
        format={(v) => `${(v / FPS).toFixed(1)} s · ${v} frames`} onchange={(v) => setCustom({ frames: v })} disabled={isBusy}
        hint={`${FPS} fps. LTX takes 9 + 8k frames (up to ${MAX_FRAMES}, about 8 s).`} />
    </ControlSection>

    <ControlSection title="Seed">
      <div class="flex items-center gap-2">
        <Input type="number" min="0" class="h-8 font-mono text-sm" value={s.seed} onchange={(e) => set({ seed: Number((e.target as HTMLInputElement).value), lockSeed: true })} disabled={isBusy} aria-label="Seed" />
        <Button variant="outline" size="icon-sm" title="New random seed" aria-label="New random seed" onclick={() => set({ seed: Math.floor(Math.random() * 2 ** 31) })} disabled={isBusy}><Dices class="size-4" /></Button>
        <Button variant={s.lockSeed ? "secondary" : "ghost"} size="sm" onclick={() => set({ lockSeed: !s.lockSeed })} disabled={isBusy} title={s.lockSeed ? "Every run uses this seed" : "Every run picks a new seed"}>
          {#if s.lockSeed}<Lock class="size-3.5" />Locked{:else}<LockOpen class="size-3.5" />Random{/if}
        </Button>
      </div>
      <p class="text-muted-foreground text-[11px]">Lock the seed to change one setting at a time and compare.</p>
    </ControlSection>

    <ControlSection title="Sampling" open={false}>
      <div>
        <Label class="mb-1 text-xs" for="v-pipeline">Pipeline</Label>
        <select id="v-pipeline" class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={s.pipeline} disabled={isBusy}
          onchange={(e) => setCustom({ pipeline: (e.target as HTMLSelectElement).value as Pipeline })}>
          <option value="one_stage">One pass (distilled, fast)</option>
          <option value="two_stage">Two pass: draft + upscale/refine</option>
          <option value="two_stage_hq">Two pass HQ</option>
        </select>
        {#if audio && s.pipeline === "one_stage"}<p class="mt-1 text-[11px] text-amber-600 dark:text-amber-400">A soundtrack switches this run to two pass.</p>{/if}
      </div>
      <SliderRow label="Steps" value={s.steps} min={4} max={50} step={1} onchange={(v) => setCustom({ steps: v })} disabled={isBusy}
        hint={twoStage ? "Draft-stage steps. 15–30 is typical." : "The distilled model is trained for 8."} />
      <SliderRow label="Guidance (CFG)" value={s.cfg} min={1} max={10} step={0.5} format={(v) => v.toFixed(1)} onchange={(v) => setCustom({ cfg: v })} disabled={isBusy}
        hint="How strictly to follow the prompt. 1 = off (the distilled recipe); 3 is the two-pass default." />
      <SliderRow label="Structure guidance (STG)" value={s.stg} min={0} max={4} step={0.25} format={(v) => v.toFixed(2)} onchange={(v) => setCustom({ stg: v })} disabled={isBusy}
        hint="Spatio-temporal guidance: steadier motion and anatomy at some cost to variety. 0 = off." />
      <SliderRow label="Refine steps" value={s.refine} min={0} max={6} step={1} format={(v) => (v ? String(v) : "pipeline default")} onchange={(v) => setCustom({ refine: v })} disabled={isBusy || !twoStage}
        hint="Second-stage steps after upscaling (two pass only)." />
      <SliderRow label="Soundtrack guidance" value={s.audioGuidance} min={1} max={12} step={0.5} format={(v) => v.toFixed(1)} onchange={(v) => setCustom({ audioGuidance: v })} disabled={isBusy || !audio}
        hint="How closely the picture follows the attached soundtrack (lip sync, beats)." />
    </ControlSection>

    <ControlSection title="Keyframes & sound" open={false}>
      <p class="text-muted-foreground text-[11px]">Attach these under the prompt. Start frame = image-to-video. End frame = the clip lands on that image (needs 9+ frames). Soundtrack = audio the clip is generated to match; without one, LTX writes its own sound from the prompt.</p>
      <div class="flex flex-wrap gap-1.5">
        <Button variant="outline" size="sm" onclick={() => chooseImage("first")} disabled={isBusy}><ImagePlus class="size-3.5" />Start</Button>
        <Button variant="outline" size="sm" onclick={() => chooseImage("last")} disabled={isBusy}><ImagePlus class="size-3.5" />End</Button>
        <Button variant="outline" size="sm" onclick={chooseAudio} disabled={isBusy}><Music class="size-3.5" />Soundtrack</Button>
      </div>
    </ControlSection>
  {/snippet}
</ControlsLayout>
