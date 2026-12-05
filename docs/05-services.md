# 5. Services: layout, key, LaunchDaemons, web gate

Scripts: `server/install/30-layout.sh`, then `80-daemons.sh` (needs sudo).

## Layout and key

- `~/inference/` has mode 700 and holds the logs, caches, symlink folders, settings and generated config.
- **API key:**
  - `30-layout.sh` creates it once as `sk-` plus 48 hex characters in `~/inference/api-key` (mode 600). It never regenerates an existing key.
  - Apps send it as `Authorization: Bearer …` on `:8000`.
  - llama-swap also accepts it as the basic-auth password, which is how the browser login worked before Caddy.
  - **To rotate it,** write a new key to the file, then re-run `30-layout.sh` (Caddyfile) and `70-config.sh` (config.yaml). Kill Caddy (see the gotcha) and tell the clients.

## LaunchDaemons (`server/launchd/`)

These are system daemons, so they run from boot with **no GUI login**. Per-user LaunchAgents would die at logout.

| Label | Runs | As |
|---|---|---|
| `com.local.llama-swap` | `llama-swap -config ~/inference/config.yaml -listen 127.0.0.1:8000`; KeepAlive; 65536 open files; log in `~/inference/logs/llama-swap.log` | user |
| `com.local.caddy-ui` | `caddy run --config ~/inference/Caddyfile`; KeepAlive | user |
| `com.local.gpu-wired-limit` | `sysctl iogpu.wired_limit_mb=93388`, once at boot | root |
| `com.tailscale.tailscaled` | Installed by `tailscaled install-system-daemon` | root |

Operations:
- **Restart llama-swap** (no sudo): `pkill -u <user> -x llama-swap`.
- **Restart Caddy:** `kill -9 $(pgrep -x caddy)`. A graceful stop hangs on open SSE streams.
- **Reinstall a plist** (sudo): `launchctl bootout system/<label>`, then `launchctl bootstrap system /Library/LaunchDaemons/<label>.plist`.

## Web gate (Caddy)

The template is `server/caddy/Caddyfile.template`, listening on `127.0.0.1:8080` and published by `tailscale serve --https=443`:
- It allows only requests whose `Tailscale-User-Login` equals `OWNER_LOGIN`. Tailscale serve sets that header, and it can't be forged from outside because Caddy is loopback-only. Everyone else gets 403.
- `/ui/*` serves the extended UI from `~/inference/ui-ext`, with precompressed br/gzip and an SPA fallback.
- Everything else goes to llama-swap with the key added (`header_up Authorization`), with `flush_interval -1` for streaming and a 30-minute read timeout.

The owner chose this "option D": the Tailscale login is the web login, and apps keep using API keys. The alternatives were the browser's basic-auth prompt, an open tailnet, or a separate login page.

## Verify

```sh
ssh llm 'pgrep -lx llama-swap; pgrep -lx caddy; lsof -nP -iTCP -sTCP:LISTEN | grep -E ":8000|:8080"'
```

Both ports should be bound to `127.0.0.1` only.
