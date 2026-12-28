#!/bin/sh
# Starts Need for Kassie on Linux and macOS:  sh run.sh      (options: sh run.sh --help)
# Finds Node.js 20+ (preferring bundled ./.node/bin, bootstrapping portable Node.js 24 LTS if missing);
# launch.mjs does the rest. --pause keeps a double-clicked terminal open on an error.
cd "$(dirname "$0")" || exit 1
pause=
if [ "${1:-}" = --pause ]; then pause=1; shift; fi
stop() {
  if [ -n "$pause" ]; then printf '\nPress Enter to close.'; read -r _; fi
  exit 1
}

node_major() {
  v=$("$1" -v 2>/dev/null) || return 1
  v=${v#v}
  v=${v%%.*}
  case "$v" in ''|*[!0-9]*) return 1 ;; esac
  printf '%s\n' "$v"
}

try_node_dir() {
  if [ -n "$1" ] && [ -x "$1/node" ]; then
    m=$(node_major "$1/node" || echo 0)
    if [ "$m" -ge 20 ]; then
      PATH="$1:$PATH"
      export PATH
      return 0
    fi
  fi
  return 1
}

find_node() {
  # Prefer portable Node bundled alongside the game or in the standard user install folder.
  try_node_dir "$PWD/.node/bin" && return 0
  try_node_dir "${XDG_DATA_HOME:-$HOME/.local/share}/need-for-kassie/.node/bin" && return 0
  try_node_dir "$HOME/.local/share/need-for-kassie/.node/bin" && return 0

  if [ "${NFK_SKIP_SYSTEM_NODE:-}" = 1 ]; then return 1; fi

  # Existing node on PATH (must be v20+).
  cur=$(command -v node 2>/dev/null || true)
  if [ -n "$cur" ] && [ -x "$cur" ]; then
    m=$(node_major "$cur" || echo 0)
    if [ "$m" -ge 20 ]; then return 0; fi
  fi

  # A start from the desktop often lacks the terminal's PATH, so look where Node is usually installed.
  for dir in "$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin"; do
    try_node_dir "$dir" && return 0
  done
  best_dir=
  best_maj=0
  for dir in "$HOME"/.nvm/versions/node/*/bin; do
    if [ -x "$dir/node" ]; then
      m=$(node_major "$dir/node" || echo 0)
      if [ "$m" -ge 20 ] && [ "$m" -gt "$best_maj" ]; then
        best_dir=$dir
        best_maj=$m
      fi
    fi
  done
  if [ -n "$best_dir" ]; then
    PATH="$best_dir:$PATH"
    export PATH
    return 0
  fi
  return 1
}

is_offline() {
  case "${KASSIE_OFFLINE:-}" in 1|true|TRUE|yes|YES|on|ON) return 0 ;; esac
  for arg in "$@"; do
    if [ "$arg" = --offline ]; then return 0; fi
  done
  return 1
}

sha256_file() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{ print tolower($1) }'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{ print tolower($1) }'
  elif command -v openssl >/dev/null 2>&1; then
    openssl dgst -sha256 "$1" | awk '{ print tolower($NF) }'
  else
    return 1
  fi
}

fetch_file() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL -H "User-Agent: need-for-kassie-launcher" "$1" -o "$2"
  elif command -v wget >/dev/null 2>&1; then
    wget -q -U "need-for-kassie-launcher" -O "$2" "$1"
  else
    return 1
  fi
}

bootstrap_node() {
  case "$(uname -s)" in
    Linux) n_os=linux ;;
    Darwin) n_os=darwin ;;
    *) return 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) n_arch=x64 ;;
    aarch64|arm64) n_arch=arm64 ;;
    *) return 1 ;;
  esac
  if [ -w "$PWD" ]; then
    n_dest="$PWD/.node"
  else
    n_dest="${XDG_DATA_HOME:-$HOME/.local/share}/need-for-kassie/.node"
  fi
  n_base="${NFK_NODE_DIST_URL:-https://nodejs.org/dist/latest-v24.x}"
  n_tmp=$(mktemp -d "${TMPDIR:-/tmp}/nfk-node.XXXXXX") || return 1
  echo "Node.js 20+ not found. Downloading portable Node.js 24 LTS into $n_dest (no sudo needed)..." >&2
  if ! fetch_file "$n_base/SHASUMS256.txt" "$n_tmp/SHASUMS256.txt"; then
    rm -rf "$n_tmp"
    return 1
  fi
  n_suf="-${n_os}-${n_arch}.tar.gz"
  n_entry=$(awk -v suf="$n_suf" '$2 ~ /^node-v24\./ && length($2) >= length(suf) && substr($2, length($2) - length(suf) + 1) == suf { print tolower($1) " " $2; exit }' "$n_tmp/SHASUMS256.txt")
  if [ -z "$n_entry" ]; then
    rm -rf "$n_tmp"
    return 1
  fi
  n_sha=${n_entry%% *}
  n_file=${n_entry#* }
  if ! fetch_file "$n_base/$n_file" "$n_tmp/$n_file"; then
    rm -rf "$n_tmp"
    return 1
  fi
  n_actual=$(sha256_file "$n_tmp/$n_file" || true)
  if [ -z "$n_actual" ] || [ "$n_actual" != "$n_sha" ]; then
    echo "Node.js download checksum verification failed." >&2
    rm -rf "$n_tmp"
    return 1
  fi
  mkdir -p "$n_tmp/extract"
  if ! tar -xzf "$n_tmp/$n_file" -C "$n_tmp/extract"; then
    rm -rf "$n_tmp"
    return 1
  fi
  n_src=
  for d in "$n_tmp/extract"/*; do
    if [ -x "$d/bin/node" ]; then n_src=$d; break; fi
  done
  if [ -z "$n_src" ]; then
    rm -rf "$n_tmp"
    return 1
  fi
  mkdir -p "$(dirname "$n_dest")"
  rm -rf "$n_dest.new"
  mkdir -p "$n_dest.new"
  (cd "$n_src" && tar -cf - .) | (cd "$n_dest.new" && tar -xf -) || { rm -rf "$n_dest.new" "$n_tmp"; return 1; }
  rm -rf "$n_dest"
  mv "$n_dest.new" "$n_dest"
  rm -rf "$n_tmp"
  if [ "$n_os" = darwin ] && command -v xattr >/dev/null 2>&1; then
    xattr -dr com.apple.quarantine "$n_dest" 2>/dev/null || true
  fi
  try_node_dir "$n_dest/bin"
}

if ! find_node; then
  if ! is_offline "$@"; then
    bootstrap_node || true
  fi
fi

if ! find_node; then
  echo 'Need for Kassie needs Node.js 24 or newer. Get it from https://nodejs.org/ and start again.' >&2
  stop
fi

if [ -z "$pause" ]; then exec node launch.mjs "$@"; fi
node launch.mjs "$@" || stop
