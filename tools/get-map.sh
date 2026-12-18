#!/bin/sh
# Downloads the map tiles (public/map/tiles.pack, about 150 MB, too big for git) from this repository's
# GitHub Release for the map pack in public/map/index.json, and checks it against public/map/tiles.pack.sha256.
#
#   sh tools/get-map.sh
#
# Run it once after cloning, and again after pulling a new map pack. The map data is © OpenStreetMap
# contributors and others, under the Open Database Licence; see the credits in README.md.
set -eu
cd "$(dirname "$0")/.."
REPO=${NEED_FOR_KASSIE_REPO:-s-b-repo/need-for-kassie}
stamp=$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync("public/map/index.json", "utf8")).stamp)')
want=$(cut -d ' ' -f 1 public/map/tiles.pack.sha256)
out=public/map/tiles.pack

if [ -f "$out" ] && [ "$(sha256sum "$out" | cut -d ' ' -f 1)" = "$want" ]; then
  echo "The map tiles for pack $stamp are already here."
  exit 0
fi
url="https://github.com/$REPO/releases/download/map-$stamp/tiles.pack"
echo "Downloading the map tiles for pack $stamp from $url"
curl -fL --retry 3 --progress-bar -o "$out.part" "$url"
got=$(sha256sum "$out.part" | cut -d ' ' -f 1)
if [ "$got" != "$want" ]; then
  rm -f "$out.part"
  echo "The download does not match public/map/tiles.pack.sha256 ($got, expected $want)." >&2
  exit 1
fi
mv "$out.part" "$out"
echo "Map tiles ready: $out"
