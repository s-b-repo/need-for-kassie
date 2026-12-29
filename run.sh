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

is_valid_sha256() {
  case "$1" in
    *[!0-9a-f]*) return 1 ;;
  esac
  [ "${#1}" -eq 64 ]
}

extract_loopback_origin() {
  case "$1" in
    http://127.0.0.1:*)
      rest=${1#http://127.0.0.1:}
      port=${rest%%/*}
      case "$port" in ''|*[!0-9]*) return 1 ;; esac
      if [ "$port" -ge 1 ] && [ "$port" -le 65535 ]; then
        printf 'http://127.0.0.1:%s\n' "$port"
        return 0
      fi
      ;;
  esac
  return 1
}

validate_node_url() {
  u=$1
  case "$u" in
    ''|*[[:space:]]*|*\\*) return 1 ;;
  esac
  if printf '%s' "$u" | LC_ALL=C grep -q '[^!-~]'; then
    return 1
  fi
  path_part=${u%%\?*}
  path_part=${path_part%%\#*}
  case "$path_part" in
    */../*|*/..) return 1 ;;
  esac
  case "$u" in
    https://nodejs.org/dist/*) return 0 ;;
  esac
  lb=$(extract_loopback_origin "${NFK_NODE_DIST_URL:-}" || true)
  if [ -n "$lb" ]; then
    case "$u" in
      "$lb"/*) return 0 ;;
    esac
  fi
  return 1
}

fetch_file() {
  url=$1
  dest=$2
  if ! validate_node_url "$url"; then
    echo "Refusing disallowed or non-HTTPS Node.js URL: $url" >&2
    return 1
  fi
  case "$url" in
    https://*)
      if command -v curl >/dev/null 2>&1; then
        curl -fsSL --proto =https --proto-redir =https --tlsv1.2 --retry 3 --retry-delay 1 --connect-timeout 15 \
          -H "User-Agent: need-for-kassie-launcher" "$url" -o "$dest"
      elif command -v wget >/dev/null 2>&1; then
        wget -q --https-only --secure-protocol=TLSv1_2 --tries=3 --timeout=15 \
          -U "need-for-kassie-launcher" -O "$dest" "$url"
      else
        return 1
      fi
      ;;
    http://127.0.0.1:*)
      if command -v curl >/dev/null 2>&1; then
        curl -fsSL --proto =http --proto-redir =http --retry 3 --retry-delay 1 --connect-timeout 15 \
          -H "User-Agent: need-for-kassie-launcher" "$url" -o "$dest"
      elif command -v wget >/dev/null 2>&1; then
        wget -q --tries=3 --timeout=15 -U "need-for-kassie-launcher" -O "$dest" "$url"
      else
        return 1
      fi
      ;;
    *)
      return 1
      ;;
  esac
}

validate_tar_archive() {
  arc=$1
  tmp=$2
  tar -tzf "$arc" > "$tmp/.list" || return 1
  tar -tvzf "$arc" > "$tmp/.verb" || return 1
  awk '
    function norm_path(p,   n, a, i, out) {
      gsub(/^\.\//, "", p)
      gsub(/\/+$/, "", p)
      if (p == "" || p == ".") return "."
      n = split(p, a, "/")
      out = ""
      for (i = 1; i <= n; i++) {
        if (a[i] == "" || a[i] == ".") continue
        if (a[i] == "..") return "__BAD__"
        out = (out == "" ? a[i] : out "/" a[i])
      }
      return (out == "" ? "." : out)
    }
    function check_entry_path(p) {
      if (p == "" || substr(p, 1, 1) == "/" || index(p, "\\") > 0 || p ~ /^[A-Za-z]:/) return 0
      return norm_path(p) != "__BAD__"
    }
    function check_rel_target(entry_p, target,   np, n, parts, depth, m, tparts, i) {
      if (target == "" || substr(target, 1, 1) == "/" || index(target, "\\") > 0 || target ~ /^[A-Za-z]:/) return 0
      np = norm_path(entry_p)
      if (np == "__BAD__") return 0
      depth = 0
      if (np != ".") { n = split(np, parts, "/"); depth = n - 1 }
      m = split(target, tparts, "/")
      for (i = 1; i <= m; i++) {
        if (tparts[i] == "" || tparts[i] == ".") continue
        if (tparts[i] == "..") { depth--; if (depth < 0) return 0 } else depth++
      }
      return 1
    }
    FNR == NR {
      if (!check_entry_path($0)) { bad = 1; exit 1 }
      raw[NR] = $0; norm[NR] = norm_path($0); count = NR; next
    }
    {
      if (FNR > count) { bad = 1; exit 1 }
      mode = substr($0, 1, 1)
      if (mode == "b" || mode == "c" || mode == "p" || mode == "s") { bad = 1; exit 1 }
      p = raw[FNR]; np = norm[FNR]
      if (mode == "l") {
        sep = p " -> "; idx = index($0, sep)
        if (idx == 0 || !check_rel_target(p, substr($0, idx + length(sep)))) { bad = 1; exit 1 }
        symlinks[np] = 1
      } else if (mode == "h") {
        sep = p " link to "; idx = index($0, sep)
        if (idx == 0 || !check_entry_path(substr($0, idx + length(sep)))) { bad = 1; exit 1 }
      }
    }
    END {
      if (bad || count == 0) exit 1
      for (i = 1; i <= count; i++) {
        np = norm[i]; if (np == ".") continue
        n = split(np, parts, "/"); prefix = ""
        for (j = 1; j < n; j++) {
          prefix = (prefix == "" ? parts[j] : prefix "/" parts[j])
          if (prefix in symlinks) exit 1
        }
      }
    }
  ' "$tmp/.list" "$tmp/.verb"
  rc=$?
  rm -f "$tmp/.list" "$tmp/.verb"
  return "$rc"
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
  n_base=${n_base%/}
  old_umask=$(umask)
  umask 077
  n_tmp=$(mktemp -d "${TMPDIR:-/tmp}/nfk-node.XXXXXX") || { umask "$old_umask"; return 1; }
  chmod 700 "$n_tmp" 2>/dev/null || true
  trap 'rm -rf "$n_tmp"' EXIT INT TERM
  n_fail() {
    rm -rf "$n_tmp"
    trap - EXIT INT TERM
    umask "$old_umask"
    return 1
  }
  echo "Node.js 20+ not found. Downloading portable Node.js 24 LTS into $n_dest (no sudo needed)..." >&2
  if ! fetch_file "$n_base/SHASUMS256.txt" "$n_tmp/SHASUMS256.txt"; then
    n_fail; return 1
  fi
  n_suf="-${n_os}-${n_arch}.tar.gz"
  n_entry=$(awk -v suf="$n_suf" '$2 ~ /^node-v24\.[0-9]+\.[0-9]+/ && length($2) >= length(suf) && substr($2, length($2) - length(suf) + 1) == suf { print tolower($1) " " $2; exit }' "$n_tmp/SHASUMS256.txt")
  if [ -z "$n_entry" ]; then
    n_fail; return 1
  fi
  n_sha=${n_entry%% *}
  n_file=${n_entry#* }
  if ! is_valid_sha256 "$n_sha"; then
    n_fail; return 1
  fi
  case "$n_file" in
    */*|*\\*|*..*|*[[:space:]]*) n_fail; return 1 ;;
  esac
  if ! fetch_file "$n_base/$n_file" "$n_tmp/$n_file"; then
    n_fail; return 1
  fi
  n_actual=$(sha256_file "$n_tmp/$n_file" || true)
  if [ -z "$n_actual" ] || [ "$n_actual" != "$n_sha" ]; then
    echo "Node.js download checksum verification failed." >&2
    n_fail; return 1
  fi
  if ! validate_tar_archive "$n_tmp/$n_file" "$n_tmp"; then
    echo "Refusing unsafe Node.js archive (path traversal or escaping symlink)." >&2
    n_fail; return 1
  fi
  mkdir -p "$n_tmp/extract"
  if ! tar -xzf "$n_tmp/$n_file" -C "$n_tmp/extract"; then
    n_fail; return 1
  fi
  n_src=
  for d in "$n_tmp/extract"/*; do
    if [ -x "$d/bin/node" ]; then n_src=$d; break; fi
  done
  if [ -z "$n_src" ]; then
    n_fail; return 1
  fi
  mkdir -p "$(dirname "$n_dest")"
  rm -rf "$n_dest.new"
  mkdir -p "$n_dest.new"
  (cd "$n_src" && tar -cf - .) | (cd "$n_dest.new" && tar -xf -) || { rm -rf "$n_dest.new"; n_fail; return 1; }
  rm -rf "$n_dest"
  mv "$n_dest.new" "$n_dest"
  rm -rf "$n_tmp"
  trap - EXIT INT TERM
  umask "$old_umask"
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
