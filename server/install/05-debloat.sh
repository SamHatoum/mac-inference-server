#!/usr/bin/env bash
# Debloat: disable the same ~300 Apple background services as the reference server.
# Reproduces mac-os-debloat's "disable all" plus the owner's and Claude's extras, from the snapshot in
# server/system/debloat/ (no third-party code runs). Needs sudo and SIP OFF (with SIP on, macOS re-enables
# most of these at every boot). Read docs/01-base-macos.md "Debloat" first.
#
#   bash 05-debloat.sh            apply (then reboot)
#   bash 05-debloat.sh --dry-run  list what would change
#   bash 05-debloat.sh --undo     re-enable everything in the snapshot (then reboot)
source "$(dirname "$0")/common.sh"
MODE="${1:-apply}"
LIST_DIR="$SERVER_DIR/system/debloat"
UID_=$(id -u)

if csrutil status | grep -q "enabled"; then
  cat <<'EOF'
SIP is ON. With SIP on, macOS drops these overrides at every boot, so this step would not stick.
Turn SIP off first (needs someone at the machine):
  1. Shut the Mac down. Press and hold the power button until "Loading startup options" appears.
  2. Options -> Continue -> pick the admin user and enter its password.
  3. Menu bar: Utilities -> Terminal. Run:  csrutil disable   (answer y, enter the password)
  4. Restart (Apple menu -> Restart), log in once, then run this step again.
Check with: csrutil status   (expect "disabled")
EOF
  [[ "$MODE" == "--dry-run" ]] || exit 1
fi
[[ "$MODE" == "--dry-run" ]] || need_sudo

labels() { grep -v '^#' "$1" | sed '/^[[:space:]]*$/d'; }

# Guard: these two must never be disabled (see docs/01-base-macos.md).
for bad in com.apple.bluetoothd com.apple.audio.coreaudiod; do
  if grep -qx "$bad" "$LIST_DIR/system.txt" "$LIST_DIR/user.txt"; then echo "REFUSING: $bad is in the snapshot"; exit 1; fi
done

LOG="$I/disabled-services.txt"; mkdir -p "$I"
[[ "$MODE" == "apply" ]] && echo "# $(date) 05-debloat (re-enable: bash 05-debloat.sh --undo, or sudo launchctl enable <entry>; reboot)" >> "$LOG"

n=0
run() { # domain label
  local target="$1/$2"
  case "$MODE" in
    --dry-run) echo "disable $target" ;;
    --undo)    sudo launchctl enable "$target" 2>/dev/null || true ;;
    apply)     sudo launchctl disable "$target" 2>/dev/null || true
               sudo launchctl bootout "$target" 2>/dev/null || true
               echo "$target" >> "$LOG" ;;
  esac
  n=$((n + 1))
}
log "system domain"; while read -r l; do run system "$l"; done < <(labels "$LIST_DIR/system.txt")
log "user domain (gui/$UID_)"; while read -r l; do run "gui/$UID_" "$l"; done < <(labels "$LIST_DIR/user.txt")

# The owner's own extras that are not launchd labels.
if [[ "$MODE" == "apply" ]]; then
  log "Spotlight index off on every volume"; sudo mdutil -a -i off >/dev/null || true
  log "Bluetooth radio off (bluetoothd itself stays enabled)"
  sudo launchctl enable system/com.apple.bluetoothd
  sudo defaults write /Library/Preferences/com.apple.Bluetooth ControllerPowerState -int 0
fi

case "$MODE" in
  --dry-run) echo "$n services would be disabled." ;;
  --undo)    echo "$n services re-enabled. Reboot to bring them back." ;;
  apply)     echo "$n services disabled (logged in $LOG). Reboot, then run 99-verify.sh and watch memory for 2 minutes:"
             echo "  top -o mem -n 10 -l 5 -s 20     # coreaudiod must stay under ~100 MB and flat" ;;
esac
