# llama-swap playground extensions

Extends [llama-swap](https://github.com/mostlygeek/llama-swap)'s web UI (MIT, © its authors; the patch and kit are derived from it). Everything lives in new files except the edits in `upstream.patch`.

| Where | What it does |
|---|---|
| **Every playground tab** | Model picker + workspace + a **Controls side panel** (`ext/ControlsLayout.svelte`, `ControlSection`, `SliderRow`): a column on wide screens, an overlay on phones, open/closed remembered per tab. |
| **Chat** | Panel: system prompt, model-aware thinking (from `metadata.thinking`), sampling presets, output format with a visual schema builder (or drafted by the model), tools with a result loop, seed/stop/penalties, endpoint, history. JSON replies are checked against the schema. |
| **Images** (`ext/ImagesInterface.svelte`) | Controls built from the model's `metadata.controls`: sizes, batch, seed lock, steps, guidance, negative prompt, edit with references, variations, transparency. |
| **Video** (`ext/VideoInterface.svelte`) | LTX 2.5 via `/upstream/<model>/v1/video/generations`: quality recipes, pipeline, size grid, frames, steps, CFG, STG, refine, keyframes, soundtrack. MP4 encoded in the browser (WebCodecs + mp4-muxer), so the server needs no ffmpeg. |
| **Speech / Transcription** (`ext/SpeechExtInterface.svelte`, `ext/TranscribeInterface.svelte`) | oMLX's full request options: voices, cloning, speed, language, style, sampling, formats / language, vocabulary hint, subtitles, speaker turns, streaming, mic recording. |
| **Realtime / Decide** | Settings moved into the panel (Realtime adds voice and reply cap; Decide adds an act/review threshold). |
| **History** | Chat keeps 50 conversations; media outputs are kept in IndexedDB (`lib/ext/mediaHistory.ts`) behind a history icon on each tab. |
| **Connect** page | Base URL, key placeholder, TypeScript/curl examples per model category. |
| Elsewhere | Tab-relevant models only (auto-selects the first fit), display names in the sidebar, Rerank and Load Test removed. |

## How it is served

The server's Caddy (`~/inference/Caddyfile`) serves `/ui/*` from `~/inference/ui-ext/` and proxies everything else to llama-swap. Only the browser UI behind the Tailscale login uses it; apps on `:8000` are unaffected. To go back to stock, delete the `@ui` block in the Caddyfile and restart Caddy.

## Files

- `src/` — new files, copied into llama-swap's `ui/src/` (no conflicts on upgrade).
- `upstream.patch` — the only edits to llama-swap's own files: `ChatInterface.svelte` (Controls panel, tool turns, JSON display), `RealtimeInterface.svelte` (settings into the panel), `chatApi.ts` (an `extra` body field), `HistoryMenu.svelte` (icon button), `DocsInterface.svelte` (history limit), tab list and map, sidebar, model selector, speech voices, the Connect route. Regenerate it from a patched checkout with `git diff -- ui/src > upstream.patch`.
- `update.sh` — builds for the llama-swap version the server runs, runs llama-swap's type check and tests, deploys.

## Upgrading

After `brew upgrade llama-swap` on the server, run `./update.sh` here (the ssh host comes from `../laptop/local.env`, default alias `llm`). If the patch stops applying, the script says so and leaves the checkout for you (or Claude) to fix.
