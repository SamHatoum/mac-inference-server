#!/usr/bin/env bash
# ~/inference layout, API key, oMLX settings, Caddyfile, scripts.
source "$(dirname "$0")/common.sh"
mkdir -p "$I"/{logs,cache,models,mlxserve,mlxserve-llm,omlx-home,ui-ext,caddy-home,downloads} "$HOME"/{media-models,media-models-mflux,decision-models}
chmod 700 "$I"

log "API key (generated once; apps use it on :8000, Caddy injects it for the web UI)"
if [[ ! -s "$I/api-key" ]]; then (umask 077; echo "sk-$(openssl rand -hex 24)" > "$I/api-key"); echo "created $I/api-key"; else echo "kept existing key"; fi

log "oMLX settings (separate base path so the desktop app's settings are untouched; worker auth off, loopback only)"
if [[ ! -f "$I/omlx-home/settings.json" ]]; then
  OMLX_SECRET_KEY=$(openssl rand -hex 32) render "$SERVER_DIR/omlx/settings.json.template" "$I/omlx-home/settings.json"
  chmod 600 "$I/omlx-home/settings.json"
fi

log "Caddyfile"
render "$SERVER_DIR/caddy/Caddyfile.template" "$I/Caddyfile"; chmod 600 "$I/Caddyfile"
caddy validate --config "$I/Caddyfile" --adapter caddyfile 2>&1 | tail -1

log "scripts"
cp "$SERVER_DIR/gen_config.py" "$SERVER_DIR/zimage_server.py" "$I/"
cp "$SERVER_DIR"/scripts/*.py "$I/"
