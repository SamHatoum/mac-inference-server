# 4. Models and the llama-swap config

## Download: `server/install/40-models.sh`

`server/models.tsv` lists every model with its Hugging Face repo, the **revision that was tested**, its destination and its size. The full set is about 700 GB; the reference box has about 900 GB free on its 2 TB disk after it. To fetch a subset, pass llama-swap IDs:

```sh
bash server/install/40-models.sh chat-qwen3.6-35b tts-kokoro embed-gemma2
```

The rows marked `-` are made by other steps: Z-Image in `50-media.sh`, and the JevStyle weights in `60-decision.sh`.

## The lineup (Dec 2026, all tested on the M2 Max)

**Groups:**

| Group | Behaviour |
|---|---|
| Main swap group (the default) | Holds one big model at a time |
| **speech** | Small audio and embedding models. They stay loaded next to the big model and unload after 10 idle minutes |
| **decide** | Small decision models. One at a time, next to the big model; cleared when a big model loads |

| ID | Display name | Speed / notes |
|---|---|---|
| chat-qwen3.8-flash | Qwen3.8 Flash 125B-A6B | ~50 tok/s, strongest; 101 GB on disk |
| chat-qwen3.8-27b | Qwen3.8 27B | ~25–30 tok/s, vision, tools, ANE prefill (+15–25% prefill, ~25 s load) |
| chat-qwen4-35b | Qwen4 35B-A3B | 73 tok/s, 805 tok/s prefill, vision, tools; needs trust_remote_code; no ANE |
| chat-qwen3.6-35b | Qwen3.6 35B-A3B | ~95–106 tok/s, fastest; ANE prefill |
| chat-qwen3.5-122b | Qwen3.5 122B-A10B | ~46–49 tok/s, vision, ANE prefill; turn thinking off for short answers |
| chat-gemma4-26b | Gemma 4 26B-A4B | ~58–63 tok/s, vision |
| chat-inkling2-mini | Inkling 2 Mini 26B-A3B | ~44–52 tok/s, vision, tools, 1M context |
| chat-kimi-linear-48b | Kimi Linear 48B-A3B | ~82–91 tok/s, tools |
| chat-gpt-oss-120b | GPT-OSS 120B | ~55–57 tok/s, tools |
| chat-kolibri1-78b | Kolibri 1 78B | ~86 tok/s; served by mlx-serve |
| chat-qwen3-omni-30b | Qwen3 Omni 30B-A3B | ~58–66 tok/s; audio in chat messages |
| code-laguna-s | Laguna S 2.1 118B-A8B | ~40–43 tok/s, agentic coder |
| code-flint-40b | Flint 40B-A2.5B | ~82–95 tok/s, tools |
| vision-minicpm-v4.7 | MiniCPM-V 4.7 35B-A3B | ~64 tok/s, best OCR |
| stt-nemotron | Nemotron 3.5 Transcribe | Most accurate transcription |
| stt-qwen3-asr | Qwen3 ASR 1.7B | speech group |
| tts-kokoro / tts-ming / tts-qwen3-clone | Kokoro / Ming 3.0 / Qwen3 TTS (voice clone) | speech group |
| voice-lfm3-omni | LFM3 Omni 2B | speech group; realtime `/v1/realtime`, STT, TTS |
| embed-gemma2 | EmbeddingGemma 2 | speech group; 768 dims |
| image-qwen-turbo / image-minimax-h3 / image-z-turbo | Qwen-Image / MiniMax H3 / Z-Image Turbo | ~20–80 s / ~130 s / ~70 s at 1024² |
| edit-mage-flow | Mage Flow Edit Turbo | ~15 s, `/v1/images/edits` |
| video-ltx2.5 | LTX 2.5 | Video with audio; `/upstream/video-ltx2.5/v1/video/generations` |
| decide-jev-0.8b / decide-jev-2b / decide-w1-jev | Decision models | ~90 / ~135 / ~270 ms per decision; decide group |
| decide-jev-27b-vl | JEV 27B VL | ~1.4 s, text and images; main swap group (29 GB) |

**Removed during pruning:**
- Flash-Next 3.5-bit, Qwen3.8 27B 4-bit, two Gemma 31Bs and Ornith 1.0 (near-duplicates).
- Unlimited-OCR-2, which loops forever on its own output.
- Kimi K3.1 Pro was never attempted. At 2.8T parameters it doesn't fit in 96 GB.

## `server/gen_config.py`: the source of truth

The tables at its top:

| Table | Contents |
|---|---|
| `T` | One row per model: id, display name, description, kind, weights path, backend model name and aliases. **kind** is one of `omlx`, `speech`, `mlxserve`, `mflux`, `jevstyle`, `w1` or `jevllama`. The backend name defaults to the folder name; aliases are the old names, so old clients keep working |
| `CAPS` | `(in modalities, out modalities, tools)`. llama-swap otherwise reports every model as text→text. These values decide which playground tab lists a model, e.g. Chat = in text/image and out text, Speech = out audio |
| `THINK` | How each chat model's thinking can be steered (see below). Emitted as llama-swap `metadata.thinking`, visible in `/v1/models` under `meta.llamaswap.thinking`. The UI's Thinking control adapts to it |
| `_EXTRA` | oMLX per-model settings that must survive regeneration: ANE prefill, `trust_remote_code`, context window |

Running it does the following:
- writes `~/inference/config.yaml` with the API key, `healthCheckTimeout: 900`, `startPort: 10001` and the groups;
- creates the `~/inference/models/<name>` symlink folders and the `~/inference/cache/<name>` folders;
- patches `omlx-home/model_settings.json`.

Apply with `bash server/install/70-config.sh`. It validates, then restarts llama-swap through `pkill`; launchd brings it back up.

### Thinking profiles (`THINK`)

These were verified against each chat template and by real requests:

| Mode | Models | Request field |
|---|---|---|
| levels | Qwen3.8 Flash and 27B (`off/low/medium/xhigh`), Qwen4 (`off/low/high/xhigh`), gpt-oss (`low/medium/high`), Kolibri (`none/low/medium/high`; mlx-serve, no budget) | `reasoning_effort`. `"off"` means `chat_template_kwargs.enable_thinking=false` |
| toggle | Qwen3.6, Qwen3.5 122B, Laguna, Gemma 4, MiniCPM-V, Qwen3-Omni | `chat_template_kwargs.enable_thinking` true or false |
| dial | Inkling 2 Mini, 0 to 0.99 | Numeric `reasoning_effort` |
| always | Flint | Thinks; there's no switch |
| none | Kimi Linear | Never thinks |

Where `budget: true`, oMLX's `thinking_budget` (the maximum number of thinking tokens) also works.

## Verify

```sh
ssh llm 'llama-swap -config ~/inference/config.yaml -validate && echo valid'
curl -s -H "Authorization: Bearer $KEY" http://<host>:8000/v1/models | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["data"]))'
```
