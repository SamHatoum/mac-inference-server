#!/usr/bin/env bash
# Show differences between this repo and what is actually deployed on the server.
# Run before and after any change; a new agent session should run it first.
set -euo pipefail
# Local overrides (git-ignored), e.g. HOST=my-ssh-alias
_LOCAL_ENV="$(cd "$(dirname "$0")" && pwd)/local.env"
[[ -f "$_LOCAL_ENV" ]] && source "$_LOCAL_ENV"
HOST="${HOST:-llm}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
for f in gen_config.py zimage_server.py regress.py bench_new.py streamcheck.py; do
  scp -q "$HOST":inference/$f "$T/$f" 2>/dev/null || { echo "missing on server: $f"; continue; }
  src="$REPO/server/$f"; [[ -f "$src" ]] || src="$REPO/server/scripts/$f"
  diff -q "$src" "$T/$f" >/dev/null && echo "same     $f" || { echo "DIFFERS  $f"; diff -u "$T/$f" "$src" | head -40; }
done
# Caddyfile: compare with the key masked
ssh "$HOST" 'sed -E "s/Bearer sk-[0-9a-f]+/Bearer __API_KEY__/" ~/inference/Caddyfile' > "$T/Caddyfile.live"
echo "Caddyfile (live, key masked) vs template:"; diff <(sed -E 's/^(\s*@owner header Tailscale-User-Login ).*/\1OWNER/; s/(Forbidden: only ).*( via)/\1OWNER\2/; s#/Users/[^/]+/#__HOME__/#g; s#https://[^ ]+/ui/#URL#' "$T/Caddyfile.live") \
  <(sed -E 's/^(\s*@owner header Tailscale-User-Login ).*/\1OWNER/; s/(Forbidden: only ).*( via)/\1OWNER\2/; s#https://[^ ]+/ui/#URL#' "$REPO/server/caddy/Caddyfile.template") && echo "  same"
echo "versions on server:"; ssh "$HOST" '/opt/homebrew/bin/llama-swap --version; defaults read /Applications/oMLX.app/Contents/Info.plist CFBundleShortVersionString; /opt/homebrew/bin/caddy version | cut -c1-8; /opt/homebrew/bin/tailscale version | head -1; /opt/homebrew/bin/mlx-serve --version 2>&1 | head -1'
