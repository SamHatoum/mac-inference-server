# Upgrade Caddy / Tailscale

**Caddy.** Run `brew upgrade caddy`, `caddy validate --config ~/inference/Caddyfile --adapter caddyfile`, then `kill -9 $(pgrep -x caddy)` (launchd restarts it; a graceful stop hangs on SSE). Verify:
- `https://<host>/ui/` loads for the owner;
- the API works through the UI;
- `curl http://127.0.0.1:8080/v1/models` on the server returns 403 without the login header.

**Tailscale.** Run `brew upgrade tailscale`, then `sudo launchctl kickstart -k system/com.tailscale.tailscaled` (needs the temporary sudo rule). Do it **over `ssh llm-lan`**, because the Tailscale link drops during the restart. Afterwards:
- `tailscale status` shows Running;
- `tailscale serve status` still shows tcp:8000 and https:443. If they're gone, re-run the two `serve` commands from `docs/02`.
- Verify from the laptop with the curls in docs/02.

The node key expires after 180 days unless the device is tagged; see docs/02 on tags. Re-authenticating needs `sudo tailscale up` over the LAN route, plus the owner approving the URL.
