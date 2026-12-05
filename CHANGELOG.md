# Changelog

This is the build log of the reference server, including the dead ends. The scripts in this repo were written afterwards from this history (see "How this repo was made" in the README). Dates are 2026, Pacific time.

## Before this project (owner, by hand)
- MacBook Pro M2 Max 96 GB / 2 TB on macOS 26.7: FileVault off, SIP off (Recovery, `csrutil disable`), Spotlight indexing off, `pmset sleep 0 disksleep 0 displaysleep 5 autorestart 1`, sleep helper `mac-ac-disablesleep` (built with the CLT SDK), Homebrew, agent CLIs (Claude Code, Codex, Grok).
- Debloat (from the owner's shell history): mac-os-debloat "disable all" (~300 launchd services incl. `diagnosticd`), plus by hand: `bluetoothd`, `BlueTool`, `bluetoothuiservice`/`bluetoothUIServer` disabled, bootouts of Stocks/ReplayKit/spell check/accessibility agents/Find My, a no-op `com.apple.coreaudiod` disable (wrong label) and no-op audio kext unloads.
- Installed the oMLX desktop app 0.8.5.dev1 and Homebrew llama-swap v278. About nine MLX models (~373 GB) downloaded through oMLX. Tailscale desktop app (standalone).
- Parrot audio HAL plugin installed.
- Read a ChatGPT plan ("llama-swap in front of oMLX", with a setup bundle) and a Google AI overview. We used the plan's architecture, not its bundle.

## Dec 3
- SSH alias `mac-inference` (Tailscale) on the laptop, key-only login.
- Survey. Found coreaudiod at 45 GB (leak) and 9 GB of swap.
- llama-swap as system LaunchDaemon `com.local.llama-swap` (runs as the user) with an API key; one oMLX worker per model through the app's CLI; separate oMLX base path `~/inference/omlx-home`; per-model SSD caches. All 9 models tested, including the queue, swap and cache behaviour.
- `com.local.gpu-wired-limit` re-applies `iogpu.wired_limit_mb=93388` at boot (the owner's value).
- Moved the Parrot plugin to `HAL.disabled` (not the cause).
- **Root cause of the coreaudiod leak:** `bluetoothd` disabled → the Bluetooth audio HAL plugin reconnect-looped (32M leaked strings). Re-enabled `bluetoothd` with the radio off. Leak gone (79 MB flat).
- Web UI 401 fix: oMLX worker auth off (loopback only).

## Dec 4 (early hours)
- LAN SSH route `mac-inference-lan` over a wired USB-C Ethernet adapter, with a DHCP reservation, as an out-of-band path.
- Web UI login = Tailscale identity (option D): Caddy `com.local.caddy-ui` on 127.0.0.1:8080, owner-only, injects the key; `tailscale serve` https:443. Apps keep using the key on :8000.
- Disabled Wi-Fi, location, all of Find My, push, mobileasset, AirDrop Wi-Fi and the Wi-Fi agent (logged with undo instructions). Killed the Codex daemon.
- Replaced the Tailscale app with the open-source `tailscaled` system daemon. New tailnet IP. llama-swap moved to loopback, published by `tailscale serve tcp:8000`.
- Logged out the GUI and rebooted: everything came back with nobody logged in. Processes 341 → 172; overhead about 1.5 GB.
- Deleted the old Tailscale app and system extension (SIP off, edited the sysext db). This left the VPN on-demand profile blocking outbound traffic; fixed by switching on-demand off.
- Discussed multi-tailnet setups and `tag:llm` (not applied).
- Performance check: generation is at the bandwidth limit. Tested ANE prefill (kept on Qwen3.8 27B: +15–25% prefill), High Power Mode (no gain, reverted), mlx-serve `--w8a8` and ANE flags (no effect on M2).
- Lineup research (modelfit.io) and downloads: Inkling 2 Mini, Flint, MiniCPM-V 4.7, Kimi Linear 48B, gpt-oss-120b, Nemotron Transcribe, Qwen3-ASR, Kokoro, Ming TTS, Qwen3-TTS, LFM3-Omni, EmbeddingGemma 2, Qwen-Image 2.1 Turbo, MiniMax H3, LTX 2.5 (mlx-serve). Pruned near-duplicates and Unlimited-OCR-2.
- At the owner's request, ANE turned on for every eligible model (Qwen3.6 35B too). Extras: Qwen3-Omni, Kolibri 1 (mlx-serve), Mage Flow Edit, Z-Image Turbo (mflux + wrapper).

## Dec 4 (day)
- Table-driven `gen_config.py`: role-prefixed IDs, readable names, old names kept as aliases; per-model `capabilities` so each playground tab lists the right models. The speech group is co-resident. Each media model has its own entry.
- Display names in modelfit style ("Qwen3.6 35B-A3B").
- Added Qwen3.5 122B-A10B (ANE on) and Laguna S 2.1.
- Decision models: JevStyle 0.8B and 2B (jev-style 0.6.3), W1-JEV (CUDA→MPS patch), JEV 27B VL (llama.cpp bed0a85 + Atlas3D patch, Metal). `decide` group so they don't linger.
- llama-swap UI extension kit (Svelte, built on the laptop, served by Caddy at /ui/): Structured, Video and Decide tabs; display names in the sidebar; tab-relevant dropdowns; Speech voices from the backend.
- oMLX `model_alias` = llama-swap ID (fixes realtime and voices lookup).
- oMLX 0.8.5.dev1 → 0.8.5 from the signed GitHub DMG; all 19 oMLX models passed regression, several faster.
- Added Qwen4 35B-A3B (trust_remote_code after review; ANE unavailable). 73 tok/s.
- UI: removed Rerank and Load Test; added the Connect page (TypeScript and curl, key placeholder).
- UI: Structured folded into Chat as an always-visible Controls side panel (thinking, sampling, schema builder, tools, history); history icon on chat screens.
- UI: the Controls-panel pattern on every tab. New Images, Speech and Transcription tabs (replacing upstream's), Video rebuilt on mlx-serve's full LTX option set, Realtime and Decide settings moved into the panel. Saved history for images, videos, speech and transcripts.
- Per-model image capabilities (`MEDIA` → llama-swap `metadata.controls`).
- Per-model thinking profiles (`THINK` → llama-swap `metadata.thinking`).
- This repository created to reproduce the whole setup.
- Debloat made reproducible: snapshot of the server's disabled services (`server/system/debloat/`, 306 labels) applied by `install/05-debloat.sh` (needs SIP off; refuses bluetoothd/coreaudiod; `--dry-run`, `--undo`). Prep section of docs/01 rewritten from the owner's shell history.
- `laptop/new-machine.sh`: drives a fresh Mac through every step from the laptop, stopping only at the manual gates.
