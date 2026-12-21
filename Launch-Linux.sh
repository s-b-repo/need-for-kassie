#!/bin/sh
# Linux launcher for Need for Kassie (wraps Play.sh and checks for map pack).
set -eu
cd "$(dirname "$0")"
if [ ! -f "public/map/tiles.pack" ]; then
  echo "Map pack missing. Run: sh tools/get-map.sh" >&2
fi
exec sh ./Play.sh "$@"
