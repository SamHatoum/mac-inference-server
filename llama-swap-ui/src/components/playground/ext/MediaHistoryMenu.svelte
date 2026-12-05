<script lang="ts">
  // Local extension: the history icon of the media tabs, like Chat's. Lists
  // saved generations of one kind, newest first; picking one reopens it.
  import { History, Music, FileText, Trash2 } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu/index.js";
  import { formatRelativeTime } from "../../../lib/relativeTime";
  import { listMedia, clearMedia, deleteMedia, mediaHistoryVersion, type MediaItem, type MediaKind } from "../../../lib/ext/mediaHistory";

  interface Props {
    kind: MediaKind;
    disabled?: boolean;
    onSelect: (item: MediaItem) => void;
  }
  let { kind, disabled = false, onSelect }: Props = $props();

  let open = $state(false);
  let items = $state<MediaItem[]>([]);
  $effect(() => {
    void $mediaHistoryVersion;
    if (open) void listMedia(kind).then((l) => (items = l));
  });

  async function clear() {
    if (!confirm(`Erase all saved ${kind === "image" ? "images" : kind === "video" ? "videos" : kind === "speech" ? "speech clips" : "transcripts"} in this browser?`)) return;
    await clearMedia(kind);
    items = [];
  }
</script>

<DropdownMenu.Root bind:open>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="outline" size="icon" class="shrink-0" {disabled} title="History: reopen an earlier result" aria-label="History">
        <History />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="start" class="max-h-96 w-80 overflow-y-auto">
    {#if items.length === 0}
      <div class="text-muted-foreground px-2 py-1.5 text-sm">Nothing saved yet. Results are kept in this browser.</div>
    {:else}
      {#each items as item (item.id)}
        <DropdownMenu.Item onSelect={() => onSelect(item)} class="group items-start gap-2">
          {#if item.thumb}
            <img src={item.thumb} alt="" class="size-10 shrink-0 rounded object-cover" />
          {:else}
            <span class="bg-muted flex size-10 shrink-0 items-center justify-center rounded">
              {#if kind === "transcript"}<FileText class="size-4" />{:else}<Music class="size-4" />{/if}
            </span>
          {/if}
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm">{item.title || "(untitled)"}</span>
            <span class="text-muted-foreground block truncate text-xs">{formatRelativeTime(item.createdAt)} · {item.info}</span>
          </span>
          <button type="button" class="text-muted-foreground hover:text-destructive invisible p-1 group-hover:visible" title="Delete" aria-label="Delete"
            onclick={(e) => { e.stopPropagation(); e.preventDefault(); void deleteMedia(item.id).then(() => (items = items.filter((x) => x.id !== item.id))); }}>
            <Trash2 class="size-3.5" />
          </button>
        </DropdownMenu.Item>
      {/each}
    {/if}
    <DropdownMenu.Separator />
    <DropdownMenu.Item variant="destructive" disabled={items.length === 0} onSelect={clear}>Clear history</DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
