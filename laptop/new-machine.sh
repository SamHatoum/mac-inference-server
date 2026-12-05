#!/usr/bin/env bash
# Take a freshly set-up Mac to the reference server state, from this laptop.
# Runs every automatable step and stops with instructions wherever a person must act at the machine
# (Recovery for SIP, FileVault, Remote Login, Tailscale login approval, sudo password).
#
#   laptop/new-machine.sh                 all steps, asking before each one
#   laptop/new-machine.sh --yes           don't ask (still stops for the manual gates)
#   laptop/new-machine.sh 40-models       run just these steps
#
# Before the first run: docs/01-base-macos.md "Prep at the machine", then
#   cp server/config.example.env server/config.env  (edit it)  and set HOST in laptop/local.env.
set -euo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
_LOCAL_ENV="$REPO/laptop/local.env"; [[ -f "$_LOCAL_ENV" ]] && source "$_LOCAL_ENV"
HOST="${HOST:-llm}"
YES=0; STEPS=()
for a in "$@"; do [[ "$a" == "--yes" ]] && YES=1 || STEPS+=("$a"); done
ALL=(00-preflight 05-debloat 10-system 20-packages 30-layout 40-models 50-media 60-decision 70-config 80-daemons 95-ui 90-tailscale 99-verify)
[[ ${#STEPS[@]} -eq 0 ]] && STEPS=("${ALL[@]}")

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
stop() { printf '\n\033[33mSTOP: %s\033[0m\n' "$*"; exit 2; }
ask() { [[ $YES == 1 ]] && return 0; read -r -p "$1 [y/N] " a; [[ "$a" == y* ]]; }
remote() { ssh -o BatchMode=yes "$HOST" "$@"; }

say "SSH to $HOST"
remote true 2>/dev/null || stop "Key-based SSH to '$HOST' fails. Set up laptop/ssh-config.example and run: ssh-copy-id $HOST"
[[ -f "$REPO/server/config.env" ]] || stop "Missing server/config.env. Copy server/config.example.env and edit it."

say "Manual gates (things only a person at the machine can do)"
G=$(remote 'fdesetup status; csrutil status; xcode-select -p >/dev/null 2>&1 && echo CLT-ok || echo CLT-missing; test -x /opt/homebrew/bin/brew && echo brew-ok || echo brew-missing')
echo "$G"
grep -q "FileVault is Off" <<<"$G" || stop "Turn FileVault OFF (System Settings > Privacy & Security), wait for decryption, re-run."
grep -q "CLT-ok" <<<"$G" || stop "Install Command Line Tools at the machine: xcode-select --install"
grep -q "brew-ok" <<<"$G" || stop "Install Homebrew at the machine (https://brew.sh), then re-run."
if grep -q "status: enabled" <<<"$G"; then
  stop "SIP is ON. Debloat needs it off. At the machine: hold power -> Options -> Utilities > Terminal ->
      csrutil disable -> restart. Details: docs/01-base-macos.md 'Turn SIP off'. Then re-run."
fi

say "Copy the repo to the server"
HOST="$HOST" "$REPO/laptop/push.sh"

say "Temporary passwordless sudo (removed when this script exits)"
if ! remote 'sudo -n true' 2>/dev/null; then
  ssh -t "$HOST" 'echo "$(id -un) ALL=(ALL) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/zz-claude-temp >/dev/null && sudo chmod 440 /etc/sudoers.d/zz-claude-temp'
  ADDED_SUDO=1
fi
cleanup() {
  if [[ "${ADDED_SUDO:-0}" == 1 ]]; then
    ssh "$HOST" 'sudo rm -f /etc/sudoers.d/zz-claude-temp; sudo -n true 2>/dev/null && echo "sudo rule STILL ON" || echo "temporary sudo rule removed"'
  fi
}
trap cleanup EXIT

for s in "${STEPS[@]}"; do
  case "$s" in
    90-tailscale) say "90-tailscale replaces how you reach the box. Make sure the LAN route ($HOST-lan) works first."
                  echo "It prints a login URL: open it and approve the machine in YOUR tailnet." ;;
    40-models)    say "40-models downloads ~700 GB. Pass model ids to fetch a subset: laptop/new-machine.sh 40-models <id>..." ;;
  esac
  ask "Run $s?" || { echo "skipped $s"; continue; }
  say "$s"
  if [[ "$s" == 95-ui ]]; then HOST="$HOST" "$REPO/llama-swap-ui/update.sh"; continue; fi   # built here: the server has no Node
  ssh -t "$HOST" "bash ~/mac-inference-server/server/install/$s.sh"
  if [[ "$s" == 05-debloat ]]; then
    say "Reboot to apply the debloat"
    if ask "Reboot $HOST now?"; then
      ssh "$HOST" 'sudo shutdown -r now' || true
      echo "waiting for $HOST to come back…"; sleep 60
      until remote true 2>/dev/null; do sleep 10; done
      say "back up; checking coreaudiod and bluetoothd"
      remote 'pgrep -x bluetoothd >/dev/null && echo "bluetoothd running (good)"; ps -o rss= -p $(pgrep -x coreaudiod) | awk "{print \"coreaudiod \" int(\$1/1024) \" MB (must stay under ~100 and flat)\"}"'
    fi
  fi
done

say "Done. Next: docs/09-logged-out-and-verify.md (log out of the GUI, reboot, verify), then laptop/drift.sh"
