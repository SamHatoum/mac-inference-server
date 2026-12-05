<script lang="ts">
  // Local extension: developer docs — how to connect, and every model grouped by
  // what it does, with the endpoint and TypeScript + curl examples for each group.
  import hljs from "highlight.js/lib/core";
  import typescript from "highlight.js/lib/languages/typescript";
  import bash from "highlight.js/lib/languages/bash";
  import { models } from "../../stores/api";
  import type { Model } from "../../lib/types";
  import { Button } from "$lib/components/ui/button/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Tabs, TabsContent, TabsList, TabsTrigger } from "$lib/components/ui/tabs/index.js";
  import { Copy, Check } from "@lucide/svelte";

  hljs.registerLanguage("typescript", typescript);
  hljs.registerLanguage("bash", bash);

  const KEY = "YOUR_API_KEY";
  const host = typeof window !== "undefined" ? window.location.hostname : "your-server";
  const base = `http://${host}:8000`;
  const baseV1 = `${base}/v1`;

  let copied = $state("");
  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = key;
      setTimeout(() => (copied = ""), 1200);
    } catch {
      /* clipboard blocked */
    }
  }

  function highlight(text: string, lang: "typescript" | "bash"): string {
    return hljs.highlight(text, { language: lang }).value;
  }

  const AUTH = `-H "Authorization: Bearer ${KEY}"`;
  const JSONH = `-H "Content-Type: application/json"`;
  const clientWith = (imports = "") => `import OpenAI from "openai";
${imports ? imports + "\n" : ""}
const client = new OpenAI({ baseURL: "${baseV1}", apiKey: "${KEY}" });`;
  const CLIENT = clientWith();

  interface Category {
    key: string;
    title: string;
    blurb: string;
    endpoint: string;
    ts: (id: string) => string;
    curl: (id: string) => string;
  }

  const chatTs = (id: string) => `${CLIENT}

const reply = await client.chat.completions.create({
  model: "${id}",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(reply.choices[0].message.content);`;
  const chatCurl = (id: string) => `curl ${baseV1}/chat/completions \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "${id}", "messages": [{"role": "user", "content": "Hello!"}]}'`;

  const voiceFor = (id: string) => (/kokoro/i.test(id) ? "af_heart" : /lfm/i.test(id) ? "female" : "default");

  const CATEGORIES: Category[] = [
    {
      key: "chat",
      title: "Chat & reasoning",
      blurb: "General assistants. Tools, JSON-schema output (response_format) and streaming work on all of them; thinking can be switched off with chat_template_kwargs.enable_thinking.",
      endpoint: "POST /v1/chat/completions",
      ts: (id) => `${CLIENT}

// Structured output: the reply is guaranteed to match the schema
const reply = await client.chat.completions.create({
  model: "${id}",
  messages: [{ role: "user", content: "Name a colour and its hex code." }],
  response_format: {
    type: "json_schema",
    json_schema: {
      name: "colour",
      strict: true,
      schema: {
        type: "object",
        properties: { name: { type: "string" }, hex: { type: "string" } },
        required: ["name", "hex"],
        additionalProperties: false,
      },
    },
  },
});
console.log(JSON.parse(reply.choices[0].message.content ?? "{}"));`,
      curl: chatCurl,
    },
    {
      key: "code",
      title: "Coding",
      blurb: "Agentic coders with tool calling. Same API as chat; point your coding tool's OpenAI-compatible provider at the base URL.",
      endpoint: "POST /v1/chat/completions",
      ts: (id) => `${CLIENT}

const reply = await client.chat.completions.create({
  model: "${id}",
  messages: [{ role: "user", content: "Run the tests in ./api" }],
  tools: [{
    type: "function",
    function: {
      name: "run_shell",
      description: "Run a shell command",
      parameters: { type: "object", properties: { cmd: { type: "string" } }, required: ["cmd"] },
    },
  }],
});
console.log(reply.choices[0].message.tool_calls);`,
      curl: chatCurl,
    },
    {
      key: "vision",
      title: "Vision & OCR",
      blurb: "Send images as image_url parts (data URLs are fine). Chat models tagged “images in” read images too.",
      endpoint: "POST /v1/chat/completions",
      ts: (id) => `${clientWith('import { readFileSync } from "node:fs";')}

const image = readFileSync("scan.png").toString("base64");
const reply = await client.chat.completions.create({
  model: "${id}",
  messages: [{
    role: "user",
    content: [
      { type: "text", text: "Transcribe this document." },
      { type: "image_url", image_url: { url: \`data:image/png;base64,\${image}\` } },
    ],
  }],
});
console.log(reply.choices[0].message.content);`,
      curl: (id) => `curl ${baseV1}/chat/completions \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "${id}", "messages": [{"role": "user", "content": [
        {"type": "text", "text": "Transcribe this document."},
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,..."}}]}]}'`,
    },
    {
      key: "stt",
      title: "Speech to text",
      blurb: "Upload audio as multipart form data.",
      endpoint: "POST /v1/audio/transcriptions",
      ts: (id) => `${clientWith('import { createReadStream } from "node:fs";')}

const result = await client.audio.transcriptions.create({
  model: "${id}",
  file: createReadStream("meeting.wav"),
});
console.log(result.text);`,
      curl: (id) => `curl ${baseV1}/audio/transcriptions \\
  ${AUTH} \\
  -F model=${id} -F file=@meeting.wav`,
    },
    {
      key: "tts",
      title: "Text to speech",
      blurb: "Returns WAV audio. Each model has its own voices: list them with GET /v1/audio/voices?model=<id> (voice-cloning models accept any value).",
      endpoint: "POST /v1/audio/speech",
      ts: (id) => `${clientWith('import { writeFileSync } from "node:fs";')}

const audio = await client.audio.speech.create({
  model: "${id}",
  input: "Hello there!",
  voice: "${voiceFor(id)}", // see GET /v1/audio/voices?model=${id}
});
writeFileSync("hello.wav", Buffer.from(await audio.arrayBuffer()));`,
      curl: (id) => `# voices: curl "${baseV1}/audio/voices?model=${id}" ${AUTH}
curl ${baseV1}/audio/speech \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "${id}", "input": "Hello there!", "voice": "${voiceFor(id)}"}' -o hello.wav`,
    },
    {
      key: "voice",
      title: "Realtime voice",
      blurb: "Speech-to-speech over a WebSocket using the OpenAI Realtime event protocol. One live session per model at a time. Also works for chat, STT and TTS.",
      endpoint: "WS /v1/realtime?model=<id>",
      ts: (id) => `import WebSocket from "ws";

const ws = new WebSocket("ws://${host}:8000/v1/realtime?model=${id}", {
  headers: { Authorization: "Bearer ${KEY}" },
});
ws.on("open", () => {
  ws.send(JSON.stringify({ type: "session.update", session: { modalities: ["audio", "text"] } }));
  // stream microphone audio with { type: "input_audio_buffer.append", audio: <base64 pcm16> }
});
ws.on("message", (data) => console.log(JSON.parse(data.toString()).type));`,
      curl: (id) => `# curl cannot speak WebSocket; use websocat:
websocat -H "Authorization: Bearer ${KEY}" \\
  "ws://${host}:8000/v1/realtime?model=${id}"`,
    },
    {
      key: "embed",
      title: "Embeddings",
      blurb: "Vectors for search and RAG.",
      endpoint: "POST /v1/embeddings",
      ts: (id) => `${CLIENT}

const { data } = await client.embeddings.create({
  model: "${id}",
  input: ["first text", "second text"],
});
console.log(data[0].embedding.length);`,
      curl: (id) => `curl ${baseV1}/embeddings \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "${id}", "input": ["first text", "second text"]}'`,
    },
    {
      key: "image",
      title: "Image generation",
      blurb: "Returns base64 PNGs in data[].b64_json. Larger sizes take longer (about 1–2 min at 1024²).",
      endpoint: "POST /v1/images/generations",
      ts: (id) => `${clientWith('import { writeFileSync } from "node:fs";')}

const result = await client.images.generate({
  model: "${id}",
  prompt: "a lighthouse at dusk, oil painting",
  size: "1024x1024",
});
writeFileSync("lighthouse.png", Buffer.from(result.data![0].b64_json!, "base64"));`,
      curl: (id) => `curl ${baseV1}/images/generations \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "${id}", "prompt": "a lighthouse at dusk, oil painting", "size": "1024x1024"}'`,
    },
    {
      key: "edit",
      title: "Image editing",
      blurb: "Edit an image from an instruction.",
      endpoint: "POST /v1/images/edits",
      ts: (id) => `${clientWith('import { createReadStream, writeFileSync } from "node:fs";')}

const result = await client.images.edit({
  model: "${id}",
  image: createReadStream("photo.png"),
  prompt: "make it winter",
});
writeFileSync("winter.png", Buffer.from(result.data![0].b64_json!, "base64"));`,
      curl: (id) => `curl ${baseV1}/images/edits \\
  ${AUTH} \\
  -F model=${id} -F image=@photo.png -F prompt="make it winter"`,
    },
    {
      key: "video",
      title: "Video",
      blurb: "Not an OpenAI endpoint: call the model's own server through /upstream/<id>/ and name the backend model in the body (see the model's description). Returns raw RGB frames + PCM audio; the playground's Video tab turns them into MP4.",
      endpoint: "POST /upstream/<id>/v1/video/generations",
      ts: (id) => `const res = await fetch("${base}/upstream/${id}/v1/video/generations", {
  method: "POST",
  headers: { Authorization: "Bearer ${KEY}", "Content-Type": "application/json" },
  body: JSON.stringify({
    model: "<backend name from the description>",
    prompt: "waves at sunset",
    width: 704, height: 480, num_frames: 97, // 4 s at 24 fps
  }),
});
const { width, height, fps, frames, data, audio_data } = await res.json();
// data: base64 RGB8 frames; audio_data: base64 PCM s16le`,
      curl: (id) => `curl ${base}/upstream/${id}/v1/video/generations \\
  ${AUTH} ${JSONH} \\
  -d '{"model": "<backend name from the description>", "prompt": "waves at sunset",
       "width": 704, "height": 480, "num_frames": 97}'`,
    },
    {
      key: "decide",
      title: "Decision models",
      blurb: "Classify, route and score with calibrated probabilities instead of text. Most use POST /upstream/<id>/v1/systemone; check each model's description for its format.",
      endpoint: "POST /upstream/<id>/v1/systemone",
      ts: (id) => `const res = await fetch("${base}/upstream/${id}/v1/systemone", {
  method: "POST",
  headers: { Authorization: "Bearer ${KEY}", "Content-Type": "application/json" },
  body: JSON.stringify({
    state: "Two charges on my card for one order.",
    questions: {
      team: { type: "choice", instructions: "Which team?", criteria: { billing: null, shipping: null, returns: null } },
      urgent: { type: "noul", instructions: "Is it urgent?" },
    },
  }),
});
const { answers } = await res.json();
console.log(answers.team.choice, answers.team.probabilities, answers.urgent.noul);`,
      curl: (id) => `curl ${base}/upstream/${id}/v1/systemone \\
  ${AUTH} ${JSONH} \\
  -d '{"state": "Two charges on my card for one order.",
       "questions": {
         "team": {"type": "choice", "instructions": "Which team?",
                  "criteria": {"billing": null, "shipping": null, "returns": null}},
         "urgent": {"type": "noul", "instructions": "Is it urgent?"}}}'`,
    },
    { key: "other", title: "Other", blurb: "Models without a role prefix.", endpoint: "see description", ts: chatTs, curl: chatCurl },
  ];

  function categoryOf(m: Model): string {
    const prefix = m.id.split("-")[0];
    if (CATEGORIES.some((c) => c.key === prefix)) return prefix;
    const i = m.modalities?.in ?? [];
    const o = m.modalities?.out ?? [];
    if (o.includes("video")) return "video";
    if (o.includes("image")) return i.includes("image") ? "edit" : "image";
    if (o.includes("audio")) return i.includes("audio") ? "voice" : "tts";
    if (i.includes("audio") && o.includes("text")) return "stt";
    if (o.includes("text")) return "chat";
    return "other";
  }

  let grouped = $derived.by(() => {
    const local = $models.filter((m) => !m.unlisted && !m.peerID);
    return CATEGORIES.map((c) => ({
      cat: c,
      models: local.filter((m) => categoryOf(m) === c.key).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })),
    })).filter((g) => g.models.length > 0);
  });

  function tags(m: Model): string[] {
    const t: string[] = [];
    const i = m.modalities?.in ?? [];
    if (m.capabilities?.vision || i.includes("image")) t.push("images in");
    if (i.includes("audio")) t.push("audio in");
    if (m.capabilities?.function_calling) t.push("tools");
    if (m.state === "ready") t.push("loaded");
    return t;
  }

  const TOP_TS = `${CLIENT}

const reply = await client.chat.completions.create({
  model: "chat-qwen3.6-35b",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(reply.choices[0].message.content);`;
  const TOP_CURL = `curl ${baseV1}/models ${AUTH}`;
  const TOP_ENV = `# Most OpenAI-compatible tools read these
export OPENAI_BASE_URL="${baseV1}"
export OPENAI_API_KEY="${KEY}"`;
</script>

{#snippet copyButton(text: string, key: string)}
  <Button variant="ghost" size="icon-sm" class="absolute top-1.5 right-1.5" aria-label="Copy" onclick={() => copy(text, key)}>
    {#if copied === key}<Check class="h-3.5 w-3.5" />{:else}<Copy class="h-3.5 w-3.5" />{/if}
  </Button>
{/snippet}

{#snippet code(text: string, lang: "typescript" | "bash", key: string)}
  <div class="prose relative">
    <pre class="bg-muted/60 m-0 overflow-x-auto rounded-md p-3 pr-10 text-xs leading-relaxed"><code class="hljs language-{lang} !bg-transparent !p-0 font-mono">{@html highlight(text, lang)}</code></pre>
    {@render copyButton(text, key)}
  </div>
{/snippet}

{#snippet examples(ts: string, curl: string, key: string)}
  <Tabs value="ts">
    <TabsList variant="line" class="justify-start">
      <TabsTrigger value="ts">TypeScript</TabsTrigger>
      <TabsTrigger value="curl">curl</TabsTrigger>
    </TabsList>
    <TabsContent value="ts">{@render code(ts, "typescript", `${key}-ts`)}</TabsContent>
    <TabsContent value="curl">{@render code(curl, "bash", `${key}-curl`)}</TabsContent>
  </Tabs>
{/snippet}

<div class="h-full overflow-y-auto">
  <div class="mx-auto max-w-5xl space-y-6 p-1 pb-10">
    <Card.Root>
      <Card.Header>
        <Card.Title>Connect</Card.Title>
        <Card.Description>An OpenAI-compatible API on your tailnet. Any OpenAI SDK or tool works: set the base URL and the API key.</Card.Description>
      </Card.Header>
      <Card.Content class="space-y-4">
        <div class="grid gap-3 sm:grid-cols-[9rem_1fr] sm:items-center">
          <span class="text-muted-foreground text-sm">Base URL</span>
          <div class="relative">
            <code class="bg-muted/60 block rounded-md px-3 py-2 pr-10 font-mono text-sm">{baseV1}</code>
            {@render copyButton(baseV1, "base")}
          </div>
          <span class="text-muted-foreground text-sm">API key</span>
          <div>
            <code class="bg-muted/60 block rounded-md px-3 py-2 font-mono text-sm">{KEY}</code>
            <p class="text-muted-foreground mt-1 text-xs">Sent as <code>Authorization: Bearer &lt;key&gt;</code>. Ask the server owner for the key; it is never shown here.</p>
          </div>
          <span class="text-muted-foreground text-sm">Access</span>
          <p class="text-sm">Reachable only from devices on the tailnet. Models load on first use (a few seconds to ~30 s); one large model runs at a time, and small speech and decision models run beside it.</p>
        </div>

        <Tabs value="ts">
          <TabsList variant="line" class="justify-start">
            <TabsTrigger value="ts">TypeScript</TabsTrigger>
            <TabsTrigger value="curl">curl</TabsTrigger>
            <TabsTrigger value="env">Env vars</TabsTrigger>
          </TabsList>
          <TabsContent value="ts">{@render code(TOP_TS, "typescript", "top-ts")}</TabsContent>
          <TabsContent value="curl">{@render code(TOP_CURL, "bash", "top-curl")}</TabsContent>
          <TabsContent value="env">{@render code(TOP_ENV, "bash", "top-env")}</TabsContent>
        </Tabs>
      </Card.Content>
    </Card.Root>

    <nav class="flex flex-wrap gap-2 text-sm">
      {#each grouped as g (g.cat.key)}
        <a href={`#/connect`} class="bg-muted/60 hover:bg-muted rounded-full px-3 py-1" onclick={(e) => { e.preventDefault(); document.getElementById(`cat-${g.cat.key}`)?.scrollIntoView({ behavior: "smooth" }); }}>
          {g.cat.title} <span class="text-muted-foreground">{g.models.length}</span>
        </a>
      {/each}
    </nav>

    {#each grouped as g (g.cat.key)}
      <Card.Root id={`cat-${g.cat.key}`}>
        <Card.Header>
          <Card.Title class="flex flex-wrap items-baseline gap-x-3">
            {g.cat.title}
            <code class="text-muted-foreground font-mono text-xs font-normal">{g.cat.endpoint}</code>
          </Card.Title>
          <Card.Description>{g.cat.blurb}</Card.Description>
        </Card.Header>
        <Card.Content class="space-y-4">
          <div class="divide-y rounded-md border">
            {#each g.models as m (m.id)}
              <div class="flex flex-wrap items-start gap-x-4 gap-y-1 px-3 py-2.5">
                <div class="min-w-48 flex-1">
                  <div class="font-medium">{m.name || m.id}</div>
                  {#if m.description}<div class="text-muted-foreground text-xs">{m.description}</div>{/if}
                  {#if tags(m).length}
                    <div class="mt-1 flex flex-wrap gap-1">
                      {#each tags(m) as t (t)}<span class="bg-muted rounded px-1.5 py-0.5 text-[11px]">{t}</span>{/each}
                    </div>
                  {/if}
                </div>
                <button class="bg-muted/60 hover:bg-muted flex items-center gap-1.5 rounded px-2 py-1 font-mono text-xs" title="Copy model id" onclick={() => copy(m.id, `id-${m.id}`)}>
                  {m.id}
                  {#if copied === `id-${m.id}`}<Check class="h-3 w-3" />{:else}<Copy class="h-3 w-3" />{/if}
                </button>
              </div>
            {/each}
          </div>
          <div>
            <div class="text-muted-foreground mb-1 text-xs">Example with {g.models[0].id}</div>
            {@render examples(g.cat.ts(g.models[0].id), g.cat.curl(g.models[0].id), `ex-${g.cat.key}`)}
          </div>
        </Card.Content>
      </Card.Root>
    {/each}
  </div>
</div>
