<script lang="ts">
  // Local extension: answers for the tool calls the model just made. Shown
  // above the composer until they are sent.
  import { Button } from "$lib/components/ui/button/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Wrench, Wand2 } from "@lucide/svelte";
  import type { ToolCall } from "../../../lib/types";
  import { sampleResult } from "../../../lib/ext/schemaFields";

  interface Props {
    calls: ToolCall[];
    disabled?: boolean;
    onsubmit: (results: Record<string, string>) => void;
  }
  let { calls, disabled = false, onsubmit }: Props = $props();

  let results = $state<Record<string, string>>({});
  let ready = $derived(calls.every((c) => (results[c.id] ?? "").trim() !== ""));

  function argsLine(args: string): string {
    try {
      const o = JSON.parse(args);
      return Object.entries(o).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(" · ");
    } catch {
      return args;
    }
  }
  function fillSamples() {
    results = Object.fromEntries(calls.map((c) => [c.id, results[c.id]?.trim() ? results[c.id] : sampleResult(c.function.name)]));
  }
</script>

<div class="bg-muted/40 mb-2 space-y-2 rounded-xl border border-dashed p-3">
  <div class="flex items-center justify-between gap-2">
    <p class="text-sm font-medium">The model wants to call {calls.length === 1 ? "a tool" : `${calls.length} tools`}. What did {calls.length === 1 ? "it" : "they"} return?</p>
    <Button variant="ghost" size="sm" onclick={fillSamples} {disabled} title="Fill in a plausible fake result"><Wand2 class="size-3.5" />Sample result</Button>
  </div>
  {#each calls as c (c.id)}
    <div class="space-y-1">
      <div class="flex items-center gap-1.5 text-xs"><Wrench class="size-3.5" /><span class="font-mono font-medium">{c.function.name}</span><span class="text-muted-foreground truncate">{argsLine(c.function.arguments)}</span></div>
      <Textarea rows={2} class="bg-background font-mono text-xs" placeholder={sampleResult(c.function.name)} bind:value={results[c.id]} {disabled} />
    </div>
  {/each}
  <div class="flex justify-end">
    <Button size="sm" onclick={() => onsubmit(results)} disabled={disabled || !ready}>Send {calls.length === 1 ? "result" : "results"} to the model</Button>
  </div>
</div>
