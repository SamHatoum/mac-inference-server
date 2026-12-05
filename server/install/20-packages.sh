#!/usr/bin/env bash
# Runtimes. No Node, no ffmpeg, no Xcode.app on the server (keep it lean); Command Line Tools are enough.
source "$(dirname "$0")/common.sh"

log "Homebrew packages"
$BREW tap mostlygeek/llama-swap
$BREW tap ddalcu/mlx-serve https://github.com/ddalcu/mlx-serve
$BREW install mostlygeek/llama-swap/llama-swap caddy tailscale uv ddalcu/mlx-serve/mlx-serve
$BREW link mlx-serve 2>/dev/null || true     # the tap did not link the binary on first install
llama-swap --version; caddy version; mlx-serve --version 2>&1 | head -1; uv --version

log "oMLX $OMLX_VERSION (signed app from GitHub; provides the omlx CLI used for every worker)"
if [[ "$(defaults read /Applications/oMLX.app/Contents/Info.plist CFBundleShortVersionString 2>/dev/null)" != "$OMLX_VERSION" ]]; then
  D="$I/omlx-$OMLX_VERSION"; mkdir -p "$D"
  curl -fL -o "$D/$OMLX_DMG" "https://github.com/jundot/omlx/releases/download/v$OMLX_VERSION/$OMLX_DMG"
  M=$(hdiutil attach -nobrowse -readonly "$D/$OMLX_DMG" | awk -F'\t' '/Volumes/{print $NF}')
  team=$(codesign -dv "$M/oMLX.app" 2>&1 | awk -F= '/TeamIdentifier/{print $2}')
  codesign --verify --deep --strict "$M/oMLX.app"
  [[ "$team" == "$OMLX_TEAM_ID" ]] || { hdiutil detach -quiet "$M"; echo "unexpected signing team $team"; exit 1; }
  [[ -d /Applications/oMLX.app ]] && mv /Applications/oMLX.app "$I/oMLX-previous.app.bak"
  ditto "$M/oMLX.app" /Applications/oMLX.app
  hdiutil detach -quiet "$M"
fi
# The CLI wrapper the oMLX app normally installs from its menu; written here because the server is headless.
mkdir -p "$HOME/.omlx/bin"
cp "$SERVER_DIR/omlx/omlx-wrapper.sh" "$HOME/.omlx/bin/omlx"; chmod 755 "$HOME/.omlx/bin/omlx"
"$HOME/.omlx/bin/omlx" --version | tail -1
# Do not let the oMLX desktop app start at login or run its own server: llama-swap owns the workers.
