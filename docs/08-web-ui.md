# 8. Web UI (extended llama-swap playground)

The UI kit lives in `llama-swap-ui/` and has its own README and `update.sh`. It extends llama-swap's own web UI rather than replacing it, so llama-swap upgrades stay easy.

## What it adds

- **Controls side panel (the pattern on every playground tab):**
  - Every tab has a model picker and the main workspace, plus a side panel of fine controls for that kind of model.
  - The panel is a fixed column on wide screens and an overlay on phones.
  - The Chat panel holds:
    - system prompt;
    - Thinking, which adapts to the selected model's `metadata.thinking` profile (toggle, levels or dial);
    - sampling, with presets;
    - output format: text, any JSON, or a schema built with a visual field editor or drafted by the model from a description, with every reply checked against the schema;
    - tools, from templates or the editor, with a fill-in tool-result loop;
    - seed, stop, penalties and endpoint;
    - chat history.

  - **Images:** size grid, batch and seed lock, steps/guidance/negative prompt where the model has them, edit mode with up to N reference images, variations with strength, transparent background. Built from the model's `metadata.controls` (`MEDIA` in gen_config.py).
  - **Video (LTX 2.5):** quality recipes (Fast/Good/Quality/Super = mlx-serve's), pipeline (one pass / two pass / HQ), size grid, length in 9+8k frames, steps, CFG, STG, refine steps, seed lock, start/end keyframes, a driving soundtrack with its guidance, prompt ideas. MP4 is encoded in the browser.
  - **Speech:** voice list from the backend, voice cloning from a reference clip (with one-click transcription of the clip), speed, language, style instructions, sampling, output format.
  - **Transcription:** upload or record from the mic, language, vocabulary hint, output as text / timestamps / SRT / VTT / speaker turns, live streaming text, temperature, max tokens.
  - **Realtime:** reply voice, max reply length, system prompt, hands-free voice-detection tuning.
  - **Decide:** examples, the question builder, and a decision rule (act vs review threshold).
- **History everywhere:** Chat keeps 50 conversations (upstream default was 1, which hid the button). Images, Video, Speech and Transcription keep their outputs in the browser's IndexedDB (`llama-swap-ext-media`, newest 100 per kind) behind the same history icon; picking one reopens it with its prompt and settings.
- **Model pickers** select the first model that fits a tab when nothing (or a model that doesn't fit) is selected.
- **Connect page** (sidebar):
  - Base URL and an API-key **placeholder**. The real key is never shown.
  - TypeScript (the default) and curl examples per model category, with syntax highlighting.
- **Everywhere:**
  - Each tab's model dropdown lists only the models that fit that tab (driven by `CAPS`).
  - Display names in the sidebar.
  - Speech voices are fetched from the backend.
  - The Rerank and Load Test tabs are removed.

## How it's built and served

- The server has **no Node**. `llama-swap-ui/update.sh` runs **on the laptop**:
  1. reads the server's llama-swap version over SSH;
  2. clones that tag, copies the kit's new files into `ui/src`, and runs `git apply --3way upstream.patch`;
  3. runs `npm ci`, llama-swap's own `svelte-check` and `vitest`, then the build;
  4. rsyncs the build to `~/inference/ui-ext` and the kit to `~/inference/llama-swap-ui-ext`.
- Caddy serves `/ui/*` from `~/inference/ui-ext`; everything else is proxied to llama-swap.
- **To go back to the stock UI,** delete the `@ui` handle in the Caddyfile and kill Caddy.

Upgrading is covered in `docs/upgrades/llama-swap.md`.
