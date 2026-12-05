<script lang="ts">
  // Local extension: tool definitions for the Chat tab. Add tools from
  // templates or build them with the same field editor as the output schema;
  // the whole list is also editable as JSON.
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Tabs, TabsContent, TabsList, TabsTrigger } from "$lib/components/ui/tabs/index.js";
  import { Plus, Trash2, Wrench } from "@lucide/svelte";
  import FieldsEditor from "./FieldsEditor.svelte";
  import { toolsText, parseTools } from "../../../lib/ext/chatControls";
  import { fieldsToSchema, schemaToFields, TOOL_TEMPLATES, type Field, type ToolDef } from "../../../lib/ext/schemaFields";

  let { open = $bindable() }: { open: boolean } = $props();

  let view = $state<"visual" | "json">("visual");
  let tools = $state<ToolDef[]>([]);
  let selected = $state(0);
  let fields = $state<Field[] | null>([]);
  let jsonDraft = $state("");
  let jsonError = $state("");

  const pretty = (v: unknown) => JSON.stringify(v, null, 2);

  function select(i: number) {
    selected = i;
    fields = tools[i] ? schemaToFields(tools[i].function.parameters) : [];
  }

  function load(text: string) {
    jsonDraft = text;
    const p = parseTools(text);
    jsonError = p.ok ? "" : p.error;
    if (p.ok) {
      tools = p.value;
      select(Math.min(selected, Math.max(0, tools.length - 1)));
    } else if (view === "visual") {
      view = "json";
    }
  }

  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) load($toolsText);
    wasOpen = open;
  });

  function save(next: ToolDef[]) {
    tools = next;
    jsonDraft = pretty(next);
    jsonError = "";
    toolsText.set(jsonDraft);
  }

  function patchTool(patch: { name?: string; description?: string; parameters?: Record<string, unknown> }) {
    save(tools.map((t, i) => (i === selected ? { ...t, function: { ...t.function, ...patch } } : t)));
  }

  function setParams(next: Field[]) {
    fields = next;
    patchTool({ parameters: fieldsToSchema(next) });
  }

  function add(tool: ToolDef) {
    let name = tool.function.name;
    for (let n = 2; tools.some((t) => t.function.name === name); n++) name = `${tool.function.name}_${n}`;
    save([...tools, { ...tool, function: { ...tool.function, name } }]);
    select(tools.length - 1);
  }

  function remove(i: number) {
    save(tools.filter((_, j) => j !== i));
    select(Math.max(0, Math.min(selected, tools.length - 1)));
  }

  function setJson(text: string) {
    jsonDraft = text;
    const p = parseTools(text);
    jsonError = p.ok ? "" : p.error;
    toolsText.set(text);
    if (p.ok) {
      tools = p.value;
      select(Math.min(selected, Math.max(0, tools.length - 1)));
    }
  }

  const blank: ToolDef = { type: "function", function: { name: "my_tool", description: "", parameters: { type: "object", properties: {}, required: [], additionalProperties: false } } };
  let current = $derived(tools[selected]);
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="top-8 max-h-[calc(100dvh-4rem)] max-w-3xl translate-y-0 overflow-y-auto">
    <Dialog.Header>
      <Dialog.Title>Tools</Dialog.Title>
      <Dialog.Description>
        Functions the model may call. Nothing runs automatically: when the model calls one, you type (or fill in a sample) what it returned.
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-1.5">
      <Label class="text-xs">Add a tool</Label>
      <div class="flex flex-wrap gap-1.5">
        {#each TOOL_TEMPLATES as t (t.label)}
          <Button variant="outline" size="sm" onclick={() => add(t.tool)}><Plus class="size-3.5" />{t.label}</Button>
        {/each}
        <Button variant="ghost" size="sm" onclick={() => add(blank)}><Plus class="size-3.5" />Blank</Button>
      </div>
    </div>

    <Tabs bind:value={view} class="flex flex-col gap-2">
      <TabsList variant="line" class="justify-start">
        <TabsTrigger value="visual">Editor</TabsTrigger>
        <TabsTrigger value="json">JSON</TabsTrigger>
      </TabsList>
      <TabsContent value="visual">
        {#if !tools.length}
          <p class="text-muted-foreground rounded-md border border-dashed p-4 text-center text-sm">No tools yet. Add one above.</p>
        {:else}
          <div class="flex flex-col gap-3 sm:flex-row">
            <div class="flex shrink-0 flex-row flex-wrap gap-1 sm:w-44 sm:flex-col">
              {#each tools as t, i (i)}
                <button
                  type="button"
                  class="flex items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-left font-mono text-xs {i === selected ? 'bg-accent text-accent-foreground' : 'hover:bg-muted'}"
                  onclick={() => select(i)}
                >
                  <Wrench class="size-3.5 shrink-0" />{t.function.name || "(unnamed)"}
                </button>
              {/each}
            </div>
            {#if current}
              <div class="min-w-0 flex-1 space-y-3">
                <div class="flex items-end gap-2">
                  <div class="flex-1">
                    <Label class="mb-1 text-xs" for="tool-name">Function name</Label>
                    <Input id="tool-name" class="h-8 font-mono text-sm" value={current.function.name} oninput={(e) => patchTool({ name: (e.target as HTMLInputElement).value.replace(/\s+/g, "_") })} />
                  </div>
                  <Button variant="ghost" size="icon-sm" aria-label="Delete tool" title="Delete tool" onclick={() => remove(selected)}><Trash2 class="size-4" /></Button>
                </div>
                <div>
                  <Label class="mb-1 text-xs" for="tool-desc">What it does</Label>
                  <Input id="tool-desc" class="h-8 text-sm" placeholder="The model reads this to decide when to call it" value={current.function.description} oninput={(e) => patchTool({ description: (e.target as HTMLInputElement).value })} />
                </div>
                <div>
                  <Label class="mb-1 text-xs">Arguments</Label>
                  {#if fields}
                    <FieldsEditor {fields} onchange={setParams} addLabel="Add argument" />
                  {:else}
                    <p class="text-muted-foreground text-xs">These arguments use features the editor can't show; edit them in the JSON tab.</p>
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        {/if}
      </TabsContent>
      <TabsContent value="json" class="space-y-1">
        <Textarea rows={18} class="font-mono text-xs" spellcheck={false} value={jsonDraft} oninput={(e) => setJson((e.target as HTMLTextAreaElement).value)} />
        {#if jsonError}<p class="text-destructive text-xs">{jsonError}</p>{/if}
      </TabsContent>
    </Tabs>

    <Dialog.Footer>
      <Button onclick={() => (open = false)}>Done</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
