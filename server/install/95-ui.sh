#!/usr/bin/env bash
# The web UI is built on the LAPTOP (the server has no Node): run llama-swap-ui/update.sh there.
source "$(dirname "$0")/common.sh"
ls "$I/ui-ext/index.html" >/dev/null 2>&1 && echo "extended UI present in $I/ui-ext" || echo "run llama-swap-ui/update.sh on the laptop to build and deploy the UI"
