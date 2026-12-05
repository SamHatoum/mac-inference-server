# Upgrade mlx-serve / mflux

## mlx-serve
```sh
brew upgrade ddalcu/mlx-serve/mlx-serve && brew link mlx-serve; mlx-serve --version
```

Then test, on the server through llama-swap:
- one image from each image model (`image-qwen-turbo`, `image-minimax-h3`);
- one edit (`edit-mage-flow`);
- one short video (`/upstream/video-ltx2.5/…`, 25 frames at 512×320);
- a Kolibri chat with a tool call (`regress.py chat-kolibri1-78b`).

The UI's Video tab depends on the response format (base64 rgb8 frames plus PCM s16le audio). If a release changes it, update `llama-swap-ui/src/lib/ext/videoEncode.ts`. Check whether new `--ane-*` flags now engage on M2 with a fixed-seed A/B: byte-identical output means they don't.

**Roll back:** reinstall the previous bottle.

## mflux (Z-Image)
```sh
VIRTUAL_ENV=~/inference/mflux-venv uv pip install "mflux==<new>"
```

The wrapper relies on two internals: `build_parser().parse_args()` (which reads `sys.argv`) and the Z-Image class names. Test with `python3 ~/inference/zimage_server.py 10099` and one generation before restarting llama-swap. If the saved weight format changed, re-run `mflux-save`. Update the pin in `server/requirements/mflux-venv.txt`.
