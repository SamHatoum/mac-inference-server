#!/usr/bin/env bash
# Z-Image Turbo through mflux (mlx-serve cannot run it). The other image/video models run on mlx-serve (40-models.sh).
source "$(dirname "$0")/common.sh"
if [[ ! -x "$I/mflux-venv/bin/python" ]]; then
  uv venv "$I/mflux-venv" --python 3.12
  VIRTUAL_ENV="$I/mflux-venv" uv pip install --python "$I/mflux-venv/bin/python" "mflux==0.24.0"
fi
if [[ ! -d "$HOME/media-models-mflux/z-image-turbo-8bit" ]]; then
  # downloads Tongyi-MAI/Z-Image-Turbo into ~/.cache/huggingface, quantizes to 8-bit, saves (~10 GB)
  "$I/mflux-venv/bin/mflux-save" --model z-image-turbo --quantize 8 --path "$HOME/media-models-mflux/z-image-turbo-8bit"
  rm -rf "$HOME/.cache/huggingface/hub/models--Tongyi-MAI--Z-Image-Turbo"   # the full-precision source is no longer needed
fi
