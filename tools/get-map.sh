#!/bin/sh
# Downloads and checks the map tiles. The work is done by get-map.mjs, the same on every system.
set -eu
cd "$(dirname "$0")/.."
exec node tools/get-map.mjs
