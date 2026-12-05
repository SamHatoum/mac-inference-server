# 2. Network: Tailscale only, working logged out

## Why the open-source daemon

The Tailscale app from the website ("Standalone") and the App Store build both run inside the desktop session. **They stop when you log out**, and then SSH and the API stop with them. The open-source `tailscaled` from Homebrew runs as a system LaunchDaemon from boot, with nobody logged in.

## Install: `server/install/90-tailscale.sh`

Do this while you have the LAN SSH route (`ssh llm-lan`). It replaces the Tailscale link you might be connected over.

```sh
brew install tailscale
sudo tailscaled install-system-daemon            # -> /Library/LaunchDaemons/com.tailscale.tailscaled.plist
sudo tailscale up --hostname=<TS_HOSTNAME> --accept-dns=false
# Open the printed login URL while signed in to the RIGHT tailnet/account (check the account picker).
sudo tailscale serve --bg --tcp=8000 tcp://127.0.0.1:8000        # API: llama-swap, key required
sudo tailscale serve --bg --https=443 http://127.0.0.1:8080      # web UI: Caddy, Tailscale login
tailscale serve status
```

**Why `serve` instead of binding to the Tailscale IP:**
- Nothing on the box listens on a non-loopback address.
- The tailnet IP can change when the device is re-registered; ours changed when we moved from the app to the daemon, and nothing broke.
- `tailscale serve` adds the `Tailscale-User-Login` header that Caddy uses as the web login.

## Replacing the Tailscale app (what we did on the reference box)

1. Stop and remove the app:

   ```sh
   TS=/Applications/Tailscale.app/Contents/MacOS/Tailscale; $TS serve reset; $TS down; pkill -x Tailscale
   sudo systemextensionsctl uninstall <TEAMID> io.tailscale.ipn.macsys.network-extension
   ```

   The uninstall needs a password typed **on screen**. On a headless box it can stay installed but inactive (step 5).
2. Move the app out of `/Applications`, and install the daemon as above.
3. **The CLI may keep talking to the old system extension.** If `tailscale status` shows the old node, stop the old VPN and remove its IPC files:

   ```sh
   sudo scutil --nc stop Tailscale
   sudo pkill -f io.tailscale.ipn.macsys.network-extension
   sudo rm -f /Library/Tailscale/ipnport /Library/Tailscale/sameuserproof-*
   sudo tailscale --socket=/var/run/tailscaled.socket up --reset --hostname=<TS_HOSTNAME> --accept-dns=false
   ```

4. In the admin console, delete the old device so the new one keeps the name. Watch which tailnet you are in: our first approval went to the wrong account.
5. **Removing the system extension without on-screen approval** (SIP off only):
   - Stop `sysextd`, back up `/Library/SystemExtensions/db.plist`, remove the Tailscale entry, then restart `sysextd`.
   - **That left the old VPN profile with connect-on-demand on, which silently blocked all outbound internet for user processes.** The tailnet and LAN kept working, so it looked like downloads were broken.
   - Fix: in `/Library/Preferences/com.apple.networkextension.plist`, set `OnDemandEnabled` and `Enabled` to false in the Tailscale entry, then `sudo killall nesessionmanager`. Back up the file first. It holds other apps' network settings, so don't delete it.

## Optional: tags and more tailnets

- **Tag the server** (`tag:llm`), so it belongs to the tailnet rather than a person and its node key doesn't expire after 180 days:

   ```json
   "tagOwners": { "tag:llm": ["autogroup:admin"] },
   "grants": [ { "src": ["autogroup:member"], "dst": ["tag:llm"], "ip": ["tcp:8000", "tcp:443"] } ]
   ```

   Then run `sudo tailscale up --advertise-tags=tag:llm` (or set the tag in the console). We discussed this but have not applied it yet.
- **Sharing with other people:** use the admin console's **Share**, which works per person. Add each person's login to the Caddyfile `@owner` matcher if they should get the web UI.
- **Being a device in several tailnets:**
  - Run an extra `tailscaled --tun=userspace-networking --statedir=… --socket=…` instance per tailnet, each with its own `serve` config pointing at the same ports.
  - Each instance costs about 30–50 MB.
  - Discussed, not deployed.

## Verify (from the laptop)

```sh
H=<TS_HOSTNAME>.<tailnet>.ts.net
curl -s -o /dev/null -w "%{http_code}\n" http://$H:8000/v1/models                     # 401 (no key)
curl -s -o /dev/null -w "%{http_code}\n" -H "Authorization: Bearer $KEY" http://$H:8000/v1/models   # 200
curl -s -o /dev/null -w "%{http_code}\n" https://$H/ui/                                # 200 from your own tailnet login
curl -s -m 4 http://<server-lan-ip>:8000/v1/models || echo "LAN closed (good)"
```
