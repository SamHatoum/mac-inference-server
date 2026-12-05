#!/usr/bin/env bash
# Read-only checks of the machine before installing.
source "$(dirname "$0")/common.sh"
log "machine"
sw_vers -productVersion; sysctl -n machdep.cpu.brand_string; echo "RAM: $(( $(sysctl -n hw.memsize) / 1073741824 )) GB"
df -h / | tail -1
log "FileVault (must be Off for unattended boot)"; fdesetup status
log "SIP (must be OFF for 05-debloat to stick; see docs/01-base-macos.md)"; csrutil status
log "sleep"; pmset -g | grep -E "^ sleep|SleepDisabled" || true
log "Homebrew"; command -v brew || ls /opt/homebrew/bin/brew || echo "MISSING: install Homebrew first (https://brew.sh)"
log "Command Line Tools (needed for git and the llama.cpp build)"; xcode-select -p || echo "MISSING: xcode-select --install"
log "console user (should be root/loginwindow once you are done)"; stat -f %Su /dev/console
