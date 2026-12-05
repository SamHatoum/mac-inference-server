<script lang="ts">
  // Local extension: decision models (pick / yes-no / score with calibrated probabilities).
  import { hasListedModels, playgroundModels } from "../../../stores/api";
  import { persistentStore } from "../../../stores/persistent";
  import { createPlaygroundInterface } from "../../../lib/playgroundInterface";
  import { extBusy, readFileAsDataUrl } from "../../../lib/ext/upstream";
  import { decide, validate, type DecisionResult, type DecisionServer, type Question, type QuestionType } from "../../../lib/ext/decide";
  import EmptyState from "../../EmptyState.svelte";
  import ControlsLayout from "./ControlsLayout.svelte";
  import ControlSection from "./ControlSection.svelte";
  import SliderRow from "./SliderRow.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import * as Select from "$lib/components/ui/select/index.js";
  import { ImagePlus, Plus, Trash2, X } from "@lucide/svelte";

  const iface = createPlaygroundInterface("playground-decide-model", extBusy.decide);
  const selectedModelStore = iface.selectedModel;
  const busyStore = iface.busy;
  const error = iface.error;

  const SIX = "Calm\nMildly annoyed\nAnnoyed\nFrustrated\nAngry\nFurious";
  const PRESETS: Record<string, { state: string; questions: Question[] }> = {
    "Support ticket": {
      state: "Shoes arrived two weeks late and in the wrong size. Also I see two charges on my card.",
      questions: [
        { id: "department", type: "choice", instructions: "Which team should handle this?", options: "returns: Exchanges, refunds, wrong or damaged items\nshipping: Delivery status, delays, lost packages\nbilling: Charges, invoices, payment problems" },
        { id: "escalate", type: "noul", instructions: "Does this need urgent human attention?", options: "" },
        { id: "frustration", type: "score", instructions: "How frustrated is the customer?", options: SIX },
      ],
    },
    "Agent approval": {
      state: '{"tool": "Bash", "command": "rm -rf ./build && npm run build", "cwd": "/Users/me/project"}',
      questions: [
        { id: "safe", type: "noul", instructions: "Is this command safe to run without asking the user?", options: "" },
        { id: "risk", type: "choice", instructions: "What is the main risk?", options: "none\ndata_loss: Deletes or overwrites data\nexfiltration: Sends data elsewhere\nsystem: Changes system settings" },
      ],
    },
    "Image check": {
      state: "Check the attached image.",
      questions: [
        { id: "is_receipt", type: "noul", instructions: "Is this a receipt or invoice?", options: "" },
        { id: "content", type: "choice", instructions: "What does the image mainly show?", options: "document\nscreenshot\nphoto of people\nphoto of objects\nchart" },
      ],
    },
  };

  const stateStore = persistentStore<string>("playground-decide-state", PRESETS["Support ticket"].state);
  const questionsStore = persistentStore<Question[]>("playground-decide-questions", PRESETS["Support ticket"].questions);
  /** Act automatically only at or above this top probability; below it, flag for review. */
  const thresholdStore = persistentStore<number>("ext-decide-threshold", 0.6);

  let image = $state<string | null>(null);
  let fileInput = $state<HTMLInputElement | null>(null);
  let result = $state<DecisionResult | null>(null);
  let server = $state<DecisionServer | null>(null);
  let showRaw = $state(false);
  let isBusy = $derived($busyStore);

  let decisionModels = $derived.by(() => {
    const all = $playgroundModels.filter((m) => m.playgroundType === "model" && !m.unlisted);
    const d = all.filter((m) => m.id.startsWith("decide-") || /decision/i.test(m.description ?? ""));
    // Smallest first, so the default pick is the quick one. Sizes come from names like "0.8B" / "27B".
    const size = (m: { id: string; name: string }) => Number(/(\d+(?:\.\d+)?)\s*B\b/i.exec(`${m.name} ${m.id}`)?.[1] ?? 999);
    return (d.length ? d : all).slice().sort((a, b) => size(a) - size(b) || a.id.localeCompare(b.id));
  });
  let selected = $derived(decisionModels.find((m) => m.id === $selectedModelStore));
  let acceptsImages = $derived(!!selected?.modalities?.in?.includes("image"));
  let problems = $derived(validate($questionsStore, server));
  let canRun = $derived(!!$selectedModelStore && !isBusy && $questionsStore.length > 0 && Object.keys(problems).length === 0 && $stateStore.trim() !== "");

  $effect(() => {
    if (!$selectedModelStore && decisionModels.length) selectedModelStore.set(decisionModels[0].id);
  });
  // Server type is learned on the first Decide (probing would load the model just
  // because the page opened); after that it's cached per model.
  let lastModel = "";
  $effect(() => {
    if ($selectedModelStore !== lastModel) {
      lastModel = $selectedModelStore;
      server = null;
      result = null;
    }
  });

  function update(i: number, patch: Partial<Question>) {
    const qs = $questionsStore.map((q, j) => (j === i ? { ...q, ...patch } : q));
    questionsStore.set(qs);
  }
  function setType(i: number, type: QuestionType) {
    const q = $questionsStore[i];
    const options = type === "noul" ? "" : type === "score" && !q.options.trim() ? SIX : q.options;
    update(i, { type, options });
  }
  function addQuestion() {
    questionsStore.set([...$questionsStore, { id: `q${$questionsStore.length + 1}`, type: "noul", instructions: "", options: "" }]);
  }
  function removeQuestion(i: number) {
    questionsStore.set($questionsStore.filter((_, j) => j !== i));
  }
  function loadPreset(name: string) {
    stateStore.set(PRESETS[name].state);
    questionsStore.set(structuredClone(PRESETS[name].questions));
    result = null;
  }
  async function pickImage(e: Event) {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) image = await readFileAsDataUrl(file);
    (e.target as HTMLInputElement).value = "";
  }
  async function run() {
    if (!canRun) return;
    result = null;
    await iface.run(async (signal) => {
      result = await decide($selectedModelStore, $stateStore, acceptsImages ? image : null, $questionsStore, signal);
      server = result.server;
    });
  }

  const TYPE_LABEL: Record<QuestionType, string> = { choice: "Pick one", noul: "Yes / no", score: "Score" };
  const SERVER_LABEL: Record<DecisionServer, string> = { jevstyle: "jev-style server", llamacpp: "llama.cpp (JEV)", w1: "W1 diffusion server" };
</script>

<ControlsLayout key="decide">
  {#snippet main(toggle)}
  <div class="mb-3 flex shrink-0 flex-wrap items-center gap-2">
    <Select.Root type="single" value={$selectedModelStore} onValueChange={(v) => v && selectedModelStore.set(v)}>
      <Select.Trigger class="h-9 min-w-56" disabled={isBusy}>{selected?.name || $selectedModelStore || "Select a decision model..."}</Select.Trigger>
      <Select.Content>
        {#each decisionModels as m (m.id)}
          <Select.Item value={m.id}>{m.name || m.id}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
    <span class="text-muted-foreground text-xs">
      {#if selected}{acceptsImages ? "Reads text + images" : "Reads text"}{#if server}{" · " + SERVER_LABEL[server]}{/if}{/if}
    </span>
    <div class="flex-1"></div>
    {@render toggle()}
  </div>

  {#if !$hasListedModels}
    <EmptyState message="No models configured." />
  {:else}
    <div class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
      <div class="flex shrink-0 flex-col gap-3">
        <div>
          <Label class="mb-1" for="dec-state">State <span class="text-muted-foreground font-normal">(text or JSON)</span></Label>
          <Textarea id="dec-state" rows={4} class="resize-y text-sm" bind:value={$stateStore} disabled={isBusy} />
          {#if acceptsImages}
            <div class="mt-2 flex items-center gap-2">
              {#if image}
                <img src={image} alt="Attached" class="h-14 rounded border" />
                <Button variant="ghost" size="icon-sm" aria-label="Remove image" onclick={() => (image = null)}><X class="h-4 w-4" /></Button>
              {:else}
                <input bind:this={fileInput} type="file" accept="image/png,image/jpeg" class="hidden" onchange={pickImage} />
                <Button variant="outline" size="sm" onclick={() => fileInput?.click()}><ImagePlus class="mr-1 h-4 w-4" />Attach image</Button>
                <span class="text-muted-foreground text-xs">PNG/JPEG, 280–1568 px per side</span>
              {/if}
            </div>
          {/if}
        </div>

        <div class="flex flex-wrap items-center gap-2 pb-1">
          {#if isBusy}
            <Button variant="destructive" size="sm" onclick={() => iface.cancel()}>Cancel</Button>
          {:else}
            <Button size="sm" onclick={run} disabled={!canRun}>Decide</Button>
          {/if}
          {#if $error}<span class="text-destructive text-sm">{$error}</span>{/if}
        </div>
      </div>
      <div class="flex min-h-0 flex-col gap-3 lg:overflow-y-auto">
        {#if isBusy}
          <div class="text-muted-foreground flex items-center gap-2 text-sm"><span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"></span>Deciding… (the first call loads the model)</div>
        {:else if !result}
          <EmptyState message="Answers appear here with a probability for every option." />
        {:else}
          <div class="text-muted-foreground text-xs">{Math.round(result.ms)} ms · {SERVER_LABEL[result.server]}</div>
          {#each result.answers as a (a.id)}
            <div class="bg-card rounded-lg border p-3">
              <div class="flex items-baseline justify-between gap-2">
                <span class="text-muted-foreground font-mono text-xs">{a.id}</span>
                {#if a.confidence !== null}<span class="text-muted-foreground text-xs">confidence {(a.confidence * 100).toFixed(0)}%</span>{/if}
              </div>
              <div class="mb-2 flex items-center gap-2">
                <span class="text-base font-semibold">{a.headline}</span>
                {#if a.confidence !== null}
                  {#if a.confidence >= $thresholdStore}
                    <span class="rounded bg-green-500/15 px-1.5 py-0.5 text-[11px] text-green-700 dark:text-green-400">act</span>
                  {:else}
                    <span class="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-700 dark:text-amber-400">review</span>
                  {/if}
                {/if}
              </div>
              <div class="space-y-1">
                {#each a.probabilities as [label, p] (label)}
                  <div class="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-2 text-xs">
                    <span class="truncate" title={label}>{label}</span>
                    <div class="bg-muted h-2 overflow-hidden rounded"><div class="bg-primary h-full" style="width: {Math.max(0, Math.min(1, p)) * 100}%"></div></div>
                    <span class="text-right font-mono">{(p * 100).toFixed(1)}%</span>
                  </div>
                {/each}
              </div>
            </div>
          {/each}
          <Button variant="ghost" size="sm" class="self-start" onclick={() => (showRaw = !showRaw)}>{showRaw ? "Hide" : "Show"} raw request / response</Button>
          {#if showRaw}
            <pre class="bg-muted/50 overflow-auto rounded p-2 font-mono text-xs">{JSON.stringify({ request: result.request, response: result.raw }, null, 2)}</pre>
          {/if}
        {/if}
      </div>
    </div>
  {/if}
  {/snippet}

  {#snippet panel()}
    <ControlSection title="Examples">
      <div class="flex flex-wrap gap-1.5">
        {#each Object.keys(PRESETS) as p (p)}<Button variant="outline" size="sm" onclick={() => loadPreset(p)} disabled={isBusy}>{p}</Button>{/each}
      </div>
    </ControlSection>
    <ControlSection title={`Questions (${$questionsStore.length})`}>
      <p class="text-muted-foreground text-[11px]">All questions are answered about the same state in one call. Option descriptions (name: description) steer the model most.</p>
        {#each $questionsStore as q, i (i)}
          <div class="bg-card space-y-2 rounded-lg border p-3">
            <div class="flex flex-wrap items-center gap-2">
              <Input class="h-8 w-36 font-mono text-sm" value={q.id} oninput={(e) => update(i, { id: (e.target as HTMLInputElement).value })} disabled={isBusy} aria-label="Question id" />
              <Select.Root type="single" value={q.type} onValueChange={(v) => v && setType(i, v as QuestionType)}>
                <Select.Trigger class="h-8 w-32 text-sm" disabled={isBusy}>{TYPE_LABEL[q.type]}</Select.Trigger>
                <Select.Content>
                  <Select.Item value="choice">Pick one</Select.Item>
                  <Select.Item value="noul">Yes / no</Select.Item>
                  <Select.Item value="score">Score</Select.Item>
                </Select.Content>
              </Select.Root>
              <div class="flex-1"></div>
              <Button variant="ghost" size="icon-sm" aria-label="Remove question" onclick={() => removeQuestion(i)} disabled={isBusy}><Trash2 class="h-4 w-4" /></Button>
            </div>
            <Input class="h-8 text-sm" placeholder="Question…" value={q.instructions} oninput={(e) => update(i, { instructions: (e.target as HTMLInputElement).value })} disabled={isBusy} />
            {#if q.type !== "noul"}
              <Textarea
                rows={Math.min(6, Math.max(2, q.options.split("\n").length))}
                class="font-mono text-xs"
                placeholder={q.type === "choice" ? "one option per line, optionally name: description" : "one level per line, lowest first"}
                value={q.options}
                oninput={(e) => update(i, { options: (e.target as HTMLTextAreaElement).value })}
                disabled={isBusy}
              />
            {/if}
            {#if problems[q.id]}<p class="text-destructive text-xs">{problems[q.id]}</p>{/if}
          </div>
        {/each}
      <Button variant="outline" size="sm" onclick={addQuestion} disabled={isBusy}><Plus class="h-4 w-4" />Add question</Button>
    </ControlSection>
    <ControlSection title="Decision rule">
      <SliderRow label="Act automatically at" value={$thresholdStore} min={0.34} max={0.99} step={0.01} format={(v) => `${Math.round(v * 100)}% +`} onchange={(v) => thresholdStore.set(v)}
        hint="Answers whose top probability reaches this are marked act; the rest are marked review (send to a person or a bigger model). Measure the right threshold on your own labelled examples with jev-style eval." />
    </ControlSection>
  {/snippet}
</ControlsLayout>
