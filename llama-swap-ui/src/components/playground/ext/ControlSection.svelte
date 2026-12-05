<script lang="ts">
  // Local extension: one collapsible section of a Controls panel.
  import type { Snippet } from "svelte";
  import { ChevronRight } from "@lucide/svelte";

  interface Props {
    title: string;
    open?: boolean;
    /** Something on the right of the header, e.g. a switch. Clicks on it don't toggle the section. */
    aside?: Snippet;
    children: Snippet;
  }
  let { title, open = true, aside, children }: Props = $props();
</script>

<details class="group border-b last:border-b-0" {open}>
  <summary class="flex cursor-pointer list-none items-center gap-1.5 py-2.5 text-sm font-medium select-none [&::-webkit-details-marker]:hidden">
    <ChevronRight class="text-muted-foreground size-4 transition-transform group-open:rotate-90" />{title}
    {#if aside}
      <span class="ml-auto" role="presentation" onclick={(e) => e.stopPropagation()}>{@render aside()}</span>
    {/if}
  </summary>
  <div class="mb-3 space-y-3">
    {@render children()}
  </div>
</details>
