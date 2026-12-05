#!/usr/bin/env bash
# Generate ~/inference/config.yaml (+ oMLX per-model settings) from the table in gen_config.py, validate, reload.
source "$(dirname "$0")/common.sh"
cp "$SERVER_DIR/gen_config.py" "$I/gen_config.py"
python3 "$I/gen_config.py"
llama-swap -config "$I/config.yaml" -validate
pkill -u "$SERVER_USER" -x llama-swap 2>/dev/null && echo "llama-swap restarting with the new config (launchd KeepAlive)" || echo "llama-swap not running yet (80-daemons.sh starts it)"
