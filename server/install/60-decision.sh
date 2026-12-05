#!/usr/bin/env bash
# Decision models: jev-style (0.8B MLX, 2B torch/MPS), W1-JEV (CUDA server patched to MPS), JEV 27B VL (patched llama.cpp).
source "$(dirname "$0")/common.sh"
DM="$HOME/decision-models"

log "jev-venv (jev-style 0.6.3 + MLX). opentelemetry-api is pinned: FastAPI 0.165 telemetry crashes with newer ones"
if [[ ! -x "$I/jev-venv/bin/jev-style" ]]; then
  uv venv -q -p 3.12 "$I/jev-venv"
  VIRTUAL_ENV="$I/jev-venv" uv pip install -q -r "$SERVER_DIR/requirements/jev-venv.txt"
fi

log "jev-style weights into a private HF_HOME (served offline afterwards)"
export HF_HOME="$DM/hf"
"$I/jev-venv/bin/jev-style" download --release 0.8b-v3 --backend mlx
"$I/jev-venv/bin/jev-style" download --release 2b-v4 --backend torch

log "W1-JEV: weights via 40-models.sh; patch its CUDA server to Apple MPS"
W="$DM/W1-JEV"
if [[ -f "$W/structured_server.py" && ! -f "$W/structured_server_mps.py" ]]; then
  sed -e 's/if not torch.cuda.is_available():/if not torch.backends.mps.is_available():/' \
      -e 's/"A CUDA GPU is required"/"Apple GPU (MPS) required"/' \
      -e 's/torch.backends.cuda.matmul.allow_tf32 = False/pass/' \
      -e 's/to_empty(device="cuda")/to_empty(device="mps")/' \
      -e 's/torch.cuda.synchronize()/torch.mps.synchronize()/' \
      "$W/structured_server.py" > "$W/structured_server_mps.py"
  diff "$W/structured_server.py" "$W/structured_server_mps.py" || true
fi

log "llama.cpp $LLAMACPP_JEV_COMMIT + Atlas3D JEV patch (Metal build; cmake/ninja come from a throwaway venv)"
P="$DM/JEV-27B-VL-GGUF/llama.cpp-jev.patch"
if [[ -f "$P" && ! -x "$I/llama.cpp-jev/build/bin/llama-server" ]]; then
  rm -rf "$I/llama.cpp-jev" "$I/build-venv"
  git clone -q https://github.com/ggml-org/llama.cpp "$I/llama.cpp-jev"
  git -C "$I/llama.cpp-jev" checkout -q "$LLAMACPP_JEV_COMMIT"
  git -C "$I/llama.cpp-jev" apply --check "$P" && git -C "$I/llama.cpp-jev" apply "$P"
  uv venv -q "$I/build-venv" && VIRTUAL_ENV="$I/build-venv" uv pip install -q cmake ninja
  PATH="$I/build-venv/bin:$PATH" cmake -S "$I/llama.cpp-jev" -B "$I/llama.cpp-jev/build" -G Ninja -DCMAKE_BUILD_TYPE=Release \
      -DGGML_METAL=ON -DLLAMA_CURL=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF
  PATH="$I/build-venv/bin:$PATH" cmake --build "$I/llama.cpp-jev/build" --target llama-server -j "$(sysctl -n hw.ncpu)"
  rm -rf "$I/build-venv"
fi
ls -la "$I/llama.cpp-jev/build/bin/llama-server" 2>/dev/null || echo "llama-server not built (JEV 27B files missing?)"
