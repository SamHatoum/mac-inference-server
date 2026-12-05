<script lang="ts">
  // Local extension: the Chat tab's always-visible Controls panel (Open WebUI
  // style). Holds everything that used to sit behind the settings button
  // (system prompt, sampling, endpoint, history) plus thinking, output format
  // and tools.
  import type { Writable } from "svelte/store";
  import type { Snippet } from "svelte";
  import type { Endpoint } from "../../../lib/chatApi";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";
  import * as ToggleGroup from "$lib/components/ui/toggle-group/index.js";
  import { ChevronRight, Braces, Wrench, X } from "@lucide/svelte";
  import SchemaDialog from "./SchemaDialog.svelte";
  import ToolsDialog from "./ToolsDialog.svelte";
  import {
    formatMode, schemaText, schemaName, toolsOn, toolsText, toolChoice, thinking, extraParams,
    parseJson, parseTools, thinkingByModel, thinkingBudget, type FormatMode, type Thinking, type ToolChoice,
  } from "../../../lib/ext/chatControls";
  import { modelMeta, loadModelMeta } from "../../../lib/ext/modelMeta";
  import SliderRow from "./SliderRow.svelte";
  import { fieldSummary } from "../../../lib/ext/schemaFields";

  interface ParamEnabled { temperature: boolean; topP: boolean; minP: boolean; topK: boolean; maxTokens: boolean }
  interface Props {
    model: string;
    disabled?: boolean;
    systemPrompt: Writable<string>;
    endpoint: Writable<Endpoint>;
    enabled: Writable<ParamEnabled>;
    temperature: Writable<number>;
    topP: Writable<number>;
    topK: Writable<number>;
    minP: Writable<number>;
    maxTokens: Writable<number>;
    /** Upstream's history settings, rendered in the last section. */
    historySettings: Snippet;
    onclose?: () => void;
  }
  let { model, disabled = false, systemPrompt, endpoint, enabled, temperature, topP, topK, minP, maxTokens, historySettings, onclose }: Props = $props();

  let schemaOpen = $state(false);
  let toolsOpen = $state(false);

  let isChatCompletions = $derived($endpoint === "v1/chat/completions");

  // Thinking adapts to the selected model's profile (gen_config.py THINK -> /v1/models).
  loadModelMeta();
  let profile = $derived($modelMeta[model]?.thinking);
  let thinkValue = $derived($thinkingByModel[model] ?? "auto");
  let budget = $derived($thinkingBudget[model] ?? 0);
  function setThink(v: string | number) {
    thinkingByModel.update((m) => ({ ...m, [model]: v }));
  }
  function setBudget(v: number) {
    thinkingBudget.update((m) => ({ ...m, [model]: v }));
  }
  const LEVEL_LABEL: Record<string, string> = { off: "Off", none: "Off", low: "Low", minimal: "Minimal", medium: "Medium", high: "High", xhigh: "Max" };
  let schemaParsed = $derived(parseJson($schemaText));
  let toolsParsed = $derived(parseTools($toolsText));
  let toolNames = $derived(toolsParsed.ok ? toolsParsed.value.map((t) => t.function.name) : []);

  const PRESETS = [
    { label: "Precise", t: 0.2, p: 0.9 },
    { label: "Balanced", t: 0.7, p: 0.95 },
    { label: "Creative", t: 1.1, p: 1 },
  ];
  function preset(t: number, p: number) {
    temperature.set(t);
    topP.set(p);
    enabled.update((e) => ({ ...e, temperature: true, topP: true }));
  }
  function modelDefaults() {
    enabled.update((e) => ({ ...e, temperature: false, topP: false, topK: false, minP: false }));
  }
  function setExtra(key: string, value: string) {
    extraParams.update((p) => ({ ...p, [key]: value }));
  }

  const section = "group border-b last:border-b-0";
  const summary = "flex cursor-pointer list-none items-center gap-1.5 py-2.5 text-sm font-medium select-none [&::-webkit-details-marker]:hidden";
  const chevron = "size-4 text-muted-foreground transition-transform group-open:rotate-90";
</script>

{#snippet slider(label: string, key: keyof ParamEnabled, value: number, set: (v: number) => void, min: number, max: number, step: number, fmt: (v: number) => string, hint: string)}
  <div>
    <div class="mb-1 flex items-center justify-between gap-2">
      <Label class="text-xs" for={`cc-${key}`}>{label}</Label>
      <div class="flex items-center gap-2">
        <span class="text-muted-foreground font-mono text-xs">{$enabled[key] ? fmt(value) : "model default"}</span>
        <Switch size="sm" aria-label={`Set ${label}`} checked={$enabled[key]} onCheckedChange={(v) => enabled.update((e) => ({ ...e, [key]: v }))} {disabled} />
      </div>
    </div>
    <input id={`cc-${key}`} type="range" {min} {max} {step} class="accent-primary w-full disabled:opacity-40 {$enabled[key] ? '' : 'opacity-35'}" {value}
      oninput={(e) => { set(Number((e.target as HTMLInputElement).value)); if (!$enabled[key]) enabled.update((x) => ({ ...x, [key]: true })); }} {disabled} />
    {#if hint}<p class="text-muted-foreground text-[11px]">{hint}</p>{/if}
  </div>
{/snippet}

<div class="flex h-full flex-col">
  <div class="flex shrink-0 items-center justify-between border-b px-3 py-2">
    <span class="text-sm font-semibold">Controls</span>
    {#if onclose}
      <Button variant="ghost" size="icon-sm" aria-label="Hide controls" title="Hide controls" onclick={onclose}><X class="size-4" /></Button>
    {/if}
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-3">
    <details class={section} open>
      <summary class={summary}><ChevronRight class={chevron} />System prompt</summary>
      <Textarea class="mb-3 max-h-[40dvh] min-h-20 resize-y text-sm" rows={4} placeholder="You are a helpful assistant…" bind:value={$systemPrompt} {disabled} />
    </details>

    <details class={section} open>
      <summary class={summary}><ChevronRight class={chevron} />Thinking</summary>
      <div class="mb-3 space-y-2">
        {#if !profile}
          <ToggleGroup.Root type="single" variant="outline" size="sm" class="w-full" value={$thinking} onValueChange={(v) => v && thinking.set(v as Thinking)} disabled={disabled || !isChatCompletions}>
            <ToggleGroup.Item value="auto" class="flex-1">Model default</ToggleGroup.Item>
            <ToggleGroup.Item value="on" class="flex-1">On</ToggleGroup.Item>
            <ToggleGroup.Item value="off" class="flex-1">Off</ToggleGroup.Item>
          </ToggleGroup.Root>
          <p class="text-muted-foreground text-[11px]">Sends enable_thinking to models that support it.</p>
        {:else if profile.mode === "none"}
          <p class="text-muted-foreground text-xs">This model doesn't think before answering.</p>
        {:else if profile.mode === "always"}
          <p class="text-muted-foreground text-xs">This model always thinks first; it has no off switch. Cap it with a budget below.</p>
        {:else if profile.mode === "toggle"}
          <ToggleGroup.Root type="single" variant="outline" size="sm" class="w-full" value={String(thinkValue)} onValueChange={(v) => v && setThink(v)} disabled={disabled || !isChatCompletions}>
            <ToggleGroup.Item value="auto" class="flex-1">Model default</ToggleGroup.Item>
            <ToggleGroup.Item value="on" class="flex-1">On</ToggleGroup.Item>
            <ToggleGroup.Item value="off" class="flex-1">Off</ToggleGroup.Item>
          </ToggleGroup.Root>
          <p class="text-muted-foreground text-[11px]">This model only switches thinking on or off. Off answers right away; on reasons first.</p>
        {:else if profile.mode === "levels"}
          <ToggleGroup.Root type="single" variant="outline" size="sm" class="w-full flex-wrap" value={String(thinkValue === "auto" ? profile.default : thinkValue)} onValueChange={(v) => v && setThink(v)} disabled={disabled || !isChatCompletions}>
            {#each profile.levels as l (l)}
              <ToggleGroup.Item value={l} class="flex-1" title={l === profile.default ? "Model default" : l}>{LEVEL_LABEL[l] ?? l}{l === profile.default ? " ·" : ""}</ToggleGroup.Item>
            {/each}
          </ToggleGroup.Root>
          <p class="text-muted-foreground text-[11px]">
            Effort levels for this model ({profile.levels.join(" / ")}; default {profile.default}, marked ·).
            {profile.levels.includes("off") || profile.levels.includes("none") ? "Off skips thinking entirely." : "It can't be switched off; Low is the least."}
          </p>
        {:else if profile.mode === "dial"}
          <SliderRow label="Reasoning effort" value={typeof thinkValue === "number" ? thinkValue : profile.default} min={profile.min} max={profile.max} step={profile.step}
            format={(v) => v.toFixed(2)} onchange={(v) => setThink(v)} enabled={thinkValue !== "auto"} onenabled={(v) => setThink(v ? profile.default : "auto")} {disabled}
            hint={`A continuous dial on this model: ${profile.min} thinks least, ${profile.max} most (default ${profile.default}).`} />
        {/if}
        {#if profile && "budget" in profile && profile.budget}
          <SliderRow label="Thinking budget" value={budget || 1024} min={64} max={16384} step={64} format={(v) => `${v.toLocaleString()} tokens`}
            onchange={(v) => setBudget(v)} enabled={budget > 0} onenabled={(v) => setBudget(v ? 1024 : 0)} offText="no cap" disabled={disabled || !isChatCompletions}
            hint="Hard cap on thinking tokens; the model then has to answer. Works on any thinking model served by oMLX." />
        {/if}
      </div>
    </details>

    <details class={section} open>
      <summary class={summary}><ChevronRight class={chevron} />Output format</summary>
      <div class="mb-3 space-y-2">
        <ToggleGroup.Root type="single" variant="outline" size="sm" class="w-full" value={$formatMode} onValueChange={(v) => v && formatMode.set(v as FormatMode)} disabled={disabled || !isChatCompletions}>
          <ToggleGroup.Item value="text" class="flex-1">Text</ToggleGroup.Item>
          <ToggleGroup.Item value="json_object" class="flex-1">Any JSON</ToggleGroup.Item>
          <ToggleGroup.Item value="json_schema" class="flex-1">Schema</ToggleGroup.Item>
        </ToggleGroup.Root>
        {#if $formatMode === "json_object"}
          <p class="text-muted-foreground text-[11px]">Replies are valid JSON. Say what fields you want in your message.</p>
        {:else if $formatMode === "json_schema"}
          <button type="button" class="hover:bg-muted flex w-full items-start gap-2 rounded-md border p-2 text-left" onclick={() => (schemaOpen = true)} {disabled}>
            <Braces class="text-muted-foreground mt-0.5 size-4 shrink-0" />
            <span class="min-w-0 flex-1">
              <span class="block font-mono text-xs font-medium">{$schemaName || "response"}</span>
              <span class="text-muted-foreground block truncate text-xs">{schemaParsed.ok ? fieldSummary(schemaParsed.value) : "invalid JSON, click to fix"}</span>
            </span>
            <span class="text-primary text-xs">Edit</span>
          </button>
          <p class="text-muted-foreground text-[11px]">Replies match this shape exactly and are checked when they arrive.</p>
        {/if}
      </div>
    </details>

    <details class={section} open={$toolsOn}>
      <summary class={summary}>
        <ChevronRight class={chevron} />Tools
        <span class="ml-auto" role="presentation" onclick={(e) => e.stopPropagation()}>
          <Switch size="sm" aria-label="Use tools" checked={$toolsOn} onCheckedChange={(v) => toolsOn.set(v)} disabled={disabled || !isChatCompletions} />
        </span>
      </summary>
      <div class="mb-3 space-y-2">
        <button type="button" class="hover:bg-muted flex w-full items-start gap-2 rounded-md border p-2 text-left" onclick={() => (toolsOpen = true)} {disabled}>
          <Wrench class="text-muted-foreground mt-0.5 size-4 shrink-0" />
          <span class="min-w-0 flex-1 font-mono text-xs">
            {#if !toolsParsed.ok}<span class="text-destructive">{toolsParsed.error}</span>
            {:else if toolNames.length}{toolNames.join(", ")}
            {:else}<span class="text-muted-foreground font-sans">No tools yet</span>{/if}
          </span>
          <span class="text-primary text-xs">Edit</span>
        </button>
        <div class="flex items-center gap-2">
          <Label class="text-muted-foreground shrink-0 text-xs">The model</Label>
          <ToggleGroup.Root type="single" variant="outline" size="sm" class="flex-1" value={$toolChoice} onValueChange={(v) => v && toolChoice.set(v as ToolChoice)} disabled={disabled || !$toolsOn}>
            <ToggleGroup.Item value="auto" class="flex-1" title="Calls a tool when it decides to">may call</ToggleGroup.Item>
            <ToggleGroup.Item value="required" class="flex-1" title="Always calls a tool">must call</ToggleGroup.Item>
            <ToggleGroup.Item value="none" class="flex-1" title="Sees the tools but never calls them">never</ToggleGroup.Item>
          </ToggleGroup.Root>
        </div>
      </div>
    </details>

    <details class={section} open>
      <summary class={summary}><ChevronRight class={chevron} />Sampling</summary>
      <div class="mb-3 space-y-3">
        <div class="flex flex-wrap gap-1">
          {#each PRESETS as p (p.label)}
            <Button variant="outline" size="xs" onclick={() => preset(p.t, p.p)} {disabled}>{p.label}</Button>
          {/each}
          <Button variant="ghost" size="xs" onclick={modelDefaults} {disabled}>Model defaults</Button>
        </div>
        {@render slider("Temperature", "temperature", $temperature, (v) => temperature.set(v), 0, 2, 0.05, (v) => v.toFixed(2), "Lower is focused and repeatable, higher is more varied.")}
        {@render slider("Top P", "topP", $topP, (v) => topP.set(v), 0.01, 1, 0.01, (v) => v.toFixed(2), "")}
        {@render slider("Min P", "minP", $minP, (v) => minP.set(v), 0, 1, 0.01, (v) => v.toFixed(2), "")}
        <div class="grid grid-cols-2 gap-2">
          {#each [["Top K", "topK", $topK, topK, "0 = off"], ["Max tokens", "maxTokens", $maxTokens, maxTokens, "reply length cap"]] as const as [label, key, current, store, hint] (key)}
            <div>
              <div class="mb-1 flex items-center justify-between">
                <Label class="text-xs" for={`cc-${key}`}>{label}</Label>
                <Switch size="sm" aria-label={`Set ${label}`} checked={$enabled[key]} onCheckedChange={(v) => enabled.update((e) => ({ ...e, [key]: v }))} {disabled} />
              </div>
              <Input id={`cc-${key}`} type="number" min="0" class="h-8 text-sm" value={$enabled[key] ? current : ""} placeholder={hint}
                oninput={(e) => {
                  const v = (e.target as HTMLInputElement).value;
                  if (v !== "") { store.set(Math.round(Number(v))); enabled.update((x) => ({ ...x, [key]: true })); }
                }} {disabled} />
            </div>
          {/each}
        </div>
      </div>
    </details>

    <details class={section}>
      <summary class={summary}><ChevronRight class={chevron} />Advanced</summary>
      <div class="mb-3 space-y-2">
        <div class="grid grid-cols-2 gap-2">
          {#each [["seed", "Seed", "random"], ["presence_penalty", "Presence penalty", "off"], ["frequency_penalty", "Frequency penalty", "off"]] as [key, label, hint] (key)}
            <div>
              <Label class="mb-1 text-xs" for={`cx-${key}`}>{label}</Label>
              <Input id={`cx-${key}`} class="h-8 text-sm" placeholder={hint} value={$extraParams[key] ?? ""} oninput={(e) => setExtra(key, (e.target as HTMLInputElement).value)} disabled={disabled || !isChatCompletions} />
            </div>
          {/each}
        </div>
        <div>
          <Label class="mb-1 text-xs" for="cx-stop">Stop sequences (comma-separated)</Label>
          <Input id="cx-stop" class="h-8 text-sm" placeholder="none" value={$extraParams.stop ?? ""} oninput={(e) => setExtra("stop", (e.target as HTMLInputElement).value)} disabled={disabled || !isChatCompletions} />
        </div>
        <div>
          <Label class="mb-1 text-xs" for="cx-endpoint">API endpoint</Label>
          <select id="cx-endpoint" class="border-input bg-background h-8 w-full rounded-md border px-2 text-sm" value={$endpoint} onchange={(e) => endpoint.set((e.target as HTMLSelectElement).value as Endpoint)} {disabled}>
            <option value="v1/chat/completions">/v1/chat/completions (OpenAI)</option>
            <option value="v1/messages">/v1/messages (Anthropic)</option>
            <option value="v1/responses">/v1/responses (OpenAI Responses)</option>
          </select>
          {#if !isChatCompletions}<p class="mt-1 text-[11px] text-amber-600 dark:text-amber-400">Thinking, output format, tools and the extra parameters need /v1/chat/completions.</p>{/if}
        </div>
      </div>
    </details>

    <details class={section}>
      <summary class={summary}><ChevronRight class={chevron} />History</summary>
      <div class="mb-3">{@render historySettings()}</div>
    </details>
  </div>
</div>

<SchemaDialog bind:open={schemaOpen} {model} />
<ToolsDialog bind:open={toolsOpen} />
