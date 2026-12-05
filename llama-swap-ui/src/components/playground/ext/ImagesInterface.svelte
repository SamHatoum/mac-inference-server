<script lang="ts">
  // Local extension: Images tab with a Controls panel. What the panel offers
  // comes from the model's profile (gen_config.py MEDIA -> meta.llamaswap.controls):
  // fixed or adjustable steps, guidance + negative prompt, instruction edits
  // with reference images, image-to-image variations, transparent background.
  import { onDestroy } from "svelte";
  import { hasListedModels } from "../../../stores/api";
  import { persistentStore } from "../../../stores/persistent";
  import { createPlaygroundInterface } from "../../../lib/playgroundInterface";
  import { extBusy, postJson, chatUrl, readFileAsDataUrl, downloadBlob, formatSeconds } from "../../../lib/ext/upstream";
  import { modelMeta, loadModelMeta } from "../../../lib/ext/modelMeta";
  import { saveMedia, listMedia, deleteMedia, thumbnail, type MediaItem } from "../../../lib/ext/mediaHistory";
  import { isSubmitEnter } from "../../../lib/ime";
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
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import { Download, ImagePlus, X, Trash2, Dices, Lock, LockOpen, RotateCcw, Pencil } from "@lucide/svelte";

  const iface = createPlaygroundInterface("playground-image-model", extBusy.images);
  const selectedModelStore = iface.selectedModel;
  const busyStore = iface.busy;
  const error = iface.error;
  loadModelMeta();

  interface Profile {
    kind: "image" | "edit";
    steps: { min: number; max: number; default: number } | null;
    fixedSteps?: number;
    guidance: { min: number; max: number; default: number } | null;
    negative: boolean;
    edit: number;
    editOnly?: boolean;
    img2img: boolean;
    transparent?: boolean;
    sizes: string[];
    min: number;
    max: number;
    align: number;
  }
  const FALLBACK: Profile = { kind: "image", steps: null, guidance: null, negative: false, edit: 0, img2img: false, sizes: ["1024x1024", "768x768", "512x512"], min: 256, max: 2048, align: 16 };

  interface Settings {
    width: number;
    height: number;
    count: number;
    seed: number;
    lockSeed: boolean;
    steps: number;
    guidance: number;
    negative: string;
    strength: number;
    transparent: boolean;
    mode: "edit" | "variation";
  }
  const settings = persistentStore<Settings>("ext-image-settings", {
    width: 1024, height: 1024, count: 1, seed: 42, lockSeed: false, steps: 9, guidance: 1, negative: "", strength: 0.6, transparent: false, mode: "edit",
  });
  const set = (patch: Partial<Settings>) => settings.update((s) => ({ ...s, ...patch }));

  interface Shot { id: number; url: string; blob: Blob; prompt: string; info: string; used: Settings }

  let prompt = $state("");
  let source = $state<string | null>(null);
  let refs = $state<string[]>([]);
  let pickTarget: "source" | "ref" = "source";
  let fileInput = $state<HTMLInputElement | null>(null);
  let shots = $state<Shot[]>([]);
  let progress = $state("");
  let startedAt = $state(0);
  let now = $state(Date.now());
  let timer: ReturnType<typeof setInterval> | null = null;
  let isBusy = $derived($busyStore);
  let s = $derived($settings);
  let p = $derived<Profile>(($modelMeta[$selectedModelStore]?.controls as Profile | undefined) ?? FALLBACK);
  let editing = $derived(!!source && (p.editOnly || (p.edit > 0 && (s.mode === "edit" || !p.img2img))));
  let varying = $derived(!!source && !editing && p.img2img);
  let outW = $derived(Math.round(s.width / p.align) * p.align);
  let outH = $derived(Math.round(s.height / p.align) * p.align);
  let sizeKnown = $derived(p.sizes.includes(`${s.width}x${s.height}`));
  let canRun = $derived(!!prompt.trim() && !!$selectedModelStore && !isBusy && (!p.editOnly || !!source));

  onDestroy(() => {
    if (timer) clearInterval(timer);
    for (const x of shots) URL.revokeObjectURL(x.url);
  });

  void listMedia("image").then((items) => {
    const known = new Set(shots.map((x) => x.id));
    shots = [...shots, ...items.filter((i) => i.blob && !known.has(i.id)).slice(0, 24).map(toShot)];
  });
  function toShot(i: MediaItem): Shot {
    return { id: i.id, url: URL.createObjectURL(i.blob!), blob: i.blob!, prompt: i.title, info: i.info, used: i.settings as unknown as Settings };
  }
  function openFromHistory(i: MediaItem) {
    if (!shots.some((x) => x.id === i.id) && i.blob) shots = [toShot(i), ...shots];
    else shots = [...shots.filter((x) => x.id === i.id), ...shots.filter((x) => x.id !== i.id)];
    prompt = i.title;
    if (i.settings) settings.set({ ...(i.settings as unknown as Settings), lockSeed: true });
  }

  async function pick(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    input.value = "";
    for (const f of files) {
      const d = await readFileAsDataUrl(f);
      if (pickTarget === "source") source = d;
      else if (refs.length < p.edit) refs = [...refs, d];
    }
  }
  function choose(target: "source" | "ref") {
    pickTarget = target;
    if (fileInput) fileInput.multiple = target === "ref";
    fileInput?.click();
  }
  const b64 = (d: string) => d.slice(d.indexOf(",") + 1);

  async function generate() {
    if (!canRun) return;
    const promptText = prompt.trim();
    startedAt = Date.now();
    now = startedAt;
    timer = setInterval(() => (now = Date.now()), 500);
    await iface.run(async (signal) => {
      try {
        for (let n = 0; n < s.count; n++) {
          progress = s.count > 1 ? `${n + 1} of ${s.count}` : "";
          let seed = s.seed;
          if (!s.lockSeed || n > 0) {
            seed = Math.floor(Math.random() * 2 ** 31);
            if (n === 0) set({ seed });
          }
          const used = { ...s, seed };
          const body: Record<string, unknown> = { model: $selectedModelStore, prompt: promptText, seed, n: 1, response_format: "b64_json" };
          if (!(editing && refs.length === 0 && p.editOnly)) body.size = `${outW}x${outH}`;
          if (p.steps) body.steps = s.steps;
          if (p.guidance && s.guidance !== p.guidance.default) body.guidance_scale = s.guidance;
          if (p.negative && s.negative.trim()) body.negative_prompt = s.negative.trim();
          if (p.transparent && s.transparent) body.transparent = true;
          if (source && editing) {
            body.mode = "edit";
            body.image = b64(source);
            if (refs.length) body.ref_images = refs.map(b64);
          } else if (source && varying) {
            body.image = b64(source);
            body.strength = s.strength;
          }
          const t0 = Date.now();
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const r = await postJson<any>(chatUrl().replace("/v1/chat/completions", "/v1/images/generations"), body, signal);
          const b = r?.data?.[0]?.b64_json;
          if (!b) throw new Error("The server returned no image.");
          const blob = await (await fetch(`data:image/png;base64,${b}`)).blob();
          const bmp = await createImageBitmap(blob);
          const mode = editing ? "edit" : varying ? `variation ${s.strength}` : "text-to-image";
          const info = `${bmp.width}×${bmp.height} · ${mode} · seed ${seed} · ${formatSeconds(Date.now() - t0)}`;
          const saved = await saveMedia({ kind: "image", model: $selectedModelStore, title: promptText, info, settings: { ...used }, blob, thumb: await thumbnail(blob, "image") });
          shots = [{ id: saved.id, url: URL.createObjectURL(blob), blob, prompt: promptText, info, used }, ...shots];
        }
      } finally {
        progress = "";
        if (timer) clearInterval(timer);
        timer = null;
      }
    });
  }

  function reuse(x: Shot) {
    settings.set({ ...x.used, lockSeed: true });
    prompt = x.prompt;
  }
  async function editThis(x: Shot) {
    source = await readFileAsDataUrl(new File([x.blob], "image.png", { type: x.blob.type || "image/png" }));
    refs = [];
    set({ mode: "edit" });
  }
  function remove(id: number) {
    const x = shots.find((y) => y.id === id);
    if (x) URL.revokeObjectURL(x.url);
    shots = shots.filter((y) => y.id !== id);
    void deleteMedia(id);
  }
  function onKey(e: KeyboardEvent) {
    if (isSubmitEnter(e)) {
      e.preventDefault();
      generate();
    }
  }
</script>

<ControlsLayout key="images">
  {#snippet main(toggle)}
    <div class="mb-3 flex shrink-0 flex-wrap gap-2">
      <MediaHistoryMenu kind="image" disabled={isBusy} onSelect={openFromHistory} />
      <ModelSelector bind:value={$selectedModelStore} placeholder="Select an image model..." disabled={isBusy} match={{ outputModalities: ["image"] }} />
      {@render toggle()}
    </div>

    {#if !$hasListedModels}
      <EmptyState message="No models configured." />
    {:else}
      <div class="min-h-0 flex-1 overflow-y-auto">
        {#if isBusy}
          <div class="bg-muted/40 mb-3 flex items-center gap-2 rounded-lg border p-4 text-sm">
            <span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"></span>
            Generating{progress ? ` ${progress}` : ""}… {formatSeconds(now - startedAt)}
            <span class="text-muted-foreground">(the first image also loads the model)</span>
          </div>
        {/if}
        {#if shots.length === 0 && !isBusy}
          <EmptyState message={p.editOnly ? "This model edits images: attach a source image, then describe the change." : "Describe an image below. Attach a source image to edit it or make variations."} />
        {/if}
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {#each shots as x (x.id)}
            <figure class="bg-card overflow-hidden rounded-lg border">
              <a href={x.url} target="_blank" rel="noopener"><img src={x.url} alt={x.prompt} class="bg-muted w-full object-contain [background-image:repeating-conic-gradient(#8881_0_25%,transparent_0_50%)] [background-size:16px_16px]" /></a>
              <figcaption class="flex items-start gap-0.5 p-2 text-xs">
                <div class="min-w-0 flex-1">
                  <div class="line-clamp-2 text-sm">{x.prompt}</div>
                  <div class="text-muted-foreground mt-0.5">{x.info}</div>
                </div>
                <Button variant="ghost" size="icon-sm" title="Reuse prompt and settings" aria-label="Reuse" onclick={() => reuse(x)}><RotateCcw class="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" title="Edit this image" aria-label="Edit this image" onclick={() => editThis(x)}><Pencil class="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" title="Download PNG" aria-label="Download" onclick={() => downloadBlob(x.blob, `image-${Math.round(x.id)}.png`)}><Download class="size-4" /></Button>
                <Button variant="ghost" size="icon-sm" title="Delete (also from history)" aria-label="Delete" onclick={() => remove(x.id)}><Trash2 class="size-4" /></Button>
              </figcaption>
            </figure>
          {/each}
        </div>
      </div>

      <div class="mt-3 shrink-0 space-y-2">
        <input bind:this={fileInput} type="file" accept="image/png,image/jpeg,image/webp" class="hidden" onchange={pick} />
        {#if source}
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <div class="flex items-center gap-1">
              <img src={source} alt="Source" class="h-14 rounded border object-cover" />
              <span class="text-muted-foreground">Source</span>
              <Button variant="ghost" size="icon-xs" aria-label="Remove source" onclick={() => { source = null; refs = []; }} disabled={isBusy}><X /></Button>
            </div>
            {#each refs as r, i (i)}
              <div class="flex items-center gap-1">
                <img src={r} alt={`Reference ${i + 1}`} class="h-14 rounded border object-cover" />
                <span class="text-muted-foreground">Picture {i + 2}</span>
                <Button variant="ghost" size="icon-xs" aria-label="Remove reference" onclick={() => (refs = refs.filter((_, j) => j !== i))} disabled={isBusy}><X /></Button>
              </div>
            {/each}
            {#if p.edit > 0 && p.img2img && !p.editOnly}
              <ToggleGroup.Root type="single" variant="outline" size="sm" value={s.mode} onValueChange={(v) => v && set({ mode: v as Settings["mode"] })} disabled={isBusy}>
                <ToggleGroup.Item value="edit" title="Change the image as the prompt says">Edit</ToggleGroup.Item>
                <ToggleGroup.Item value="variation" title="Repaint the image toward the prompt; strength sets how far">Variation</ToggleGroup.Item>
              </ToggleGroup.Root>
            {/if}
          </div>
        {/if}
        <Label class="sr-only" for="image-prompt">Prompt</Label>
        <Textarea id="image-prompt" rows={3} class="resize-y" bind:value={prompt} onkeydown={onKey} disabled={isBusy}
          placeholder={editing ? "Describe the change: 'make the bicycle bright yellow', 'put the cat from Picture 2 on the sofa'…" : "A highland cow in misty hills at golden hour, photorealistic, 85mm…"} />
        <div class="flex flex-wrap items-center gap-2">
          {#if isBusy}
            <Button variant="destructive" onclick={() => iface.cancel()}>Cancel</Button>
          {:else}
            <Button onclick={generate} disabled={!canRun}>{editing ? "Edit image" : varying ? "Make variation" : s.count > 1 ? `Generate ${s.count} images` : "Generate image"}</Button>
            {#if p.edit > 0 || p.img2img}
              <Button variant="outline" onclick={() => choose("source")}><ImagePlus class="size-4" />{source ? "Replace source" : "Source image"}</Button>
            {/if}
            {#if source && editing && refs.length < p.edit}
              <Button variant="outline" onclick={() => choose("ref")} title={`Up to ${p.edit} reference images; mention them as Picture 2, Picture 3…`}><ImagePlus class="size-4" />Reference</Button>
            {/if}
          {/if}
          {#if $error}<span class="text-destructive text-sm">{$error}</span>{/if}
        </div>
      </div>
    {/if}
  {/snippet}

  {#snippet panel()}
    <ControlSection title="Size">
      <select class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={sizeKnown ? `${s.width}x${s.height}` : "custom"} disabled={isBusy}
        onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v !== "custom") { const [w, h] = v.split("x").map(Number); set({ width: w, height: h }); } }}>
        {#each p.sizes as sz (sz)}
          {@const [w, h] = sz.split("x").map(Number)}
          <option value={sz}>{w} × {h} · {w === h ? "square" : w > h ? "landscape" : "portrait"}</option>
        {/each}
        <option value="custom">Custom…</option>
      </select>
      <div class="flex items-center gap-2">
        <Input type="number" min={p.min} max={p.max} step={p.align} class="h-8 text-sm" value={s.width} onchange={(e) => set({ width: Number((e.target as HTMLInputElement).value) })} disabled={isBusy} aria-label="Width" />
        <span class="text-muted-foreground">×</span>
        <Input type="number" min={p.min} max={p.max} step={p.align} class="h-8 text-sm" value={s.height} onchange={(e) => set({ height: Number((e.target as HTMLInputElement).value) })} disabled={isBusy} aria-label="Height" />
      </div>
      <p class="text-muted-foreground text-[11px]">{p.min}–{p.max} px per side, multiples of {p.align}.{editing ? " Edits keep the source's size on most models." : ""}</p>
    </ControlSection>

    <ControlSection title="Batch & seed">
      <SliderRow label="Images per run" value={s.count} min={1} max={4} step={1} onchange={(v) => set({ count: v })} disabled={isBusy} hint="Made one after another, each with its own seed." />
      <div class="flex items-center gap-2">
        <Input type="number" min="0" class="h-8 font-mono text-sm" value={s.seed} onchange={(e) => set({ seed: Number((e.target as HTMLInputElement).value), lockSeed: true })} disabled={isBusy} aria-label="Seed" />
        <Button variant="outline" size="icon-sm" title="New random seed" aria-label="New random seed" onclick={() => set({ seed: Math.floor(Math.random() * 2 ** 31) })} disabled={isBusy}><Dices class="size-4" /></Button>
        <Button variant={s.lockSeed ? "secondary" : "ghost"} size="sm" onclick={() => set({ lockSeed: !s.lockSeed })} disabled={isBusy}>
          {#if s.lockSeed}<Lock class="size-3.5" />Locked{:else}<LockOpen class="size-3.5" />Random{/if}
        </Button>
      </div>
    </ControlSection>

    <ControlSection title="Sampling">
      {#if p.steps}
        <SliderRow label="Steps" value={s.steps} min={p.steps.min} max={p.steps.max} step={1} onchange={(v) => set({ steps: v })} disabled={isBusy}
          hint={`More steps, more detail and time. Default ${p.steps.default}.`} />
      {:else}
        <p class="text-muted-foreground text-xs">This model always runs {p.fixedSteps ?? "its own"} steps.</p>
      {/if}
      {#if p.guidance}
        <SliderRow label="Guidance (CFG)" value={s.guidance} min={p.guidance.min} max={p.guidance.max} step={0.5} format={(v) => v.toFixed(1)} onchange={(v) => set({ guidance: v })} disabled={isBusy}
          hint="Above 1 (with a negative prompt) follows the prompt harder and runs twice as long per step." />
      {/if}
      {#if p.negative}
        <div>
          <Label class="mb-1 text-xs" for="img-neg">Negative prompt</Label>
          <Textarea id="img-neg" rows={2} class="text-sm" placeholder="blurry, watermark, extra fingers" value={s.negative} oninput={(e) => set({ negative: (e.target as HTMLTextAreaElement).value })} disabled={isBusy} />
        </div>
      {/if}
      {#if !p.guidance && !p.negative}
        <p class="text-muted-foreground text-xs">No guidance or negative prompt on this model.</p>
      {/if}
    </ControlSection>

    {#if p.img2img || p.edit > 0}
      <ControlSection title="Source image">
        <p class="text-muted-foreground text-[11px]">
          {#if p.editOnly}This model only edits: attach a source and describe the change.{:else}Attach a source image under the prompt.{/if}
          {#if p.edit > 0} Edit mode takes up to {p.edit} more reference images; refer to them as Picture 2, Picture 3…{/if}
        </p>
        {#if p.img2img}
          <SliderRow label="Variation strength" value={s.strength} min={0.1} max={1} step={0.05} format={(v) => v.toFixed(2)} onchange={(v) => set({ strength: v })} disabled={isBusy || !varying}
            hint="Variation mode only: low keeps the source, 1 nearly ignores it." />
        {/if}
      </ControlSection>
    {/if}

    {#if p.transparent}
      <ControlSection title="Output">
        <div class="flex items-center justify-between">
          <Label class="text-xs" for="img-transparent">Transparent background</Label>
          <Switch id="img-transparent" size="sm" checked={s.transparent} onCheckedChange={(v) => set({ transparent: v })} disabled={isBusy} />
        </div>
        <p class="text-muted-foreground text-[11px]">PNG with alpha: good for stickers, logos and cut-outs.</p>
      </ControlSection>
    {/if}
  {/snippet}
</ControlsLayout>
