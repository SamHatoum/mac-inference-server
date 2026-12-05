# 6. Image, edit and video models

Script: `server/install/50-media.sh`. The mlx-serve model weights come from `40-models.sh`.

## mlx-serve (Qwen-Image, MiniMax H3, Mage Flow Edit, LTX 2.5, Kolibri)

- Homebrew tap `ddalcu/mlx-serve`. On the first install the binary wasn't linked, so run `brew link mlx-serve`.
- Each model is its own llama-swap entry. Its command is `mlx-serve serve --model-dir ~/inference/mlxserve/<name> --host 127.0.0.1 --port ${PORT}`, where the folder holds only that model's symlink. Kolibri uses `~/inference/mlxserve-llm`.

| Endpoint | Use |
|---|---|
| `/v1/images/generations` | `model`, `prompt`, `size`, `seed`, `n` |
| `/v1/images/edits` | Mage Flow |
| `/upstream/video-ltx2.5/v1/video/generations` | Video; llama-swap doesn't route `/v1/video/*`. The body must say `"model": "LTX-2.5-MLX-Serve-4bit"` |

For video, the body takes `prompt`, `width`, `height`, `num_frames` (25/49/73/97/121), `steps`, `seed`, and optionally `first_frame_image` (raw base64) for image-to-video. The response holds the raw frames (rgb8, base64) plus PCM s16le audio. The web UI's Video tab encodes them to MP4 in the browser with WebCodecs and mp4-muxer, so the server needs no ffmpeg.

**Speeds on M2 Max:**

| Model | Time |
|---|---|
| Qwen-Image | ~20 s at 512², ~80 s at 1024² |
| MiniMax H3 | ~130 s at 1024² |
| Mage edit | ~15 s |
| LTX 2.5 | ~167 s for 4 s at 704×480; ~44 s for 1 s at 512² |

**Licences:**
- MiniMax H3: custom licence.
- LTX: free only for companies under $10M revenue.
- MiniMax's video model was skipped because its licence excludes the US.

The `--ane-image`, `--ane-video` and `--w8a8` flags give no benefit on M2 (tested).

## Z-Image Turbo (mflux)

mlx-serve can't run Z-Image, so `~/inference/zimage_server.py` (`server/zimage_server.py`) wraps mflux in a small OpenAI-style `/v1/images/generations` server that llama-swap starts like any other worker.

1. Set up the venv: `uv venv ~/inference/mflux-venv --python 3.12`, then `uv pip install mflux==0.24.0`.
2. Make the weights: `mflux-save --model z-image-turbo --quantize 8 --path ~/media-models-mflux/z-image-turbo-8bit`. This pulls `Tongyi-MAI/Z-Image-Turbo`. Delete that source from `~/.cache/huggingface` afterwards.
3. The wrapper is **single-threaded** (MLX streams are thread-local; threaded serving failed with "no Stream"). It sets `sys.argv` before calling mflux's `parse_args()`, which takes no arguments.

## Verify

```sh
curl -s -m 900 -H "Authorization: Bearer $KEY" -H 'content-type: application/json' http://<host>:8000/v1/images/generations \
  -d '{"model":"image-qwen-turbo","prompt":"a lighthouse at sunset","size":"512x512"}' | head -c 100
```
