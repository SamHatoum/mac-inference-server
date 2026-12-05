#!/usr/bin/env bash
# Copy this repo to the server (~/mac-inference-server) so install steps can run there.
#   laptop/push.sh                      copy only
#   laptop/push.sh 70-config            copy, then run server/install/70-config.sh on the server
# HOST defaults to the ssh alias "llm" (see laptop/ssh-config.example).
set -euo pipefail
# Local overrides (git-ignored), e.g. HOST=my-ssh-alias
_LOCAL_ENV="$(cd "$(dirname "$0")" && pwd)/local.env"
[[ -f "$_LOCAL_ENV" ]] && source "$_LOCAL_ENV"
HOST="${HOST:-llm}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
rsync -a --delete --exclude .git --exclude node_modules --exclude 'llama-swap-ui/**/node_modules' \
  --exclude server/config.env "$REPO/" "$HOST":mac-inference-server/
# config.env holds your values; it is git-ignored, so copy it separately if it exists locally
[[ -f "$REPO/server/config.env" ]] && scp -q "$REPO/server/config.env" "$HOST":mac-inference-server/server/config.env
# The server's login shell is zsh, which does not word-split; run scripts with bash explicitly.
for step in "$@"; do ssh -t "$HOST" "bash ~/mac-inference-server/server/install/$step.sh"; done
