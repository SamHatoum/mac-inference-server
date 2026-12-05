<script lang="ts">
  // Local extension: the output-schema editor. Start from a template, describe
  // it in words and let the selected model draft it, or build it field by
  // field; the JSON view is always one click away.
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { Tabs, TabsContent, TabsList, TabsTrigger } from "$lib/components/ui/tabs/index.js";
  import { Sparkles, LoaderCircle } from "@lucide/svelte";
  import FieldsEditor from "./FieldsEditor.svelte";
  import { schemaText, schemaName, parseJson } from "../../../lib/ext/chatControls";
  import { fieldsToSchema, schemaToFields, SCHEMA_TEMPLATES, GENERATE_SYSTEM_PROMPT, type Field } from "../../../lib/ext/schemaFields";
  import { postJson, chatUrl } from "../../../lib/ext/upstream";
  import { extractJson } from "../../../lib/ext/jsonSchemaCheck";

  interface Props {
    open: boolean;
    model: string;
  }
  let { open = $bindable(), model }: Props = $props();

  let view = $state<"fields" | "json">("fields");
  let fields = $state<Field[] | null>([]);
  let jsonDraft = $state("");
  let describe = $state("");
  let generating = $state(false);
  let genError = $state("");

  const pretty = (v: unknown) => JSON.stringify(v, null, 2);

  function loadFrom(text: string) {
    jsonDraft = text;
    const p = parseJson(text);
    fields = p.ok ? schemaToFields(p.value) : null;
    if (!fields && view === "fields") view = "json";
  }

  // Read the stored schema each time the dialog opens.
  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) loadFrom($schemaText);
    wasOpen = open;
  });

  function setFields(next: Field[]) {
    fields = next;
    jsonDraft = pretty(fieldsToSchema(next));
    schemaText.set(jsonDraft);
  }

  function setJson(text: string) {
    jsonDraft = text;
    schemaText.set(text);
    const p = parseJson(text);
    fields = p.ok ? schemaToFields(p.value) : null;
  }

  function useTemplate(t: (typeof SCHEMA_TEMPLATES)[number]) {
    schemaName.set(t.name);
    setJson(pretty(t.schema));
  }

  let jsonError = $derived.by(() => {
    const p = parseJson(jsonDraft);
    return p.ok ? "" : p.error;
  });

  async function generate() {
    if (!describe.trim() || !model) return;
    generating = true;
    genError = "";
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const r = await postJson<any>(chatUrl(), {
        model,
        stream: false,
        max_tokens: 2000,
        temperature: 0.2,
        response_format: { type: "json_object" },
        chat_template_kwargs: { enable_thinking: false },
        messages: [
          { role: "system", content: GENERATE_SYSTEM_PROMPT },
          { role: "user", content: describe.trim() },
        ],
      });
      const j = extractJson(r?.choices?.[0]?.message?.content ?? "");
      if (!j.ok) throw new Error("The model did not return valid JSON. Try again or pick a different model.");
      setJson(pretty(j.value));
      if (fields) view = "fields";
      const words = describe.trim().toLowerCase().match(/[a-z0-9]+/g) ?? [];
      if (words.length) schemaName.set(words.slice(0, 3).join("_"));
    } catch (e) {
      genError = e instanceof Error ? e.message : String(e);
    } finally {
      generating = false;
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="top-8 max-h-[calc(100dvh-4rem)] max-w-2xl translate-y-0 overflow-y-auto">
    <Dialog.Header>
      <Dialog.Title>Output schema</Dialog.Title>
      <Dialog.Description>Every reply will be JSON in exactly this shape. The server enforces it while generating.</Dialog.Description>
    </Dialog.Header>

    <div class="space-y-4">
      <div class="space-y-1.5">
        <Label class="text-xs">Start from a template</Label>
        <div class="flex flex-wrap gap-1.5">
          {#each SCHEMA_TEMPLATES as t (t.id)}
            <Button variant="outline" size="sm" title={t.hint} onclick={() => useTemplate(t)}>{t.label}</Button>
          {/each}
          <Button variant="ghost" size="sm" onclick={() => setFields([])}>Blank</Button>
        </div>
      </div>

      <div class="space-y-1.5">
        <Label class="text-xs" for="schema-describe">…or describe what you want</Label>
        <div class="flex gap-2">
          <Input
            id="schema-describe"
            placeholder="e.g. a job posting with title, salary range, remote yes/no and a list of skills"
            bind:value={describe}
            onkeydown={(e) => e.key === "Enter" && generate()}
            disabled={generating}
          />
          <Button onclick={generate} disabled={!describe.trim() || !model || generating} title={model ? `Drafted by ${model}` : "Select a model first"}>
            {#if generating}<LoaderCircle class="size-4 animate-spin" />{:else}<Sparkles class="size-4" />{/if}Generate
          </Button>
        </div>
        {#if genError}<p class="text-destructive text-xs">{genError}</p>{/if}
      </div>

      <div class="flex items-center gap-2">
        <Label class="shrink-0 text-xs" for="schema-name">Name</Label>
        <Input id="schema-name" class="h-8 font-mono text-sm" bind:value={$schemaName} placeholder="response" />
      </div>

      <Tabs bind:value={view} class="flex flex-col gap-2">
        <TabsList variant="line" class="justify-start">
          <TabsTrigger value="fields">Fields</TabsTrigger>
          <TabsTrigger value="json">JSON</TabsTrigger>
        </TabsList>
        <TabsContent value="fields">
          {#if fields}
            <FieldsEditor {fields} onchange={setFields} />
          {:else}
            <div class="text-muted-foreground space-y-2 rounded-md border border-dashed p-3 text-sm">
              <p>This schema uses features the field editor can't show (or it isn't valid JSON yet). Edit it in the JSON tab, or start over with fields.</p>
              <Button variant="outline" size="sm" onclick={() => setFields(fields ?? [])}>Start over with fields</Button>
            </div>
          {/if}
        </TabsContent>
        <TabsContent value="json" class="space-y-1">
          <Textarea rows={16} class="font-mono text-xs" spellcheck={false} value={jsonDraft} oninput={(e) => setJson((e.target as HTMLTextAreaElement).value)} />
          {#if jsonError}<p class="text-destructive text-xs">Not valid JSON: {jsonError}</p>{/if}
        </TabsContent>
      </Tabs>
    </div>

    <Dialog.Footer>
      <Button onclick={() => (open = false)}>Done</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
