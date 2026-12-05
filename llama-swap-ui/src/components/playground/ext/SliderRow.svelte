<script lang="ts">
  // Local extension: a labelled slider for a Controls panel. With `enabled`
  // it gets an on/off switch: off means "leave it to the model".
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";

  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onchange: (v: number) => void;
    format?: (v: number) => string;
    hint?: string;
    /** When given, the row can be switched off (= model default). */
    enabled?: boolean;
    onenabled?: (v: boolean) => void;
    offText?: string;
    disabled?: boolean;
    id?: string;
  }
  let { label, value, min, max, step, onchange, format = (v) => String(v), hint = "", enabled, onenabled, offText = "model default", disabled = false, id = `s-${label.toLowerCase().replace(/\W+/g, "-")}` }: Props = $props();
  let on = $derived(enabled === undefined || enabled);
</script>

<div>
  <div class="mb-1 flex items-center justify-between gap-2">
    <Label class="text-xs" for={id}>{label}</Label>
    <div class="flex items-center gap-2">
      <span class="text-muted-foreground font-mono text-xs">{on ? format(value) : offText}</span>
      {#if enabled !== undefined}
        <Switch size="sm" aria-label={`Set ${label}`} checked={enabled} onCheckedChange={(v) => onenabled?.(v)} {disabled} />
      {/if}
    </div>
  </div>
  <input
    {id}
    type="range"
    {min}
    {max}
    {step}
    {value}
    {disabled}
    class="accent-primary w-full disabled:opacity-40 {on ? '' : 'opacity-35'}"
    oninput={(e) => {
      onchange(Number((e.target as HTMLInputElement).value));
      if (!on) onenabled?.(true);
    }}
  />
  {#if hint}<p class="text-muted-foreground text-[11px]">{hint}</p>{/if}
</div>
