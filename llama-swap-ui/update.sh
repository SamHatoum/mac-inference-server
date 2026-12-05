#!/usr/bin/env bash
# Rebuild the extended llama-swap playground UI for the llama-swap version the
# server runs, then deploy it. Run from this laptop (needs node + git):
#   ./update.sh            build + test + deploy
#   ./update.sh --no-deploy
# After `brew upgrade llama-swap` on the server, run this so the UI matches.
set -euo pipefail
# Local overrides (git-ignored), e.g. HOST=my-ssh-alias
_LOCAL_ENV="$(cd "$(dirname "$0")" && pwd)/../laptop/local.env"
[[ -f "$_LOCAL_ENV" ]] && source "$_LOCAL_ENV"
HERE="$(cd "$(dirname "$0")" && pwd)"
HOST="${HOST:-llm}"
MP4_MUXER="mp4-muxer@5.2.2"

VER="$(ssh "$HOST" /opt/homebrew/bin/llama-swap --version | awk '{print $2}')"
echo "server runs llama-swap $VER"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
git clone -q --depth 1 --branch "$VER" https://github.com/mostlygeek/llama-swap "$WORK/src"
cd "$WORK/src"

# Our own files never conflict; the patch touches three upstream files.
cp -R "$HERE/src/." ui/src/
if ! git apply --3way "$HERE/upstream.patch"; then
  echo "The patch no longer applies cleanly to $VER. Resolve the conflicts in $WORK/src, then"
  echo "regenerate it with: git -C $WORK/src diff -- ui/src > $HERE/upstream.patch"
  trap - EXIT
  exit 1
fi

cd ui
npm ci --no-fund --no-audit
npm install --no-fund --no-audit --save-exact "$MP4_MUXER"
npx svelte-check --tsconfig ./tsconfig.json --threshold error
npx vitest run
npm run build

if [[ "${1:-}" == "--no-deploy" ]]; then
  echo "built (not deployed): $WORK/src/internal/server/ui_dist"
  trap - EXIT
  exit 0
fi
rsync -a --delete ../internal/server/ui_dist/ "$HOST":inference/ui-ext/
# keep a copy of this kit on the server too
rsync -a --delete --exclude node_modules "$HERE/" "$HOST":inference/llama-swap-ui-ext/
echo "deployed llama-swap $VER UI + extensions; hard-refresh the browser"
