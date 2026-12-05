#!/usr/bin/env bash
# Full install, in order. Run ON THE SERVER from a clone of this repo, as SERVER_USER.
# Each step is safe to re-run. Steps 05, 10, 80 and 90 need sudo; 05 needs SIP off and a reboot after.
# From the laptop, laptop/new-machine.sh runs all of this with the manual gates checked for you.
# Read docs/ first; 90 changes how you reach the box.
set -euo pipefail
cd "$(dirname "$0")/install"
for s in 00-preflight 05-debloat 10-system 20-packages 30-layout 40-models 50-media 60-decision 70-config 80-daemons 90-tailscale 95-ui 99-verify; do
  read -r -p "Run $s? [y/N] " a; [[ "$a" == y* ]] && bash "$s.sh"
done
