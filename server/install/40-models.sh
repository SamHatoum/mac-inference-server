#!/usr/bin/env bash
# All model weights (~700 GB for the full lineup). Pass llama-swap ids to fetch a subset.
source "$(dirname "$0")/common.sh"
df -h / | tail -1
python3 "$INSTALL_DIR/fetch_models.py" "$SERVER_DIR/models.tsv" "$@"
