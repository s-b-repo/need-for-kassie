#!/bin/sh
# Starts the desktop game window. Options: --fullscreen, --software (no GPU),
# --browser (open in the default browser instead), --no-open (service only, prints the local URL).
set -eu
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  echo 'Install Node.js 24 with OpenSSL 3.5+ to play.' >&2
  exit 1
fi
for arg in "$@"; do
  case "$arg" in
    --no-open) exec node play.mjs --no-open ;;
    --browser) exec node play.mjs ;;
  esac
done
shell=desktop/node_modules/electron/dist/electron
if [ -x "$shell" ]; then
  exec "$shell" desktop "$@"
elif command -v electron >/dev/null; then
  exec electron desktop "$@"
fi
echo 'Desktop runtime missing. Run: (cd desktop && npm ci --no-bin-links && node node_modules/electron/install.js)' >&2
echo 'Opening a standalone app window with the system browser engine instead.' >&2
exec node play.mjs --window
