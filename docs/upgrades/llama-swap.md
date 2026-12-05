# Upgrade llama-swap (and rebuild the UI)

1. **Read the release notes** at github.com/mostlygeek/llama-swap/releases. Look for config schema changes: `groups`, `capabilities`, `metadata`, `useModelName`, `apiKeys`.
2. **On the server:**

   ```sh
   brew upgrade mostlygeek/llama-swap/llama-swap
   llama-swap --version
   llama-swap -config ~/inference/config.yaml -validate      # must pass before restarting
   pkill -u $USER -x llama-swap                              # launchd restarts the new binary
   ```

   If validation fails, fix `gen_config.py` in the repo, then run `laptop/push.sh 70-config`.
3. **Rebuild the web UI on the laptop.** This is required: the built UI must match the server's llama-swap version.

   ```sh
   llama-swap-ui/update.sh
   ```

   - The script clones the new tag, applies `upstream.patch` with `--3way`, runs llama-swap's type check and tests, builds, and deploys.
   - **If the patch doesn't apply,** the script stops and leaves the checkout. Resolve the conflicts there, regenerate the patch with `git -C <checkout> diff -- ui/src > llama-swap-ui/upstream.patch`, and run it again.
   - The previous UI keeps being served until a build succeeds.
   - Keep edits to llama-swap's own files to a minimum. New code goes in `src/**/ext/` files, which never conflict.
4. **Verify:**
   - `server/install/99-verify.sh`.
   - Hard-refresh `https://<host>/ui/`.
   - `node laptop/e2e/chatctl.mjs` and `dropdowns.mjs` (check that each tab lists the right models).
   - Check video and decide through `/upstream`.
5. **Roll back:** `brew install` the previous version. You can't `brew switch`; keep the old bottle, or `brew extract` it into a local tap. Then rerun `update.sh` so the UI matches.

The v278 → v279 dry run applied the patch cleanly.
