#!/usr/bin/env bash
# Shared by the install steps. Run steps ON THE SERVER as SERVER_USER (not root); steps that need root call sudo.
set -euo pipefail
INSTALL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER_DIR="$(cd "$INSTALL_DIR/.." && pwd)"
REPO_DIR="$(cd "$SERVER_DIR/.." && pwd)"
CONFIG="${CONFIG:-$SERVER_DIR/config.env}"
[[ -f "$CONFIG" ]] || { echo "missing $CONFIG (copy server/config.example.env and edit it)"; exit 1; }
# shellcheck disable=SC1090
source "$CONFIG"
export PATH="/opt/homebrew/bin:$PATH"
I="$HOME/inference"
BREW=/opt/homebrew/bin/brew
log() { printf '\n== %s\n' "$*"; }
[[ "$(id -un)" == "$SERVER_USER" ]] || { echo "run as $SERVER_USER, not $(id -un)"; exit 1; }

# render TEMPLATE DEST: replace __PLACEHOLDERS__ from config + environment
render() {
  local key=""; [[ -f "$I/api-key" ]] && key="$(cat "$I/api-key")"
  sed -e "s#__USER__#$SERVER_USER#g" -e "s#__HOME__#$HOME#g" \
      -e "s#__OWNER_LOGIN__#$OWNER_LOGIN#g" -e "s#__TS_HOSTNAME__#$TS_HOSTNAME#g" -e "s#__TAILNET__#$TAILNET#g" \
      -e "s#__WIRED_LIMIT_MB__#$WIRED_LIMIT_MB#g" -e "s#__API_KEY__#$key#g" \
      -e "s#__OMLX_SECRET_KEY__#${OMLX_SECRET_KEY:-}#g" "$1" > "$2"
}

# need_sudo: passwordless sudo is only granted temporarily (see docs/01-base-macos.md "Sudo")
need_sudo() {
  sudo -n true 2>/dev/null && return 0
  echo "This step needs sudo. Either run it from a terminal where you can type the password, or add the"
  echo "temporary rule from docs/01-base-macos.md and REMOVE it afterwards (sudo rm /etc/sudoers.d/zz-claude-temp)."
  sudo -v
}
