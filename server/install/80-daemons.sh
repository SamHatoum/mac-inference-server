#!/usr/bin/env bash
# System LaunchDaemons: run at boot with nobody logged in, as SERVER_USER. Needs sudo.
source "$(dirname "$0")/common.sh"
need_sudo
for f in com.local.llama-swap com.local.caddy-ui com.local.gpu-wired-limit; do
  render "$SERVER_DIR/launchd/$f.plist" "/tmp/$f.plist"
  plutil -lint "/tmp/$f.plist"
  sudo install -o root -g wheel -m 644 "/tmp/$f.plist" "/Library/LaunchDaemons/$f.plist"
  sudo launchctl bootout "system/$f" 2>/dev/null || true
  sudo launchctl bootstrap system "/Library/LaunchDaemons/$f.plist"
done
sleep 3
sysctl iogpu.wired_limit_mb
lsof -nP -iTCP:8000 -sTCP:LISTEN | tail -n +2
lsof -nP -iTCP:8080 -sTCP:LISTEN | tail -n +2
