# Add, replace or remove a model (end to end)

## 1. Choose

- **Fit:** check it fits in 96 GB with headroom. Weights plus KV cache must stay under the 93388 MB wired limit, and big models run one at a time.
- **Speed:** modelfit.io (M2 Max, 38-core GPU, 96 GB) is a good guide to which quantisations run well.
- **Format:** prefer an MLX checkpoint oMLX can load (oQ4e/oQ8e/mtp builds from `Jundot` or `mlx-community`). For other formats, check which runtime supports the `model_type` in its `config.json`.
- **Licence:** read it. Several media models restrict commercial use.
- **Disk:** check `df -h /`. Ask the owner before downloads over about 50 GB.

## 2. Download, pinned

```sh
curl -s https://huggingface.co/api/models/<org>/<repo> | python3 -c 'import json,sys;d=json.load(sys.stdin);print(d["sha"])'
```

Add a row to `server/models.tsv` with that revision, then run `laptop/push.sh 40-models` (or pass the new ID to `40-models.sh`).

If the repo ships **custom code** (`*.py` files and `auto_map` in `config.json`), read every file before setting `trust_remote_code`. Look for network calls, subprocesses, `exec`/`eval` and file writes. We did this for Qwen4's four tokenizer files.

## 3. Register it in `server/gen_config.py`

1. **`T` row:** `(id, display name, description, kind, weights path, backend name or None, aliases)`.
   - IDs are role-prefixed: `chat-`, `code-`, `vision-`, `stt-`, `tts-`, `voice-`, `embed-`, `image-`, `edit-`, `video-`, `decide-`.
   - Display names look like modelfit's, e.g. "Qwen3.6 35B-A3B".
   - Keep any old name as an alias.
2. **`CAPS`:** `(in, out, tools)`. This decides which playground tab lists the model and whether the UI offers tools. Check by testing. For example, Qwen3-Omni refuses the STT and TTS endpoints, so it's chat-only.
3. **`THINK` (every chat model needs an entry):**
   - **Read its chat template** (`chat_template.jinja` or `tokenizer_config.json`). Look for `enable_thinking`, which means the toggle mode, and for `reasoning_effort` with the values it compares against, which means levels or a dial.
   - **Then test by request.** Send each value with `chat_template_kwargs` / `reasoning_effort` and check `reasoning_content` appears or disappears. Also try `thinking_budget` to set the `budget` flag.
   - **Modes:**

     | Mode | Meaning |
     |---|---|
     | `toggle` | On or off |
     | `levels` | The exact level strings, with `"off"` meaning `enable_thinking=false` |
     | `dial` | min, max, step |
     | `always` | Thinks; no switch |
     | `none` | Never thinks |

   - **Verified so far:**

     | Model | Behaviour |
     |---|---|
     | Qwen3.8 | off/low/medium/xhigh |
     | Qwen4 | off/low/high/xhigh |
     | gpt-oss | low/medium/high |
     | Inkling | numeric 0–0.99 |
     | Kolibri | none/low/medium/high (no budget) |
     | Qwen3.6, Qwen3.5 122B, Laguna, Gemma 4, MiniCPM, Qwen3-Omni | toggle only |
     | Flint | always |
     | Kimi | none |
4. **`MEDIA` (every image or edit model needs an entry):** what the Images tab offers for it, published as `metadata.controls`.
   - Read the pack's README and mlx-serve's own image pane (`app-web/src/lib/state/image-state.svelte.ts` at the tag the server runs).
   - Fields: `steps` (`{min,max,default}`, or `null` with `fixedSteps` when the model ignores it), `guidance` (`{min,max,default}` or `null`), `negative`, `edit` (max reference images besides the source, 0 = no edits), `editOnly`, `img2img` (image + strength), `transparent`, `sizes`, `min`/`max`/`align`.
   - Test one generation per mode in the Images tab.
   - Video models: the Video tab is built for LTX 2.x on mlx-serve (quality recipes, pipeline, CFG/STG, refine steps, keyframes, soundtrack). A different video family needs its own profile in `VideoInterface.svelte`; see mlx-serve's `video-state.svelte.ts`.
5. **`_EXTRA`:** per-model oMLX settings.
   - **If oMLX lists the model type as ANE-eligible** (`qwen3_5` / `qwen3_5_moe` in 0.8.5), set `qwen35_ane_prefill_enabled: True`. The owner wants it on for every capable model. Forcing it on an ineligible model makes the load fail with "ANE prefill is unavailable".
   - Set `trust_remote_code: True` only after the code review in step 2.
6. **Groups:** small always-useful audio or embedding models get kind `speech` (the co-resident speech group). Small decision models get the `decide` group. Everything else swaps.

## 4. Apply and test

```sh
laptop/push.sh 70-config                          # validates and restarts llama-swap
ssh llm 'python3 ~/inference/bench_new.py <id>'   # load time, tok/s, prefill, needle-in-16k accuracy
ssh llm 'python3 ~/inference/regress.py <id>'     # tool call
ssh llm 'python3 ~/inference/streamcheck.py <id>' # streamed json_schema, tools, thinking on/off
```

For vision models, send an image; we used an invoice and checked the numbers came back. For STT and TTS, do a round trip. For media models, generate one output. Then open the UI, check the model appears in the right tab with the right controls, and check the Connect page lists it.

## 5. Record

Update the lineup table in `docs/04-models-and-config.md` with the measured speed, add a line to `CHANGELOG.md`, and commit.

## Removing a model

1. Delete its `T`, `CAPS`, `THINK` and `_EXTRA` entries and its `models.tsv` row.
2. Run `70-config.sh`.
3. Delete the weights and its cache folder: `rm -rf ~/.omlx/models/<org>/<name> ~/inference/cache/<name> ~/inference/models/<name>`. **Ask first;** it can't be undone.
