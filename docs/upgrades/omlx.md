# Upgrade oMLX

oMLX is a signed app from GitHub. It isn't a Homebrew formula on this box; that would need full Xcode for custom kernels. The workers run the CLI inside the app through `~/.omlx/bin/omlx`.

1. **Read the release notes** at github.com/jundot/omlx/releases. Look for:
   - new or renamed settings in `model_settings.json` / `settings.json`;
   - model types now supported, which may make a model eligible for ANE prefill;
   - the minimum macOS version, and the right DMG asset for your macOS.
2. **Set the new version** (`OMLX_VERSION` and `OMLX_DMG`) in `server/config.env`.
3. **Unload all models:**

   ```sh
   curl -H "Authorization: Bearer $(cat ~/inference/api-key)" 127.0.0.1:8000/unload
   ```

4. **Install:** run `bash server/install/20-packages.sh`. It downloads the DMG and **verifies the code signature and team ID `PSK5Q5T46L`**, refusing anything else. It moves the old app to `~/inference/oMLX-previous.app.bak` and installs the new one with `ditto`.

   By hand, that is: `hdiutil attach`, then `codesign --verify --deep --strict`, then check the team with `codesign -dv`, then `ditto`.
5. **Verify:**

   ```sh
   ~/.omlx/bin/omlx --version
   python3 ~/inference/gen_config.py && llama-swap -config ~/inference/config.yaml -validate && pkill -u $USER -x llama-swap
   python3 ~/inference/regress.py <all chat ids>          # see docs/09; every model must say OK
   ```

   - Check that ANE is still engaged on the qwen3_5 models: their load log mentions the ANE layers.
   - If a new version adds ANE support for more model types, enable it for them in `_EXTRA`. The owner wants ANE on everywhere it's possible.
6. **Roll back:** move the `.bak` app back to `/Applications/oMLX.app`, then restart llama-swap.

**History:** 0.8.5.dev1 → 0.8.5 on 2026-12-04 added Qwen4 and sped up Qwen3.6 (95 → 106), Qwen3.8 27B (25 → 30), Inkling (44 → 52), Flint (82 → 95) and Kimi (82 → 91 tok/s). All 19 oMLX models passed.
