# 1. Base macOS: headless, logged out, lean

Reference machine: MacBook Pro 16" (Mac14,6), M2 Max 38-core GPU, 96 GB, 2 TB, macOS 26.7.3. It runs on power with the lid closed and is wired to Ethernet through a USB-C adapter.

## Done by hand at the machine, before anything else

These were already in place when the automated setup started. Do them with a display and keyboard attached.

| Setting | How | Why |
|---|---|---|
| Admin user account | Setup assistant | Every service runs as this user. It is `SERVER_USER` in `config.env` |
| **FileVault off** | System Settings → Privacy & Security → FileVault | An encrypted disk stops at the unlock screen after a reboot, so there is no unattended boot |
| Remote Login (SSH) on | System Settings → General → Sharing → Remote Login | Every later step happens over SSH |
| No automatic login | Users & Groups → Automatically log in: Off | The box runs logged out (step 9) |
| Sleep off | `sudo pmset -a sleep 0 disksleep 0` (also done in `install/10-system.sh`) | Lid closed, headless |
| Spotlight indexing off | `sudo mdutil -a -i off` | Indexing hundreds of GB of weights is wasted I/O |
| Homebrew | https://brew.sh | Packages |
| Command Line Tools | `xcode-select --install` | git and the compiler for the llama.cpp build. **Full Xcode is not needed.** The reference box had Xcode once; it has only CLT now |
| SIP off (optional) | Recovery → `csrutil disable` | **Not needed to run the server.** It was off on the reference box, which made the root-cause debugging (memory tools on coreaudiod) and the system-extension cleanup possible |

**What the owner had already installed or done:**
- oMLX app 0.8.5.dev1 (since replaced by 0.8.5), Homebrew llama-swap v278, and nine models downloaded through the oMLX app.
- Spotlight off.
- A third-party sleep-prevention helper, `com.local.disablesleep-by-power-source` (LaunchDaemon plus `/Library/PrivilegedHelperTools` binary).
- **A "macOS debloat" script.** It caused the worst problem we hit; see below.

## Laptop → server SSH (key only)

```sh
cat laptop/ssh-config.example >> ~/.ssh/config   # edit host, user, LAN IP
ssh-copy-id llm-lan                              # once, asks for the server password
ssh llm-lan true                                 # must not prompt
```

Keep **two** routes in:
- `llm` over Tailscale.
- `llm-lan` over the wired LAN, with a DHCP reservation for the server's Ethernet MAC on your router.

The LAN route is what made it safe to replace Tailscale over SSH (docs/02).

## Sudo for automation

The server user has no passwordless sudo. When an install step or an agent needs root, add a temporary rule from a terminal where you can type the password. **Remove it right after:**

```sh
ssh -t llm 'echo "<user> ALL=(ALL) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/zz-claude-temp >/dev/null && sudo chmod 440 /etc/sudoers.d/zz-claude-temp && sudo -n true && echo OK'
# …work…
ssh llm 'sudo rm /etc/sudoers.d/zz-claude-temp; sudo -n true 2>/dev/null && echo STILL-ON || echo removed'
```

## Lean system: `server/install/10-system.sh`

The script sets the following. Each was verified on the reference box with a 2-minute memory and CPU watch afterwards.

- **Never sleep:** `pmset sleep 0`, `disksleep 0`, `disablesleep 1`, wake for network. With `disablesleep 1`, the old third-party helper is unnecessary.
- **Spotlight** off.
- **Wi-Fi radio** off; the server uses wired Ethernet.
- **Bluetooth radio off, but `bluetoothd` stays enabled.** See the warning below.
- **Location services** off.
- **Services in `server/system/disabled-services.txt`** disabled and booted out: Find My (all of it), locationd and routined, AirDrop Wi-Fi (`wifip2pd`), the Wi-Fi menu agent, push (`apsd`) and asset downloads (`mobileassetd`). The owner explicitly wants no "just in case" services: the box sits in a cupboard, so there's no theft risk. Each one is appended to `~/inference/disabled-services.txt`. To undo one, run `sudo launchctl enable <entry>`, then reboot.
- **GPU wired-memory limit:** `iogpu.wired_limit_mb=93388`. It doesn't survive a reboot by itself, so the `com.local.gpu-wired-limit` LaunchDaemon re-applies it at boot. 93388 is the owner's choice for 96 GB: it leaves about 5 GB to macOS, and it's what lets the 101 GB Qwen3.8 Flash checkpoint run. On a smaller machine, scale it to roughly RAM minus 4–6 GB.

Also done by hand on the reference box:
- **Codex CLI daemon** (`codex app-server`) killed. It was started by a CLI, and nothing restarts it.
- **`ParrotAudioPlugin.driver`** moved to `/Library/Audio/Plug-Ins/HAL.disabled/`. It turned out not to be the leak; we kept it there anyway.
- **oMLX desktop app** quit and removed from login items. llama-swap starts the oMLX workers itself.

### ⚠️ Never disable `bluetoothd`

The debloat script disabled `bluetoothd`. After that, `coreaudiod` grew by about **5 GB per hour**, reaching 46 GB and pushing the machine into swap.

**Cause:** coreaudiod loads Apple's Bluetooth audio HAL plugin, which reconnects to a `bluetoothd` XPC service in a tight loop when the daemon is missing. Every attempt leaks a string; we found 32 million of them.

**Fix:**

```sh
sudo launchctl enable system/com.apple.bluetoothd
sudo launchctl bootstrap system /System/Library/LaunchDaemons/com.apple.bluetoothd.plist
sudo defaults write /Library/Preferences/com.apple.Bluetooth ControllerPowerState -int 0   # radio off
```

`bluetoothd` costs about 31 MB with the radio off. The debloat script also tried to disable coreaudiod under the wrong label (`com.apple.coreaudiod` instead of `com.apple.audio.coreaudiod`), and it disabled `diagnosticd`, so `log show` is empty.

**Rule:** after disabling anything, watch it:

```sh
for i in 1 2 3 4 5 6; do ps -axo rss=,%cpu=,comm= | sort -rn | head -5; sleep 20; done
```

## Verify

```sh
ssh llm 'pmset -g | grep -E "^ sleep|SleepDisabled"; sysctl iogpu.wired_limit_mb; networksetup -getairportpower en0; \
         defaults read /Library/Preferences/com.apple.Bluetooth ControllerPowerState; pgrep -x bluetoothd; \
         ps -o rss= -p $(pgrep -x coreaudiod)'
```

Expected:
- sleep 0 and SleepDisabled 1
- 93388
- Wi-Fi Off
- ControllerPowerState 0
- a `bluetoothd` PID
- coreaudiod under about 100 MB and flat over time
