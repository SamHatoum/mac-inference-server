<script lang="ts">
  // Local extension: the shared "content + Controls panel" layout every
  // playground tab uses. On wide screens the panel is a side column (its
  // open/closed state remembered per tab); on narrow ones an overlay.
  import type { Snippet } from "svelte";
  import { persistentStore } from "../../../stores/persistent";
  import { Button } from "$lib/components/ui/button/index.js";
  import { SlidersHorizontal, X } from "@lucide/svelte";

  interface Props {
    /** Remembers the panel state per tab. */
    key: string;
    /** The tab's content; gets a button that opens the panel when it is closed. */
    main: Snippet<[Snippet]>;
    /** The panel's sections. */
    panel: Snippet;
    title?: string;
  }
  let { key, main, panel, title = "Controls" }: Props = $props();

  // svelte-ignore state_referenced_locally
  const openStore = persistentStore<boolean>(`ext-controls-open-${key}`, true);
  let isWide = $state(typeof window === "undefined" || window.innerWidth >= 1024);
  let narrowOpen = $state(false);
  $effect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => (isWide = mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  });
  let open = $derived(isWide ? $openStore : narrowOpen);
  function setOpen(v: boolean) {
    if (isWide) openStore.set(v);
    else narrowOpen = v;
  }
</script>

{#snippet toggle()}
  {#if !open}
    <Button variant="outline" onclick={() => setOpen(true)} title="Show controls" aria-label="Show controls">
      <SlidersHorizontal />
      <span class="hidden sm:inline">Controls</span>
    </Button>
  {/if}
{/snippet}

<div class="relative flex h-full gap-3">
  <div class="flex h-full min-w-0 flex-1 flex-col">
    {@render main(toggle)}
  </div>
  {#if open}
    {#if !isWide}
      <button type="button" class="fixed inset-0 z-40 bg-black/30" aria-label="Close controls" onclick={() => setOpen(false)}></button>
    {/if}
    <aside class={isWide ? "bg-card flex h-full w-[340px] shrink-0 flex-col overflow-hidden rounded-lg border" : "bg-card fixed inset-y-0 right-0 z-50 flex w-[min(360px,92vw)] flex-col border-l shadow-xl"}>
      <div class="flex shrink-0 items-center justify-between border-b px-3 py-2">
        <span class="text-sm font-semibold">{title}</span>
        <Button variant="ghost" size="icon-sm" aria-label="Hide controls" title="Hide controls" onclick={() => setOpen(false)}><X class="size-4" /></Button>
      </div>
      <div class="min-h-0 flex-1 overflow-y-auto px-3">
        {@render panel()}
      </div>
    </aside>
  {/if}
</div>
