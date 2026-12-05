# Briefing for an agent maintaining this server

You are working on a headless Mac inference server. Read this whole file, `README.md` for the architecture, and the guide in `docs/upgrades/` for whatever you were asked to do.

## First, every session

1. Run `HOST=<alias> laptop/drift.sh` on the laptop. It shows whether the live server still matches this repo, and the installed versions. If something differs, find out why before changing anything. Someone may have edited the server directly.
2. Run read-only checks before acting:
   - `ssh <alias> 'tail -20 ~/inference/logs/llama-swap.log'`
   - `curl -s -H "Authorization: Bearer $K" http://127.0.0.1:8000/running` (on the server)
   - `df -h /`
3. Note what is loaded. `/unload` stops every model, which interrupts anyone using the server.

## Invariants: do not break these

- **Access:**
  - Reachable only over Tailscale.
  - llama-swap listens on `127.0.0.1:8000` only. `tailscale serve` publishes it to the tailnet.
  - Never bind anything to `0.0.0.0` or the LAN IP, and never forward a port.
  - Port 8000 always requires the API key.
- **Web UI:**
  - Runs through Caddy, gated on the owner's `Tailscale-User-Login`.
  - Caddy injects the key server-side.
  - **Never show the real API key in the UI or docs.** Use the placeholder `YOUR_API_KEY`.
- **Never disable `bluetoothd`.** Bluetooth stays radio-off with the daemon running. If the daemon is disabled, coreaudiod's Bluetooth plugin reconnect-loops and leaks about 5 GB per hour.
  - After disabling any system service, watch memory and CPU for 2 minutes.
- **GPU wired limit stays at `iogpu.wired_limit_mb=93388`.** The owner chose it, and it is re-applied at boot by `com.local.gpu-wired-limit`.
- **Lean server:**
  - No "just in case" services (no Find My, location, Wi-Fi or push).
  - No Node and no ffmpeg on the server. The UI is built on the laptop, and video is encoded to MP4 in the browser.
  - Do not add daemons without asking.
- **Sudo:**
  - The server user has no passwordless sudo.
  - When a step needs root, ask the owner to add the temporary rule. Remove it as soon as the step is done, then confirm with `sudo -n true` that it fails.

    ```
    ssh -t <alias> 'echo "<user> ALL=(ALL) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/zz-claude-temp >/dev/null && sudo chmod 440 /etc/sudoers.d/zz-claude-temp && sudo -n true && echo OK'
    ```
- **Logged-out operation.** Nothing may depend on a GUI login: no LaunchAgents and no apps at login. Everything is a system LaunchDaemon running as the user.
- **Neural Engine (ANE) prefill is on for every model oMLX allows it on, even where no gain was measured.** That is the owner's explicit wish. Today that means Qwen3.8 27B, Qwen3.6 35B-A3B and Qwen3.5 122B; it is set in the `_EXTRA` table in `gen_config.py`.
- **Ask before** you upgrade a runtime, delete a model, download more than about 50 GB, or change the network or access setup.

## Where things live (server)

| Path | What |
|---|---|
| `~/inference/gen_config.py` | Generator; the repo copy is the source of truth. Writes `config.yaml` and patches `omlx-home/model_settings.json` |
| `~/inference/config.yaml` | Generated llama-swap config (mode 600, contains the key) |
| `~/inference/api-key` | The API key |
| `~/inference/Caddyfile` | Rendered from `server/caddy/Caddyfile.template` |
| `~/inference/omlx-home/` | oMLX base path for the workers: `settings.json` and per-model `model_settings.json` |
| `~/inference/models/<name>/` | Symlink dirs, one per oMLX model (each worker gets `--model-dir` to just its own model) |
| `~/inference/cache/<name>/` | Per-model SSD prompt cache (survives reboots) |
| `~/inference/mlxserve/`, `mlxserve-llm/` | Symlink dirs for mlx-serve models |
| `~/inference/ui-ext/` | The built web UI served by Caddy at `/ui/` |
| `~/inference/llama-swap-ui-ext/` | Copy of the UI kit (deployed by `update.sh`) |
| `~/inference/jev-venv`, `mflux-venv` | Python environments (uv, Python 3.12) |
| `~/inference/llama.cpp-jev/` | llama.cpp `bed0a85` with the JEV patch, Metal build |
| `~/inference/logs/` | `llama-swap.log`, `caddy.log` |
| `~/.omlx/models/<org>/<name>` | oMLX-served weights |
| `~/media-models`, `~/media-models-mflux` | Image and video weights |
| `~/decision-models/` | `hf/` (the jev-style HF_HOME), `W1-JEV/`, `JEV-27B-VL-GGUF/` |
| `/Applications/oMLX.app` | oMLX (its Python and MLX; the workers run through `~/.omlx/bin/omlx`) |
| `/Library/LaunchDaemons/com.local.*.plist` | Services |
| `~/inference/disabled-services.txt` | What was switched off and how to undo it. On the reference box it is named `disabled-by-claude.txt` |

## How to change the model lineup

To refresh the whole lineup unattended, or to build one for a different Mac, follow `docs/upgrades/model-hunt.md`. Its overnight ground rules replace the usual ask-first rule for downloads, but never for deletions or runtime upgrades.


1. Edit `server/gen_config.py`:
   - the table `T`;
   - `CAPS` (the in/out modalities that drive which playground tab shows the model);
   - `THINK` (the thinking profile, for chat models);
   - `_EXTRA` (oMLX per-model settings).
2. Add the model to `server/models.tsv` with its pinned revision.
3. Run `laptop/push.sh 40-models 70-config`.
4. Test the model (see `docs/upgrades/models.md`), commit, and update `CHANGELOG.md`.

## Verifying

| Check | Command | Where |
|---|---|---|
| Quick | `bash ~/mac-inference-server/server/install/99-verify.sh` | server |
| All oMLX models (after an oMLX upgrade) | `python3 ~/inference/regress.py <comma-separated chat ids>` | server |
| Streaming features (schema, tools, thinking, stop/seed) | `python3 ~/inference/streamcheck.py <id>` | server |
| Speed and accuracy of one model | `python3 ~/inference/bench_new.py <id>` | server |
| UI | `cd laptop/e2e && npm i && UI_BASE=https://<host>.<tailnet>.ts.net/ui/ node chatctl.mjs` | laptop; uses the system Chrome, headless |

## Gotchas we hit, so you don't

- **Shell over SSH:**
  - The server's login shell is **zsh**, which does not word-split `$VAR` lists, and heredoc quoting through `ssh '…'` breaks easily.
  - Write scripts locally, `scp` them over and run `bash script.sh`, or use `ssh host 'bash -s' < script.sh`.
  - Never name a zsh loop variable `path`; it overwrites `PATH`.
- **Restarting llama-swap:**
  - After editing `config.yaml`, run `llama-swap -config … -validate`, then `pkill -u <user> -x llama-swap`. launchd restarts it.
  - `launchctl kickstart` needs sudo.
- **Restarting Caddy hangs** on its graceful stop while browser SSE connections are open. `kill -9` the caddy PID; launchd restarts it.
- **llama-swap `useModelName`** rewrites the model name in JSON bodies only, not in query strings or WebSocket URLs (`/v1/audio/voices?model=`, `/v1/realtime`). That's why `gen_config.py` writes each oMLX model's llama-swap ID as `model_alias` in `model_settings.json`. oMLX resolves the directory name first, then the alias.
- **`/upstream/<id>/…` routes** pass the body through untouched, so the body must use the backend's own model name: for example `LTX-2.5-MLX-Serve-4bit` for video, and `w1-jev` for W1.
- **llama-swap does not route `/v1/video/*`.** Video goes to `/upstream/video-ltx2.5/v1/video/generations`.
- **oMLX worker auth is off** (`skip_api_key_verification`) because llama-swap passed browser basic-auth through and the workers rejected it. The workers listen on loopback only.
- **ANE prefill:**
  - Only the oMLX types `qwen3_5` / `qwen3_5_moe` can use it.
  - Forcing it on another model makes the load fail with "ANE prefill is unavailable for this model". This happens with Qwen4 and Qwen3-Omni.
  - The mlx-serve `--ane-*` flags silently do nothing on M2.
- **Qwen4:**
  - Needs oMLX ≥ 0.8.5 and `trust_remote_code: true`. Its four tokenizer `.py` files were reviewed and are clean.
  - Keeps a 23 GB n-gram table in RAM; `qwen4_ple_ssd_offload` would move it to SSD.
- **Qwen3.5 122B over-thinks.** Send `chat_template_kwargs.enable_thinking=false` for short answers.
- **Kolibri (`kolibri1`)** can't load in oMLX, so mlx-serve serves it.
- **Z-Image (mflux):**
  - mflux's `parse_args()` takes no arguments, so the wrapper sets `sys.argv`.
  - The wrapper is single-threaded because MLX streams are thread-local.
- **jev-style:**
  - Needs `opentelemetry-api==1.45.0`; otherwise FastAPI 0.165 crashes on startup with a `get_logger` TypeError.
  - Runs offline with `HF_HOME=~/decision-models/hf HF_HUB_OFFLINE=1`.
  - For the 2B, images go in `assets` with the header `TypeSafe-Danger-Zone-Images: true`.
- **JEV 27B VL (patched llama.cpp):**
  - Images go in `images: [dataURL]`. Images put in `assets` are silently ignored.
  - Score questions need exactly 6 levels.
- **LFM3 Omni** allows one realtime voice session at a time. A second one gets close code 1013.
- **Kokoro** rejects the voice `"default"`; use e.g. `af_heart`.
- **Removing the old Tailscale app's system extension** left its VPN profile with `OnDemandEnabled`, which silently blocked all outbound user TCP. See `docs/troubleshooting.md`.
- **The debloat** (see docs/01 "Debloat"; snapshot in `server/system/debloat/`, applied by `install/05-debloat.sh`, needs SIP off):
  - `diagnosticd` is off, so `log show` is empty. Debug by sampling instead (`sample`, `heap`, `leaks`, `ps`).
  - iCloud, App Store, Apple ID and Software Update daemons are off. If something needs them (e.g. an App Store install), re-enable the label temporarily with `sudo launchctl enable`, reboot, and disable it again after.
  - The owner's history also has `com.apple.coreaudiod` (wrong label, no effect) and `bluetoothd` (the leak). Neither is in the snapshot and the script refuses them.

## Building a new machine

The owner wants new machines automated as far as possible. Drive `laptop/new-machine.sh` from the laptop. It stops at each manual gate with exact instructions; relay those to the owner and wait. The gates: FileVault off, Command Line Tools, Homebrew, SIP off (Recovery), the sudo password (once), approving the Tailscale login URL, and logging out of the GUI at the end. Everything else is scripted; if you find yourself doing a step by hand, add it to a script in `server/install/` and to docs/.

## When you finish

- Remove the temporary sudo rule if you used it.
- Run `drift.sh`. It should show nothing unexpected.
- Commit in this repo with a clear message, and add a dated line to `CHANGELOG.md`.
- If the UI kit changed, run `llama-swap-ui/update.sh` and hard-refresh the browser.
