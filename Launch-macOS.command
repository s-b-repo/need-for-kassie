#!/bin/sh
# Double-click to play on macOS. The same as run.sh.
exec sh "$(dirname "$0")/run.sh" --pause "$@"
