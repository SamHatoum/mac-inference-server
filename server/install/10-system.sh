#!/usr/bin/env bash
# macOS tuning for a headless, logged-out, lid-closed inference box. Needs sudo.
# Everything here is what the reference server runs; read docs/01-base-macos.md before running it.
source "$(dirname "$0")/common.sh"
need_sudo

log "never sleep on power (lid closed, headless)"
sudo pmset -a sleep 0 disksleep 0 displaysleep 5   # display sleep 5 min, as the owner set it
sudo pmset -a womp 1            # wake for network access
sudo pmset -a autorestart 1 2>/dev/null || true   # start after power failure, where supported
# The reference box also has a third-party 'disablesleep-by-power-source' helper the owner installed before this
# project (com.local.disablesleep-by-power-source). It is not needed: 'pmset -a disablesleep 1' does the same job.
sudo pmset -a disablesleep 1

log "Spotlight indexing off"
sudo mdutil -a -i off >/dev/null || true

log "Wi-Fi radio off (server is on wired Ethernet)"
sudo networksetup -setairportpower en0 off || true

log "Bluetooth: radio OFF but bluetoothd stays ENABLED"
# Disabling bluetoothd makes coreaudiod's Bluetooth HAL plugin reconnect-loop and leak ~5 GB/hour. Never disable it.
sudo launchctl enable system/com.apple.bluetoothd
sudo defaults write /Library/Preferences/com.apple.Bluetooth ControllerPowerState -int 0

log "location services off"
sudo defaults write /var/db/locationd/Library/Preferences/ByHost/com.apple.locationd LocationServicesEnabled -int 0 || true

log "disable unneeded services (logged to ~/inference/disabled-services.txt; undo: sudo launchctl enable <entry>, reboot)"
mkdir -p "$I"; LOG="$I/disabled-services.txt"; echo "# $(date)" >> "$LOG"
UID_=$(id -u)
while read -r entry; do
  [[ -z "$entry" || "$entry" == \#* ]] && continue
  domain="${entry%%/*}"; label="${entry#*/}"; [[ "$domain" == gui ]] && domain="gui/$UID_" && label="${entry#gui/}"
  sudo launchctl disable "$domain/$label" 2>/dev/null || true
  sudo launchctl bootout "$domain/$label" 2>/dev/null || true
  echo "$domain/$label" >> "$LOG"
done < "$SERVER_DIR/system/disabled-services.txt"

log "GPU wired-memory limit (applied now and at every boot by com.local.gpu-wired-limit)"
sudo sysctl iogpu.wired_limit_mb="$WIRED_LIMIT_MB"
render "$SERVER_DIR/launchd/com.local.gpu-wired-limit.plist" /tmp/gpu.plist
sudo install -o root -g wheel -m 644 /tmp/gpu.plist /Library/LaunchDaemons/com.local.gpu-wired-limit.plist
sudo launchctl bootout system/com.local.gpu-wired-limit 2>/dev/null || true
sudo launchctl bootstrap system /Library/LaunchDaemons/com.local.gpu-wired-limit.plist
echo "Watch for 2 minutes that nothing leaks or spins: top -o mem -n 10 -l 5 -s 20"
