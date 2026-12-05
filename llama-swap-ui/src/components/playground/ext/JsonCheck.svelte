<script lang="ts">
  // Local extension: the verdict under a JSON reply (valid? matches schema?).
  import { CircleCheck, TriangleAlert, CircleX } from "@lucide/svelte";
  import { checkSchema, extractJson } from "../../../lib/ext/jsonSchemaCheck";

  let { content, schema }: { content: string; schema?: unknown } = $props();

  let verdict = $derived.by(() => {
    const j = extractJson(content);
    if (!j.ok) return { kind: "bad" as const, text: "Not valid JSON", errors: [j.error] };
    if (schema && typeof schema === "object") {
      const errors = checkSchema(j.value, schema as Record<string, unknown>);
      if (errors.length) return { kind: "warn" as const, text: `Valid JSON, ${errors.length} schema problem${errors.length > 1 ? "s" : ""}`, errors };
      return { kind: "ok" as const, text: "Matches the schema", errors: [] };
    }
    return { kind: "ok" as const, text: "Valid JSON", errors: [] };
  });
</script>

<div class="mx-auto -mt-2 mb-4 w-full max-w-3xl px-1 text-xs">
  <div class="flex items-center gap-1.5 font-medium {verdict.kind === 'ok' ? 'text-green-600 dark:text-green-400' : verdict.kind === 'warn' ? 'text-amber-600 dark:text-amber-400' : 'text-destructive'}">
    {#if verdict.kind === "ok"}<CircleCheck class="size-3.5" />{:else if verdict.kind === "warn"}<TriangleAlert class="size-3.5" />{:else}<CircleX class="size-3.5" />{/if}
    {verdict.text}
  </div>
  {#if verdict.errors.length}
    <ul class="text-muted-foreground mt-1 list-disc pl-5 font-mono">{#each verdict.errors.slice(0, 6) as e (e)}<li>{e}</li>{/each}</ul>
  {/if}
</div>
