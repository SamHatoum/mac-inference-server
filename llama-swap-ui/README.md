# llama-swap UI extension kit: placeholder

The kit is being finished in another working copy and **will be moved in here**: `src/`, `upstream.patch`, `update.sh` and its own README.

Everything in this repo assumes it lives at `llama-swap-ui/`, with:

| Path | What |
|---|---|
| `src/` | New files only, copied into llama-swap's `ui/src/` at build time (`**/ext/**`, so upgrades never conflict) |
| `upstream.patch` | The few edits to llama-swap's own files (tab list, Chat controls hook, sidebar, model selector, routes) |
| `update.sh` | Run on the **laptop** (the server has no Node). It reads the server's llama-swap version, clones that tag, copies `src/`, `git apply --3way upstream.patch`, `npm ci`, svelte-check, vitest and build, then rsyncs to `~/inference/ui-ext` |

The UI uses one pattern on every playground tab: model picker, workspace, and a **Controls side panel** with that model type's fine controls. The panel is a column on wide screens and an overlay on phones. See `docs/08-web-ui.md`.
