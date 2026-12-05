# Upgrade guides

Every upgrade follows the same loop:

1. **Check:**
   - `laptop/drift.sh` should be clean.
   - Note the current versions (`drift.sh` prints them).
   - Check disk space with `df -h /`.
2. **Back up:** keep the old binary, app or venv beside the new one, so rolling back is a rename.
3. **Unload:** `curl -H "Authorization: Bearer $K" 127.0.0.1:8000/unload` on the server, when nobody is mid-request.
4. **Upgrade** the one component.
5. **Verify:** run the regression named in the guide, and compare speeds with `docs/04-models-and-config.md`.
6. **Record:** update the version table in `docs/03-runtimes.md`, add a line to `CHANGELOG.md`, and commit.

**Ask the owner before upgrading a runtime.** Pinned versions exist because each one was tested together.

| Component | Guide |
|---|---|
| llama-swap (and the UI kit) | [llama-swap.md](llama-swap.md) |
| oMLX | [omlx.md](omlx.md) |
| Add, replace or remove a model | [models.md](models.md) |
| Find the best models for this machine (unattended, overnight) | [model-hunt.md](model-hunt.md) |
| mlx-serve, mflux | [media-runtimes.md](media-runtimes.md) |
| jev-style, W1, llama.cpp-jev | [decision-models.md](decision-models.md) |
| Caddy, Tailscale | [caddy-tailscale.md](caddy-tailscale.md) |
| macOS | [macos.md](macos.md) |
