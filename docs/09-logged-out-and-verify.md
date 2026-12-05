# 9. Go logged out, reboot, prove it

**Order matters.** Do this last, once Tailscale runs as a daemon (step 2) and every service is a system LaunchDaemon (step 5). With the old Tailscale app, logging out cuts off all remote access.

```sh
ssh llm-lan 'sudo launchctl bootout gui/$(id -u)'       # log the desktop session out
ssh llm-lan 'stat -f %Su /dev/console'                  # root  = nobody logged in
ssh llm-lan 'sudo shutdown -r now'                      # then prove it survives a reboot
```

After the reboot, without touching the machine:

```sh
ssh llm 'stat -f %Su /dev/console; sysctl -n iogpu.wired_limit_mb; /opt/homebrew/bin/tailscale status | head -2'
bash server/install/99-verify.sh                         # on the server: key check, a real chat completion, Caddy 403, wired limit
```

Run real inference after the logout. A health endpoint doesn't prove that Metal works without a GUI session.

**Results on the reference box:**
- Every model loaded logged out after a reboot, in 3–16 s, generating at 24–107 tok/s.
- The process count dropped from 341 to 172.
- Everything except the models uses about 1.5 GB, and coreaudiod stays at about 80 MB.
- The SSD prompt cache survived the reboot: Qwen 27B reused its cached prompt on the first request.

## Full regression (after any runtime upgrade)

```sh
ssh llm 'python3 ~/inference/regress.py chat-qwen3.6-35b,chat-qwen3.8-27b,chat-qwen4-35b,chat-gemma4-26b,chat-inkling2-mini,chat-kimi-linear-48b,chat-gpt-oss-120b,code-flint-40b,vision-minicpm-v4.7,chat-qwen3-omni-30b,chat-qwen3.5-122b,code-laguna-s,chat-qwen3.8-flash'
ssh llm 'python3 ~/inference/streamcheck.py chat-qwen3.6-35b'   # streamed schema, tools, thinking on/off, stop/seed
cd laptop/e2e && npm i && UI_BASE=https://<host>.<tailnet>.ts.net/ui/ node chatctl.mjs
```

`regress.py` covers, for each listed chat model:
- load time;
- streaming generation speed;
- a tool call.

It then tests every TTS model and embeddings, and runs a Kokoro → ASR round trip through both STT models. Compare the speeds with the table in `docs/04-models-and-config.md`.
