#!/usr/bin/env bash
# Open-source tailscaled as a system daemon (works logged out; the Tailscale.app / standalone build does NOT),
# then publish llama-swap (:8000, API key required) and Caddy (https:443, Tailscale login) to the tailnet only.
# Do this while you have another way in (wired LAN SSH): it replaces the link you may be connected over.
source "$(dirname "$0")/common.sh"
need_sudo
T=/opt/homebrew/bin/tailscale
if [[ -d /Applications/Tailscale.app ]]; then
  echo "Tailscale.app is installed. Remove it first (docs/02-network-tailscale.md, 'Replacing the app')."; exit 1
fi
sudo /opt/homebrew/bin/tailscaled install-system-daemon
sleep 3
sudo $T up --hostname="$TS_HOSTNAME" --accept-dns=false   # prints a login URL: approve it in the right tailnet
sudo $T serve --bg --tcp=8000 tcp://127.0.0.1:8000
sudo $T serve --bg --https=443 http://127.0.0.1:8080
$T serve status
