<script lang="ts">
  // Local extension: visual editor for a list of schema fields (recursive for
  // groups and lists of groups). Used by the output-format and tool dialogs.
  import { Input } from "$lib/components/ui/input/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Plus, Trash2, ChevronRight, ChevronDown } from "@lucide/svelte";
  import { newField, TYPE_LABELS, ITEM_LABELS, type Field, type FieldType, type ItemType } from "../../../lib/ext/schemaFields";
  import FieldsEditor from "./FieldsEditor.svelte";

  interface Props {
    fields: Field[];
    onchange: (fields: Field[]) => void;
    depth?: number;
    disabled?: boolean;
    /** Label for the add button. */
    addLabel?: string;
  }
  let { fields, onchange, depth = 0, disabled = false, addLabel = "Add field" }: Props = $props();

  let openDetails = $state<Record<string, boolean>>({});

  function update(i: number, patch: Partial<Field>) {
    onchange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }
  function remove(i: number) {
    onchange(fields.filter((_, j) => j !== i));
  }
  function add() {
    onchange([...fields, newField()]);
  }
  function setType(i: number, type: FieldType) {
    const f = fields[i];
    const patch: Partial<Field> = { type };
    if ((type === "object" || (type === "array" && f.itemType === "object")) && f.children.length === 0) patch.children = [newField()];
    if (type === "enum" && f.options.length === 0) patch.options = ["option_a", "option_b"];
    update(i, patch);
  }
  function setItemType(i: number, itemType: ItemType) {
    const f = fields[i];
    const patch: Partial<Field> = { itemType };
    if (itemType === "object" && f.children.length === 0) patch.children = [newField()];
    if (itemType === "enum" && f.options.length === 0) patch.options = ["option_a", "option_b"];
    update(i, patch);
  }
  const showsOptions = (f: Field) => f.type === "enum" || (f.type === "array" && f.itemType === "enum");
  const showsChildren = (f: Field) => f.type === "object" || (f.type === "array" && f.itemType === "object");
  const selectClass =
    "border-input bg-background h-8 rounded-md border px-2 text-sm shadow-xs focus-visible:ring-ring/50 focus-visible:ring-[3px] outline-none disabled:opacity-50";
</script>

<div class="space-y-2 {depth > 0 ? 'border-l-2 border-muted pl-3' : ''}">
  {#each fields as f, i (f.id)}
    <div class="space-y-1.5">
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="text-muted-foreground hover:text-foreground -ml-1 p-0.5"
          title="Description"
          aria-label="Toggle description"
          onclick={() => (openDetails[f.id] = !openDetails[f.id])}
        >
          {#if openDetails[f.id] || f.description}<ChevronDown class="size-4" />{:else}<ChevronRight class="size-4" />{/if}
        </button>
        <Input
          class="h-8 w-36 min-w-0 flex-1 font-mono text-sm"
          placeholder="field_name"
          value={f.name}
          {disabled}
          oninput={(e) => update(i, { name: (e.target as HTMLInputElement).value.replace(/\s+/g, "_") })}
        />
        <select class={selectClass} value={f.type} {disabled} onchange={(e) => setType(i, (e.target as HTMLSelectElement).value as FieldType)} aria-label="Type">
          {#each Object.entries(TYPE_LABELS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
        </select>
        {#if f.type === "array"}
          <select class={selectClass} value={f.itemType} {disabled} onchange={(e) => setItemType(i, (e.target as HTMLSelectElement).value as ItemType)} aria-label="List of">
            {#each Object.entries(ITEM_LABELS) as [v, label] (v)}<option value={v}>{label}</option>{/each}
          </select>
        {/if}
        <label class="text-muted-foreground flex items-center gap-1 text-xs" title="The model must always fill this field">
          <input type="checkbox" class="accent-primary" checked={f.required} {disabled} onchange={(e) => update(i, { required: (e.target as HTMLInputElement).checked })} />required
        </label>
        <Button variant="ghost" size="icon-sm" aria-label="Remove field" title="Remove field" {disabled} onclick={() => remove(i)}><Trash2 class="size-3.5" /></Button>
      </div>

      {#if openDetails[f.id] || f.description}
        <Input
          class="ml-5 h-7 w-[calc(100%-1.25rem)] text-xs"
          placeholder="Description, helps the model (e.g. 'YYYY-MM-DD', '1 to 5')"
          value={f.description}
          {disabled}
          oninput={(e) => update(i, { description: (e.target as HTMLInputElement).value })}
        />
      {/if}

      {#if showsOptions(f)}
        <div class="ml-5">
          <Input
            class="h-7 text-xs"
            placeholder="Choices, comma-separated: positive, neutral, negative"
            value={f.options.join(", ")}
            {disabled}
            onchange={(e) => update(i, { options: (e.target as HTMLInputElement).value.split(",").map((s) => s.trim()).filter(Boolean) })}
          />
        </div>
      {/if}

      {#if showsChildren(f)}
        <div class="ml-5">
          <FieldsEditor fields={f.children} depth={depth + 1} {disabled} onchange={(children) => update(i, { children })} />
        </div>
      {/if}
    </div>
  {/each}
  <Button variant="ghost" size="sm" class="text-muted-foreground" {disabled} onclick={add}><Plus class="size-3.5" />{depth > 0 ? "Add sub-field" : addLabel}</Button>
</div>
