# Mac inference server

This repo sets up a headless Apple Silicon Mac (reference machine: 16" MacBook Pro, M2 Max, 96 GB, 2 TB) as a private inference server for the rest of your devices:

- It runs **30 local models** behind one OpenAI-compatible API: chat, code, vision, speech-to-text, text-to-speech, realtime voice, embeddings, image generation and editing, video, and decision models.
- Requests for a different model wait while the current one finishes, then the models swap. Prompt caches are kept on the SSD across swaps.
- The Mac runs **logged out, with the lid closed**, and starts everything at boot.
- It is reachable **only over Tailscale**: apps use an API key, and the browser UI uses your Tailscale login.
- The **web UI** is llama-swap's own, extended with a Controls side panel, plus Video, Decide and Connect pages.

Everything here was rebuilt from the real server. `CHANGELOG.md` records how it got here, and `AGENTS.md` is the briefing for an AI agent session that maintains it.

## Architecture

```
 laptop / phone (Tailscale)
   │
   ├─ http://<host>.<tailnet>.ts.net:8000  ── apps, API key required ──┐
   │                                                                    │  tailscale serve (tailnet only)
   └─ https://<host>.<tailnet>.ts.net/ui/  ── browser, Tailscale login ─┤
                                                                        ▼
            tailscaled (open-source, system daemon, works logged out)
                 │ tcp:8000                         │ https:443
                 ▼                                  ▼
         llama-swap 127.0.0.1:8000  ◀── Caddy 127.0.0.1:8080
          (API key check, queue,        (allows only the owner's Tailscale login,
           one big model at a time)      serves the extended UI at /ui/, injects the key)
                 │ starts one worker per model on 127.0.0.1:${PORT}
   ┌─────────────┼──────────────┬───────────────┬──────────────────┬─────────────────┐
   ▼             ▼              ▼               ▼                  ▼                 ▼
 oMLX         mlx-serve       mflux wrapper   jev-style          W1-JEV server     llama.cpp-jev
 (chat, code, (images, edit,  (Z-Image Turbo) (JevStyle 0.8B/2B  (diffusion        (JEV 27B VL
  vision, STT, video, Kolibri)                 decision models)  decision model)    decision model)
  TTS, voice,
  embeddings)
```

The services are all system LaunchDaemons that start at boot with nobody logged in:

| Service | Runs as | Notes |
|---|---|---|
| `com.local.llama-swap` | the server user | |
| `com.local.caddy-ui` | the server user | |
| `com.tailscale.tailscaled` | root | |
| `com.local.gpu-wired-limit` | root | Runs once at boot and sets `iogpu.wired_limit_mb=93388` |

## What's in the repo

| Path | What |
|---|---|
| `docs/01-…09-*.md` | Build the machine from a fresh macOS install, in order, with verification at each step |
| `docs/upgrades/` | One guide per component, plus "add a model end to end" |
| `docs/troubleshooting.md` | Every problem we hit and its fix |
| `server/install.sh`, `server/install/*.sh` | The same steps as runnable, re-runnable scripts (run on the server) |
| `server/gen_config.py` | **Source of truth for the model lineup**: the table that generates llama-swap's `config.yaml` and oMLX's per-model settings |
| `server/models.tsv` | Every model, with its Hugging Face repo pinned to the revision that was tested |
| `server/launchd/`, `server/caddy/`, `server/omlx/` | Service and config templates (`__PLACEHOLDERS__` filled from `server/config.env`) |
| `server/scripts/` | Regression, benchmark and streaming checks that run on the server |
| `llama-swap-ui/` | The web UI extension kit (built on the laptop, deployed to the server) |
| `laptop/` | SSH config example, `push.sh` (repo → server), `drift.sh` (repo vs live server), headless-browser UI checks |

## Quick start (new machine)

1. **At the machine:** follow "Prep at the machine" in `docs/01-base-macos.md`: FileVault off, Remote Login on, Command Line Tools, Homebrew, and **SIP off from Recovery**. These are the only steps a person must do there.
2. **On the laptop:** clone this repo, copy `server/config.example.env` to `server/config.env` and fill it in, add the SSH aliases from `laptop/ssh-config.example` (`ssh-copy-id` once), and put `HOST=<alias>` in `laptop/local.env`.
3. **Run `laptop/new-machine.sh`.** It checks the manual gates, copies the repo, adds a temporary sudo rule (asks for the password once, removes it at the end), then runs every install step in order: preflight, **debloat** (with a reboot and a coreaudiod check), system tuning, packages, models, media, decision models, config, services, the web UI build, Tailscale (you approve its login URL) and verification. `--yes` skips the per-step questions; pass step names to run only those.
4. Finish with docs/09 (log out of the GUI, reboot, verify) and `laptop/drift.sh`.

Prefer doing it by hand? `server/install.sh` on the server runs the same steps, asking before each.

Connecting a client:

| Setting | Value |
|---|---|
| Base URL | `http://<host>.<tailnet>.ts.net:8000/v1` |
| API key | `ssh llm cat inference/api-key` |
| Model names | `GET /v1/models`, or the web UI's **Connect** page |

The Connect page shows TypeScript and curl examples for every model category.

## Secrets

The repo contains none:
- **API key:** generated at install time into `~/inference/api-key` (mode 600). It also ends up in `config.yaml` and the Caddyfile on the server, never in git.
- **Tailscale:** you approve the login URL yourself. No auth keys are stored.
- **`server/config.env`:** holds your Tailscale login and is git-ignored.
