# Mac inference server

This repo sets up a headless Apple Silicon Mac (reference machine: 16" MacBook Pro, M2 Max, 96 GB, 2 TB) as a private inference server for the rest of your devices:

- It runs **30 local models** behind one OpenAI-compatible API: chat, code, vision, speech-to-text, text-to-speech, realtime voice, embeddings, image generation and editing, video, and decision models.
- Requests for a different model wait while the current one finishes, then the models swap. Prompt caches are kept on the SSD across swaps.
- The Mac runs **logged out, with the lid closed**, and starts everything at boot.
- It is reachable **only over Tailscale**: apps use an API key, and the browser UI uses your Tailscale login.
- The **web UI** is llama-swap's own, extended with a Controls side panel, plus Video, Decide and Connect pages.

`CHANGELOG.md` records how it got here, and `AGENTS.md` is the briefing for an AI agent session that maintains it.

## How this repo was made (read this first)

**I wrote this after the fact.** The server was built by hand and with AI agent sessions over a few days, by trial and error. Once it worked, I reconstructed the steps into these scripts and docs from the live machine, my shell history and the session logs.

That means:
- The scripts describe the **end state**, not the literal commands that were run. Dead ends and fixes are in `CHANGELOG.md`.
- The individual pieces were checked against the running server: generated config matches, the dry runs match, and `laptop/drift.sh` reports no drift. **The full install has not yet been run end to end on a fresh Mac.** Expect to fix things the first time, and please open an issue or PR when you do.
- It is one person's setup, shared as a reference. It's not a supported product.

## Who this is for, and the risks

- **Hardware.** The model lineup assumes 96 GB of unified memory and about 700 GB of free disk. On a different Mac, have an agent run the overnight model hunt (`docs/upgrades/model-hunt.md`). It researches the latest models, then downloads, configures, tests and tunes whatever fits. Its paper mode drafts a lineup for a given RAM size without downloading anything.
- **A dedicated machine.** The Mac does nothing else. Don't run this on your daily computer.
- **Security trade-offs.**
  - `05-debloat.sh` needs **System Integrity Protection off**.
  - It also disables about 300 Apple services: iCloud, App Store, Software Update notifications, Time Machine, AirPlay, printing and crash reporting.
  - FileVault is off so the Mac can boot unattended.

  Read `docs/01-base-macos.md` before you start. Every step can be skipped or undone (`05-debloat.sh --undo`).
- **Single owner.** The API is reachable only over your tailnet, and the web UI admits one Tailscale login.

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

## Credits and license

This repo is MIT licensed (see `LICENSE`). It configures, and doesn't include, the work of others:
- [llama-swap](https://github.com/mostlygeek/llama-swap) (MIT). `llama-swap-ui/upstream.patch` and the extension kit modify and extend its web UI.
- [mac-os-debloat](https://github.com/OleksandrKrupko/mac-os-debloat) (MIT). `server/system/debloat/` is a snapshot of the services its "disable all" turned off, plus the additions described in the docs.
- [oMLX](https://github.com/jundot/omlx), [mlx-serve](https://github.com/ddalcu/mlx-serve), [mflux](https://github.com/filipstrand/mflux), [jev-style](https://github.com/lawrence3699/jev-style), llama.cpp, Caddy, and Tailscale.
- The models are downloaded at install time under their own licenses. Check each model card before you use one, especially for commercial use.
