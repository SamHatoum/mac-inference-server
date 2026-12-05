# macOS updates

**Before:**
- Run `drift.sh` and keep its output.
- Note `sysctl iogpu.wired_limit_mb`, `launchctl print-disabled system` and `pmset -g`.
- Make sure `ssh llm-lan` works. Tailscale and services restart with the reboot.

**Update** (needs the temporary sudo rule):

```sh
softwareupdate -l
sudo softwareupdate -i <label> --restart
```

FileVault is off, so the box reboots unattended.

**After:**
- Run `docs/09` verification: console = root, wired limit 93388 (the `com.local.gpu-wired-limit` daemon), all three `com.local.*` daemons running, `tailscale serve status`, and a real chat completion.
- Check that disabled services stayed disabled (`launchctl print-disabled system | grep -E 'findmy|locationd|apsd'`), and that **`bluetoothd` is enabled with the radio off**.
- Watch `coreaudiod` memory for a few minutes; it should stay flat.
- Check the oMLX release notes for macOS compatibility, and use the DMG asset built for the new macOS.
- Run `regress.py` on a few models. Metal or driver changes can change the speeds.
- If the update re-enabled Wi-Fi, Spotlight or other services, re-run `server/install/10-system.sh`.
