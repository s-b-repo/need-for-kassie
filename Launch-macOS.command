#!/bin/sh
# Double-clickable macOS launcher for Need for Kassie.
# Options: --fullscreen, --software, --browser, --no-open
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 24 with OpenSSL 3.5+ to play (brew install node or https://nodejs.org/)." >&2
  exit 1
fi
if [ ! -f "public/map/tiles.pack" ]; then
  echo "Map pack missing. Downloading via tools/get-map.sh..."
  sh tools/get-map.sh || echo "Download tiles.pack manually from GitHub Releases if offline." >&2
fi
for arg in "$@"; do
  case "$arg" in
    --no-open) exec node play.mjs --no-open ;;
    --browser) exec node play.mjs ;;
  esac
done
mac_bin="desktop/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
if [ -x "$mac_bin" ]; then
  exec "$mac_bin" desktop "$@"
fi
exec node play.mjs --window
