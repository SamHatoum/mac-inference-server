# 1. Base macOS: headless, logged out, lean

Reference machine: MacBook Pro 16" (Mac14,6), M2 Max 38-core GPU, 96 GB, 2 TB, macOS 26.7.3. It runs on power with the lid closed and is wired to Ethernet through a USB-C adapter.

## Prep at the machine (in this order)

These need a person with a display and keyboard. Everything after this section is scripted: `laptop/new-machine.sh` checks each gate below and stops with instructions if one is missing.

1. **Setup assistant:** create the admin account (it becomes `SERVER_USER` in `config.env`). Skip Apple ID, Siri, Screen Time and analytics.
2. **FileVault off** (System Settings → Privacy & Security → FileVault). An encrypted disk waits at the unlock screen after every reboot, so the box could never come back on its own. Wait until decryption finishes.
3. **Remote Login on** (System Settings → General → Sharing → Remote Login), so every later step can run over SSH.
4. **No automatic login** (Users & Groups). The server runs logged out (docs/09).
5. **Command Line Tools:** `xcode-select --install`. Full Xcode is not needed.
6. **Homebrew:** `/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"`
7. **Turn SIP (System Integrity Protection) off.** This was done on the reference server. It is what lets the debloat stick: with SIP on, macOS re-enables most disabled services at every boot. Apple Silicon steps:
   1. Shut down. Press and hold the power button until "Loading startup options" appears.
   2. Choose **Options → Continue**, pick the admin user and enter its password.
   3. Menu bar **Utilities → Terminal**, run `csrutil disable`, answer `y`, enter the password.
   4. Restart and log in once. `csrutil status` must say `disabled`.

   Only SIP itself is off. On the reference server, Authenticated Root (signed system volume) and Gatekeeper stay **on**, FileVault is off (step 2), and the macOS application firewall is off: nothing listens beyond localhost except through Tailscale (docs/02). To restore SIP later: the same Recovery steps with `csrutil enable`.

**Check:** `fdesetup status` (Off), `csrutil status` (disabled), `xcode-select -p`, `brew --version`. `server/install/00-preflight.sh` prints all of these.

## Debloat (what the owner did, and how to reproduce it)

The owner slimmed macOS down before the automated setup started. Their shell history shows these steps, in roughly this order. `server/install/05-debloat.sh` reproduces the **result** from a snapshot; it does not rerun the third-party tool.

| What the owner ran | Effect | Reproduced by |
|---|---|---|
| [mac-os-debloat](https://github.com/OleksandrKrupko/mac-os-debloat) (tried through curl \| python3, npx and Homebrew), choosing **disable all** with SIP off | ~300 Apple launchd services off: Siri, Apple Intelligence, telemetry and crash reporting, ads, iCloud/App Store/Apple ID daemons, Family, Game Center, Safari sync, Photos/Music/News helpers, `diagnosticd` (so `log show` is empty) | `05-debloat.sh` (snapshot in `server/system/debloat/`) |
| `launchctl bootout` of Stocks, ReplayKit (`replayd`), spell check (`applespell`), universal access agents; `findmylocateagent`, `searchpartyd` | Stopped them for that session only (bootout does not persist) | The persistent ones are in the snapshot |
| `sudo mdutil -a -i off`, `pkill` of Spotlight processes | Spotlight indexing off | `05-debloat.sh` and `10-system.sh` |
| `sudo pmset -a sleep 0 disksleep 0 displaysleep 5 autorestart 1` | Never sleeps, restarts after power loss | `10-system.sh` (adds `disablesleep 1`, `womp 1`) |
| `sudo launchctl disable system/com.apple.bluetoothd`, `…/com.apple.BlueTool`, `…/com.apple.bluetoothuiservice`, `gui/501/com.apple.bluetoothUIServer` | **bluetoothd off caused the coreaudiod leak (below).** The other three are harmless and stay off | `05-debloat.sh` keeps the three; bluetoothd is **re-enabled**, radio off |
| `sudo kextunload` of `IOAudioFamily` / `IOAudio2Family` | No effect (kexts in use; still loaded) | Not reproduced |
| `sudo launchctl disable/bootout system/com.apple.coreaudiod` | No effect: the real label is `com.apple.audio.coreaudiod`. Disabling the real one breaks audio | Not reproduced; `05-debloat.sh` refuses it |
| `sudo sysctl iogpu.wired_limit_mb=93388` | Lets the GPU use ~91 GB | `10-system.sh` + boot LaunchDaemon |
| [mac-ac-disablesleep](https://github.com/Younonggg/mac-ac-disablesleep) helper (`com.local.disablesleep-by-power-source`, built with the CLT SDK) | Keeps the Mac awake on AC power | Not needed: `pmset -a disablesleep 1` in `10-system.sh` does the same |
| Installed agent CLIs: Claude Code, Codex, Grok | Tools for working on the box | Optional; not part of the server |

Claude later added Find My, location, AirDrop Wi-Fi, the Wi-Fi menu agent, push (`apsd`) and asset downloads (`mobileassetd`) (`server/system/disabled-services.txt`, applied by `10-system.sh`). They are in the snapshot too.

**What you lose with this set:** Siri and Apple Intelligence, iCloud sync, App Store and Apple ID sign-in, Software Update notifications, Time Machine, AirPlay and Handoff, printing, Find My, crash reports and `log show`. None of it matters for a headless inference box in a cupboard; the owner explicitly wants no "just in case" services.

**Apply / preview / undo** (on the server, sudo, SIP off):

```sh
bash ~/mac-inference-server/server/install/05-debloat.sh --dry-run   # list
bash ~/mac-inference-server/server/install/05-debloat.sh             # apply, then reboot
bash ~/mac-inference-server/server/install/05-debloat.sh --undo      # re-enable all, then reboot
```

To keep one service, delete its line from `server/system/debloat/system.txt` or `user.txt`. To re-snapshot a server whose set has changed: `launchctl print-disabled system` and `launchctl print-disabled user/$(id -u)`, keeping the header comments.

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

The owner disabled `bluetoothd` by hand during the debloat. After that, `coreaudiod` grew by about **5 GB per hour**, reaching 46 GB and pushing the machine into swap.

**Cause:** coreaudiod loads Apple's Bluetooth audio HAL plugin, which reconnects to a `bluetoothd` XPC service in a tight loop when the daemon is missing. Every attempt leaks a string; we found 32 million of them.

**Fix:**

```sh
sudo launchctl enable system/com.apple.bluetoothd
sudo launchctl bootstrap system /System/Library/LaunchDaemons/com.apple.bluetoothd.plist
sudo defaults write /Library/Preferences/com.apple.Bluetooth ControllerPowerState -int 0   # radio off
```

`bluetoothd` costs about 31 MB with the radio off. The owner also tried to disable coreaudiod under the wrong label (`com.apple.coreaudiod` instead of `com.apple.audio.coreaudiod`), which did nothing; the debloat tool disabled `diagnosticd`, so `log show` is empty.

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
