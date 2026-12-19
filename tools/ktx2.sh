#!/bin/sh
# GPU-compressed copies of the game's static texture atlases: KTX2 files holding BC7 blocks and
# their mipmaps, which every desktop GPU reads (EXT_texture_compression_bptc). The game loads
# name.ktx2 when the GPU has BC7 (public/textures.js reads the file itself) and name.webp otherwise.
# Decoded, the five atlases take about 35 MB of video memory as RGBA; as BC7, a quarter of that.
#
# Why BC7 made here and not Basis transcoded in the browser: three's Basis transcoder is an Emscripten
# build that evaluates strings as JavaScript, which the game's Content-Security-Policy forbids (it
# allows WebAssembly, not eval). So each atlas is encoded to UASTC and transcoded to BC7 here, once.
# No Zstandard: the files travel gzipped over loopback (play.mjs).
#
#   sh tools/ktx2.sh [path to KTX-Software's bin folder]
#
# Needs KTX-Software 4.4 (github.com/KhronosGroup/KTX-Software, Apache-2.0); on this machine it is
# unpacked in /home/kali/ktx. Its `ktx create` does the work: the old toktx in the 4.4.2 Linux build
# refuses --encode and --uastc. Rerun after any of the .webp atlases changes.
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
bin=${1:-$(ls -d /home/kali/ktx/*/bin 2>/dev/null | head -1)}
export LD_LIBRARY_PATH="$bin/../lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# name, colour transfer, wrap mode for the mipmaps (the atlases have no alpha)
for spec in facade-bays:srgb:clamp facade-glow:srgb:clamp neon-signs:srgb:clamp neon-glow:srgb:clamp neon-tar:linear:wrap; do
  name=${spec%%:*}; rest=${spec#*:}; tf=${rest%%:*}; wrap=${rest#*:}
  if [ "$tf" = srgb ]; then format=R8G8B8_SRGB; else format=R8G8B8_UNORM; fi
  magick "$here/public/assets/$name.webp" "PNG24:$work/$name.png"
  # Images are stored top row first and three flips them on upload; compressed textures are never
  # flipped, so they are written bottom row first and the shaders' texture coordinates stay as they are.
  "$bin/ktx" create --format "$format" --assign-tf "$tf" --encode uastc --uastc-quality 2 \
    --generate-mipmap --mipmap-wrap "$wrap" --convert-texcoord-origin bottom-left \
    "$work/$name.png" "$work/$name.uastc.ktx2"
  "$bin/ktx" transcode --target bc7 "$work/$name.uastc.ktx2" "$here/public/assets/$name.ktx2"
  echo "$name.ktx2 $(wc -c < "$here/public/assets/$name.ktx2") bytes"
done
