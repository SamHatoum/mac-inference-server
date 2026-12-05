# Troubleshooting: problems we actually hit

| Symptom | Cause | Fix |
|---|---|---|
| `coreaudiod` grows ~5 GB/hour; swap fills | The debloat script disabled `bluetoothd`; the Bluetooth audio HAL plugin inside coreaudiod reconnect-loops | Re-enable `bluetoothd` and set Bluetooth `ControllerPowerState 0` (docs/01). Never disable `bluetoothd` |
| Logging out cuts off SSH and the API | The Tailscale app runs inside the GUI session | Switch to the `tailscaled` system daemon (docs/02) before logging out |
| No outbound internet on the server; tailnet and LAN still work; downloads hang | The removed Tailscale system extension's VPN profile still had connect-on-demand on | Set `OnDemandEnabled`/`Enabled` false in `/Library/Preferences/com.apple.networkextension.plist` (back it up first), then `killall nesessionmanager`. Meanwhile you can download through a reverse SSH tunnel and a proxy on the laptop |
| `tailscale up` approved into the wrong tailnet | Browser signed in to another account | `tailscale logout`, then up again; pick the right account in the chooser. Delete the stray device |
| `tailscale` CLI shows the old node | CLI talking to the old macsys extension's IPC | Stop the VPN, kill the extension, `rm /Library/Tailscale/ipnport /Library/Tailscale/sameuserproof-*`, use `--socket=/var/run/tailscaled.socket` |
| Web UI 401 after entering the key | llama-swap forwarded browser basic-auth to the oMLX workers, which rejected it | Worker auth off (loopback only). Now moot: Caddy + Tailscale login |
| Caddy answers an empty 200 | Site address `http://127.0.0.1:8080` doesn't match Host headers coming through tailscale serve | Use `http://:8080` with `bind 127.0.0.1` |
| Restarting Caddy hangs | Graceful stop waits for open SSE streams | `kill -9 $(pgrep -x caddy)` |
| `Model 'voice-lfm3-omni' not found` (realtime), or Speech voices fail | `useModelName` doesn't rewrite query strings or WebSocket URLs | `model_alias` = llama-swap ID in oMLX `model_settings.json` (gen_config does it) |
| Realtime close 1013 "already has a voice session" | LFM3 allows one session | Close the other session |
| Kokoro: voice not valid | `default` isn't a Kokoro voice | Use `af_heart` etc.; the UI fetches the voices from the backend |
| `/v1/video/generations` 404 | llama-swap doesn't route video | `/upstream/video-ltx2.5/v1/video/generations` |
| `/upstream/<id>/…` returns 503 or model not found | Body has the llama-swap ID; the upstream route passes the body untouched | Use the backend's own name (`LTX-2.5-MLX-Serve-4bit`, `w1-jev`) |
| Model load fails "ANE prefill is unavailable for this model" | ANE forced on an ineligible type (Qwen4, Qwen3-Omni) | Set `qwen35_ane_prefill_enabled: False` in `_EXTRA` |
| jev-style crashes at start (`get_logger` TypeError) | FastAPI 0.165 telemetry + newer opentelemetry-api | Pin `opentelemetry-api==1.45.0` |
| JEV 27B ignores the image | Images sent in `assets` | Send `images: [dataURL]` |
| JEV 27B rejects score question | Needs exactly 6 levels | 0–5 |
| Z-Image wrapper "no Stream" | MLX streams are thread-local | Single-threaded HTTP server |
| Qwen3.5 122B rambles on short prompts | Thinking on | `chat_template_kwargs.enable_thinking=false` |
| Unlimited-OCR-2 repeats lines forever | Model bug | Removed; MiniCPM-V does OCR |
| Kolibri won't load in oMLX | `kolibri1` type unsupported | Served by mlx-serve |
| Shell scripts misbehave over SSH | Server login shell is zsh (no word splitting; a loop var named `path` clobbers `PATH`) | `scp` the script and run it with `bash`, or `ssh host 'bash -s' < script` |
| `log show` is empty | The debloat script disabled `diagnosticd` | Use `sample`, `heap`, `leaks`, `ps` |
