#!/bin/sh
# Starts Need for Kassie on Linux and macOS:  sh run.sh      (options: sh run.sh --help)
# This only finds Node.js; launch.mjs does the rest. --pause keeps a double-clicked terminal open on an error.
cd "$(dirname "$0")" || exit 1
pause=
if [ "${1:-}" = --pause ]; then pause=1; shift; fi
stop() {
  if [ -n "$pause" ]; then printf '\nPress Enter to close.'; read -r _; fi
  exit 1
}
# A start from the desktop often lacks the terminal's PATH, so look where Node is usually installed.
if ! command -v node >/dev/null 2>&1; then
  for dir in "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME"/.nvm/versions/node/*/bin; do
    if [ -x "$dir/node" ]; then PATH="$dir:$PATH"; export PATH; fi
  done
fi
if ! command -v node >/dev/null 2>&1; then
  echo 'Need for Kassie needs Node.js 24 or newer. Get it from https://nodejs.org/ and start again.' >&2
  stop
fi
if [ -z "$pause" ]; then exec node launch.mjs "$@"; fi
node launch.mjs "$@" || stop
