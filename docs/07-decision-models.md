# 7. Decision models (JEV-style)

Script: `server/install/60-decision.sh`. The W1 and JEV 27B weights come from `40-models.sh`.

These models answer **typed questions** about a state (text or JSON, plus images on some of them) with calibrated probabilities:
- **choice:** pick one option;
- **noul:** yes or no;
- **score:** 0–5.

They don't chat. They render a fixed template, make one forward pass, and read the logits of the answer tokens. That is why they take milliseconds, and why there's no system prompt. You steer them with the question's `instructions`, the per-option `criteria` descriptions, and whatever policy you put in the state.

| ID | Server | Endpoint (through llama-swap) | Images | Latency |
|---|---|---|---|---|
| decide-jev-0.8b | `jev-style serve --release 0.8b-v3 --backend mlx` | `POST /upstream/decide-jev-0.8b/v1/systemone` | no | ~90 ms |
| decide-jev-2b | `jev-style serve --release 2b-v4 --backend torch --device mps` | `…/decide-jev-2b/v1/systemone` | in `assets`, plus header `TypeSafe-Danger-Zone-Images: true` | ~135 ms |
| decide-w1-jev | `python ~/decision-models/W1-JEV/structured_server_mps.py` | `/v1/chat/completions`: system = question-schema JSON, user = state JSON, `model: "w1-jev"` | no | ~270 ms |
| decide-jev-27b-vl | `llama.cpp-jev/build/bin/llama-server --model JEV-27B-VL-Q8_0.gguf --mmproj mmproj-BF16.gguf --ctx-size 4096 --flash-attn on --jinja` | `…/decide-jev-27b-vl/v1/systemone` | `images: [dataURL]` (`assets` is silently ignored); score questions need exactly 6 levels | ~1.4 s |

**Setup notes:**
- **jev-venv** (`server/requirements/jev-venv.txt`): jev-style 0.6.3 with the torch extra, mlx and `mlx-lm==0.31.3`. It also needs **`opentelemetry-api==1.45.0`**; with a newer version, FastAPI 0.165's telemetry raises a `get_logger` TypeError at startup.
- **Weights** are downloaded once with `HF_HOME=~/decision-models/hf jev-style download …`. At run time, llama-swap sets `HF_HOME` and `HF_HUB_OFFLINE=1`; `gen_config.py` writes the `env` block.
- **W1-JEV** ships a CUDA-only server. `60-decision.sh` makes `structured_server_mps.py` with five `sed` substitutions (cuda → mps). Its health check is at `/health`; jev-style's is at `/healthz`.
- **JEV 27B** needs a patched llama.cpp: the `jev` decision type isn't upstream. The build is clone `bed0a85`, `git apply llama.cpp-jev.patch` (shipped in the model repo), then cmake with `-DGGML_METAL=ON`. cmake and ninja come from a throwaway uv venv, so they aren't installed on the box. Q8_0 agrees 99% with bf16; avoid Q4_K_M.
- **Groups:** the three small models are in the `decide` group: one at a time, next to the chat model, cleared when a big model loads. JEV 27B is in the main swap group.

## Example

```sh
curl -s -H "Authorization: Bearer $KEY" -H 'content-type: application/json' \
  http://<host>:8000/upstream/decide-jev-0.8b/v1/systemone -d '{
  "state": "Shoes arrived late and in the wrong size. Also two charges on my card.",
  "questions": {"team": {"type": "choice", "instructions": "Which team?", "criteria": {"billing": null, "shipping": null, "returns": null}}}}'
```

## Making your own decider (not built yet)

1. Without training: write good criteria, label 50–200 real examples, and run `jev-style eval` on them. It reports thresholds that keep errors under a target rate.
2. With training: label a few thousand (state, question) rows using a big local model's probabilities, then LoRA-fine-tune Qwen3.5 0.8B or 2B with mlx-lm. This is the same recipe the JevStyle models used.
