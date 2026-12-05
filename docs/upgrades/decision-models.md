# Upgrade the decision models

## jev-style (0.8B / 2B)

1. Read the changelog at github.com/lawrence3699/jev-style.
2. Upgrade in a copy of the venv first:

   ```sh
   cp -R ~/inference/jev-venv ~/inference/jev-venv.new
   VIRTUAL_ENV=~/inference/jev-venv.new uv pip install "jev-style[torch]==<new>" "opentelemetry-api==1.45.0"
   ```

   Keep the opentelemetry pin until a jev-style or FastAPI release fixes the `get_logger` TypeError.
3. Download new releases with `HF_HOME=~/decision-models/hf jev-style.new download --release <rel> --backend <mlx|torch>`.
4. Test `jev-style serve` on a spare port with `/healthz`, plus one `systemone` call with images on the 2B.
5. Swap the folders, update `gen_config.py` (the `--release` flags) and `server/requirements/jev-venv.txt`, then run `70-config.sh`.

## W1-JEV

When the model repo updates, re-download at the new revision, re-run the sed patch in `60-decision.sh`, and **re-read the diff**: the CUDA lines may have moved. Test `/health`, then one chat-format decision using `model: "w1-jev"`.

## JEV 27B VL / llama.cpp-jev

The patch only applies to llama.cpp `bed0a85`. To move to a newer llama.cpp, wait for Atlas3D to publish a new patch (or for upstream to merge the `jev` decision type). Then set `LLAMACPP_JEV_COMMIT`, delete `~/inference/llama.cpp-jev`, and re-run `60-decision.sh`. Test one choice question and one image question (`images: [dataURL]`), and a score question with 6 levels.

The UI's Decide tab (`llama-swap-ui/src/lib/ext/decide.ts`) speaks all three dialects. Check it after any change.
