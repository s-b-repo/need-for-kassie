#!/bin/sh
# Instant installer & updater for Need for Kassie (Linux & macOS).
#   curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
# Options: --dir <path>  --version <tag>  --no-launch  --portable  --allow-unverified  --dry-run  --help
set -eu
umask 077

REPO="${NFK_REPO:-s-b-repo/need-for-kassie}"
API_BASE="${NFK_API_BASE:-https://api.github.com/repos/$REPO}"
NODE_DIST_URL="${NFK_NODE_DIST_URL:-https://nodejs.org/dist/latest-v24.x}"
INSTALL_DIR="${NFK_DIR:-$HOME/.local/share/need-for-kassie}"
REQ_VERSION="${NFK_VERSION:-}"
NO_LAUNCH=0
FORCE_PORTABLE=0
DRY_RUN=0
ALLOW_UNVERIFIED=0

case "${NFK_NO_LAUNCH:-}" in 1|true|TRUE|yes|YES|on|ON) NO_LAUNCH=1 ;; esac
case "${NFK_PORTABLE:-}" in 1|true|TRUE|yes|YES|on|ON) FORCE_PORTABLE=1 ;; esac
case "${NFK_DRY_RUN:-}" in 1|true|TRUE|yes|YES|on|ON) DRY_RUN=1 ;; esac
case "${NFK_ALLOW_UNVERIFIED:-}" in 1|true|TRUE|yes|YES|on|ON) ALLOW_UNVERIFIED=1 ;; esac

usage() {
  cat <<'EOF'
Need for Kassie — Instant Installer (Linux & macOS)

Usage:
  curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
  sh install.sh [options]

Options:
  --dir <path>         Install or update into this folder (default: ~/.local/share/need-for-kassie)
  --version <tag>      Install a specific release tag (e.g. v0.10.0) instead of latest
  --no-launch          Install or update without starting the game afterwards
  --portable           Use the portable-all-os archive instead of the native desktop build
  --allow-unverified   Allow installing if release SHA256SUMS*.txt is missing (never bypasses mismatch)
  --dry-run            Print detected system, release asset, and plan without modifying disk
  --help, -h           Show this help message

Environment variables:
  NFK_DIR, NFK_VERSION, NFK_NO_LAUNCH, NFK_PORTABLE, NFK_ALLOW_UNVERIFIED

Downloads enforce HTTPS + TLS 1.2+, an origin allowlist, fail-closed SHA-256 verification,
and archive path-traversal / symlink-escape checks. User saves, map tiles, and bundled
Node.js 24 LTS are preserved across updates.
EOF
}

say() { printf '%s\n' "$*" >&2; }
die() { printf 'Error: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --dir)
      [ $# -ge 2 ] || die "--dir requires a path"
      INSTALL_DIR=$2
      shift 2
      ;;
    --dir=*)
      INSTALL_DIR=${1#--dir=}
      shift
      ;;
    --version)
      [ $# -ge 2 ] || die "--version requires a release tag"
      REQ_VERSION=$2
      shift 2
      ;;
    --version=*)
      REQ_VERSION=${1#--version=}
      shift
      ;;
    --no-launch)
      NO_LAUNCH=1
      shift
      ;;
    --portable)
      FORCE_PORTABLE=1
      shift
      ;;
    --allow-unverified)
      ALLOW_UNVERIFIED=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    --)
      shift
      break
      ;;
    *)
      die "Unknown option: $1 (run with --help)"
      ;;
  esac
done

case "$INSTALL_DIR" in
  '~') INSTALL_DIR=$HOME ;;
  '~/'*) INSTALL_DIR="$HOME/${INSTALL_DIR#\~/}" ;;
esac
case "$INSTALL_DIR" in
  /*) ;;
  *) INSTALL_DIR="$(pwd)/$INSTALL_DIR" ;;
esac

if [ -n "$REQ_VERSION" ]; then
  case "$REQ_VERSION" in
    v*) ;;
    *) REQ_VERSION="v$REQ_VERSION" ;;
  esac
  case "$REQ_VERSION" in
    *[!A-Za-z0-9._-]*|*..* ) die "Invalid release version tag: $REQ_VERSION" ;;
  esac
fi

API_BASE=${API_BASE%/}
NODE_DIST_URL=${NODE_DIST_URL%/}

extract_loopback_origin() {
  case "$1" in
    http://127.0.0.1:*)
      rest=${1#http://127.0.0.1:}
      port=${rest%%/*}
      case "$port" in
        ''|*[!0-9]*) return 1 ;;
      esac
      if [ "$port" -ge 1 ] && [ "$port" -le 65535 ]; then
        printf 'http://127.0.0.1:%s\n' "$port"
        return 0
      fi
      ;;
  esac
  return 1
}

LOOPBACK_API_ORIGIN=$(extract_loopback_origin "${NFK_API_BASE:-}" || true)
LOOPBACK_NODE_ORIGIN=$(extract_loopback_origin "${NFK_NODE_DIST_URL:-}" || true)

validate_url() {
  u=$1
  case "$u" in
    ''|*[[:space:]]*|*\\*) return 1 ;;
  esac
  # Reject control chars (anything outside printable ASCII 0x21..0x7E)
  if printf '%s' "$u" | LC_ALL=C grep -q '[^!-~]'; then
    return 1
  fi
  path_part=${u%%\?*}
  path_part=${path_part%%\#*}
  case "$path_part" in
    */../*|*/..) return 1 ;;
  esac
  case "$u" in
    https://api.github.com/repos/s-b-repo/need-for-kassie/*|\
    https://github.com/s-b-repo/need-for-kassie/releases/download/*|\
    https://objects.githubusercontent.com/*|\
    https://nodejs.org/dist/*)
      return 0
      ;;
  esac
  if [ -n "$LOOPBACK_API_ORIGIN" ]; then
    case "$u" in
      "$LOOPBACK_API_ORIGIN"/*) return 0 ;;
    esac
  fi
  if [ -n "$LOOPBACK_NODE_ORIGIN" ]; then
    case "$u" in
      "$LOOPBACK_NODE_ORIGIN"/*) return 0 ;;
    esac
  fi
  return 1
}

RAW_OS="${NFK_TEST_OS:-$(uname -s)}"
RAW_ARCH="${NFK_TEST_ARCH:-$(uname -m)}"
case "$RAW_OS" in
  Linux) OS=linux ;;
  Darwin) OS=darwin ;;
  *) OS=other ;;
esac
case "$RAW_ARCH" in
  x86_64|amd64) ARCH=x64 ;;
  aarch64|arm64) ARCH=arm64 ;;
  *) ARCH=other ;;
esac

if [ "$FORCE_PORTABLE" -eq 1 ]; then
  PREFERRED_SUFFIX="portable-all-os.zip"
elif [ "$OS" = linux ] && [ "$ARCH" = x64 ]; then
  PREFERRED_SUFFIX="linux-x64.tar.gz"
elif [ "$OS" = darwin ] && [ "$ARCH" = arm64 ]; then
  PREFERRED_SUFFIX="mac-arm64.zip"
else
  PREFERRED_SUFFIX="portable-all-os.zip"
fi

if command -v curl >/dev/null 2>&1; then
  DOWNLOADER=curl
elif command -v wget >/dev/null 2>&1; then
  DOWNLOADER=wget
else
  die "Neither curl nor wget is installed. Install one and run this installer again."
fi

fetch_url() {
  url=$1
  dest=$2
  accept=${3:-}
  validate_url "$url" || die "Refusing disallowed or non-HTTPS URL: $url"
  case "$url" in
    https://*)
      if [ "$DOWNLOADER" = curl ]; then
        if [ -n "$accept" ]; then
          curl -fsSL --proto =https --proto-redir =https --tlsv1.2 --retry 3 --retry-delay 1 --connect-timeout 15 \
            -H "User-Agent: need-for-kassie-installer" -H "Accept: $accept" "$url" -o "$dest"
        else
          curl -fsSL --proto =https --proto-redir =https --tlsv1.2 --retry 3 --retry-delay 1 --connect-timeout 15 \
            -H "User-Agent: need-for-kassie-installer" "$url" -o "$dest"
        fi
      else
        if [ -n "$accept" ]; then
          wget -q --https-only --secure-protocol=TLSv1_2 --tries=3 --timeout=15 \
            -U "need-for-kassie-installer" --header="Accept: $accept" -O "$dest" "$url"
        else
          wget -q --https-only --secure-protocol=TLSv1_2 --tries=3 --timeout=15 \
            -U "need-for-kassie-installer" -O "$dest" "$url"
        fi
      fi
      ;;
    http://127.0.0.1:*)
      if [ "$DOWNLOADER" = curl ]; then
        if [ -n "$accept" ]; then
          curl -fsSL --proto =http --proto-redir =http --retry 3 --retry-delay 1 --connect-timeout 15 \
            -H "User-Agent: need-for-kassie-installer" -H "Accept: $accept" "$url" -o "$dest"
        else
          curl -fsSL --proto =http --proto-redir =http --retry 3 --retry-delay 1 --connect-timeout 15 \
            -H "User-Agent: need-for-kassie-installer" "$url" -o "$dest"
        fi
      else
        if [ -n "$accept" ]; then
          wget -q --tries=3 --timeout=15 \
            -U "need-for-kassie-installer" --header="Accept: $accept" -O "$dest" "$url"
        else
          wget -q --tries=3 --timeout=15 \
            -U "need-for-kassie-installer" -O "$dest" "$url"
        fi
      fi
      ;;
    *)
      die "Refusing disallowed URL scheme: $url"
      ;;
  esac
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

# Validate tar.gz entries before extraction: reject absolute paths, drive letters, '..' traversal,
# special device/FIFO nodes, escaping symlinks/hardlinks, and entries traversing through symlinks.
validate_tar_archive() {
  arc=$1
  list_f="$WORK/.tar-list.$$"
  verb_f="$WORK/.tar-verb.$$"
  tar -tzf "$arc" > "$list_f" || return 1
  tar -tvzf "$arc" > "$verb_f" || return 1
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
      if (p == "") return 0
      if (substr(p, 1, 1) == "/" || index(p, "\\") > 0 || p ~ /^[A-Za-z]:/) return 0
      if (norm_path(p) == "__BAD__") return 0
      return 1
    }
    function check_rel_target(entry_p, target,   np, n, parts, depth, m, tparts, i) {
      if (target == "" || substr(target, 1, 1) == "/" || index(target, "\\") > 0 || target ~ /^[A-Za-z]:/) return 0
      np = norm_path(entry_p)
      if (np == "__BAD__") return 0
      depth = 0
      if (np != ".") {
        n = split(np, parts, "/")
        depth = n - 1
      }
      m = split(target, tparts, "/")
      for (i = 1; i <= m; i++) {
        if (tparts[i] == "" || tparts[i] == ".") continue
        if (tparts[i] == "..") {
          depth--
          if (depth < 0) return 0
        } else {
          depth++
        }
      }
      return 1
    }
    FNR == NR {
      if (!check_entry_path($0)) { bad = 1; exit 1 }
      raw[NR] = $0
      norm[NR] = norm_path($0)
      count = NR
      next
    }
    {
      if (FNR > count) { bad = 1; exit 1 }
      mode = substr($0, 1, 1)
      if (mode == "b" || mode == "c" || mode == "p" || mode == "s") { bad = 1; exit 1 }
      p = raw[FNR]
      np = norm[FNR]
      if (mode == "l") {
        sep = p " -> "
        idx = index($0, sep)
        if (idx == 0) { bad = 1; exit 1 }
        tgt = substr($0, idx + length(sep))
        if (!check_rel_target(p, tgt)) { bad = 1; exit 1 }
        symlinks[np] = 1
      } else if (mode == "h") {
        sep = p " link to "
        idx = index($0, sep)
        if (idx == 0) { bad = 1; exit 1 }
        tgt = substr($0, idx + length(sep))
        if (!check_entry_path(tgt)) { bad = 1; exit 1 }
      }
    }
    END {
      if (bad || count == 0) exit 1
      for (i = 1; i <= count; i++) {
        np = norm[i]
        if (np == ".") continue
        n = split(np, parts, "/")
        prefix = ""
        for (j = 1; j < n; j++) {
          prefix = (prefix == "" ? parts[j] : prefix "/" parts[j])
          if (prefix in symlinks) exit 1
        }
      }
    }
  ' "$list_f" "$verb_f"
  rc=$?
  rm -f "$list_f" "$verb_f"
  return "$rc"
}

# Validate zip archive entries before extraction (zip-slip, drive letters, symlink escapes).
validate_zip_archive() {
  arc=$1
  if command -v python3 >/dev/null 2>&1; then
    python3 - "$arc" <<'PYEOF'
import sys, zipfile
arc = sys.argv[1]
def norm_parts(p):
    if not p or p.startswith('/') or p.startswith('\\') or '\\' in p:
        return None
    if len(p) >= 2 and p[1] == ':' and p[0].isalpha():
        return None
    if any(ord(c) < 32 or ord(c) == 127 for c in p):
        return None
    out = []
    for part in p.split('/'):
        if part == '' or part == '.':
            continue
        if part == '..':
            return None
        out.append(part)
    return out
with zipfile.ZipFile(arc, 'r') as zf:
    infos = zf.infolist()
    if not infos:
        sys.exit(1)
    symlinks = set()
    entries = []
    for info in infos:
        parts = norm_parts(info.filename)
        if parts is None:
            sys.exit(1)
        np = '/'.join(parts)
        entries.append(parts)
        mode = (info.external_attr >> 16) & 0o170000
        if mode == 0o120000:
            tgt = zf.read(info).decode('utf-8', 'strict')
            if not tgt or tgt.startswith('/') or tgt.startswith('\\') or '\\' in tgt:
                sys.exit(1)
            if len(tgt) >= 2 and tgt[1] == ':' and tgt[0].isalpha():
                sys.exit(1)
            depth = max(0, len(parts) - 1)
            for tp in tgt.split('/'):
                if tp == '' or tp == '.':
                    continue
                if tp == '..':
                    depth -= 1
                    if depth < 0:
                        sys.exit(1)
                else:
                    depth += 1
            symlinks.add(np)
        elif mode in (0o020000, 0o060000, 0o010000, 0o140000):
            sys.exit(1)
    for parts in entries:
        for i in range(1, len(parts)):
            if '/'.join(parts[:i]) in symlinks:
                sys.exit(1)
PYEOF
    return $?
  elif command -v bsdtar >/dev/null 2>&1; then
    list_f="$WORK/.zip-list.$$"
    verb_f="$WORK/.zip-verb.$$"
    bsdtar -tf "$arc" > "$list_f" || return 1
    bsdtar -tvf "$arc" > "$verb_f" || return 1
    awk '
      FNR == NR {
        if ($0 == "" || substr($0, 1, 1) == "/" || index($0, "\\") > 0 || $0 ~ /^[A-Za-z]:/ || $0 ~ /(^|\/)\.\.(\/|$)/) exit 1
        count = NR
        next
      }
      {
        mode = substr($0, 1, 1)
        if (mode == "l" || mode == "h" || mode == "b" || mode == "c" || mode == "p" || mode == "s") exit 1
      }
      END { if (count == 0) exit 1 }
    ' "$list_f" "$verb_f"
    rc=$?
    rm -f "$list_f" "$verb_f"
    return "$rc"
  elif command -v unzip >/dev/null 2>&1; then
    unzip -Z1 "$arc" | awk '
      {
        if ($0 == "" || substr($0, 1, 1) == "/" || index($0, "\\") > 0 || $0 ~ /^[A-Za-z]:/ || $0 ~ /(^|\/)\.\.(\/|$)/) exit 1
        count++
      }
      END { if (count == 0) exit 1 }
    ' || return 1
    if unzip -Z "$arc" 2>/dev/null | awk '/^l/ { exit 1 }'; then
      return 0
    fi
    return 1
  else
    return 1
  fi
}

node_major() {
  v=$("$1" -v 2>/dev/null) || return 1
  v=${v#v}
  v=${v%%.*}
  case "$v" in ''|*[!0-9]*) return 1 ;; esac
  printf '%s\n' "$v"
}

find_usable_node() {
  best=
  best_maj=0
  # Prefer existing verified bundled .node runtime (reused across updates with zero download).
  for bundled in \
    "$INSTALL_DIR/.node/bin/node" \
    "${XDG_DATA_HOME:-$HOME/.local/share}/need-for-kassie/.node/bin/node" \
    "$HOME/.local/share/need-for-kassie/.node/bin/node"
  do
    if [ -x "$bundled" ]; then
      m=$(node_major "$bundled" || echo 0)
      if [ "$m" -ge 20 ]; then
        printf '%s\n' "$bundled"
        return 0
      fi
    fi
  done
  if [ "${NFK_SKIP_SYSTEM_NODE:-}" = 1 ]; then
    return 1
  fi
  for cand in \
    "$(command -v node 2>/dev/null || true)" \
    "$HOME/.local/bin/node" \
    /opt/homebrew/bin/node \
    /usr/local/bin/node \
    "$HOME/.volta/bin/node"
  do
    if [ -n "$cand" ] && [ -x "$cand" ]; then
      m=$(node_major "$cand" || echo 0)
      if [ "$m" -ge 20 ]; then
        printf '%s\n' "$cand"
        return 0
      fi
    fi
  done
  for cand in "$HOME"/.nvm/versions/node/*/bin/node; do
    if [ -x "$cand" ]; then
      m=$(node_major "$cand" || echo 0)
      if [ "$m" -ge 20 ] && [ "$m" -gt "$best_maj" ]; then
        best=$cand
        best_maj=$m
      fi
    fi
  done
  if [ -n "$best" ]; then
    printf '%s\n' "$best"
    return 0
  fi
  return 1
}

sh_quote() {
  printf '%s' "$1" | sed "s/'/'\\\\''/g"
}

desktop_escape() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

WORK=$(mktemp -d "${TMPDIR:-/tmp}/nfk-install.XXXXXX")
chmod 700 "$WORK" 2>/dev/null || true
SAVED_MAP=

cleanup() {
  if [ -n "$SAVED_MAP" ] && [ -f "$SAVED_MAP" ]; then
    mkdir -p "$INSTALL_DIR/public/map" 2>/dev/null || true
    mv "$SAVED_MAP" "$INSTALL_DIR/public/map/tiles.pack" 2>/dev/null || true
    SAVED_MAP=
  fi
  if [ -n "${WORK:-}" ] && [ -d "$WORK" ]; then
    rm -rf "$WORK"
  fi
}
trap cleanup EXIT INT TERM

if [ -n "$REQ_VERSION" ]; then
  API_URL="$API_BASE/releases/tags/$REQ_VERSION"
else
  API_URL="$API_BASE/releases/latest"
fi

say "Checking Need for Kassie release (${REQ_VERSION:-latest})..."
if ! fetch_url "$API_URL" "$WORK/release.json" "application/vnd.github+json"; then
  die "Could not fetch release metadata from $API_URL. Check your internet connection or version tag."
fi

TAG_NAME=$(tr ',}' '\n\n' < "$WORK/release.json" | sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n 1)
tr ',}' '\n\n' < "$WORK/release.json" | sed -n 's/.*"browser_download_url"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' > "$WORK/urls.txt"

pick_url() {
  awk -v suf="$1" 'length($0) >= length(suf) && substr($0, length($0) - length(suf) + 1) == suf { print; exit }' "$WORK/urls.txt"
}

ASSET_URL=$(pick_url "$PREFERRED_SUFFIX" || true)
if [ -z "$ASSET_URL" ] && [ "$PREFERRED_SUFFIX" != "portable-all-os.zip" ]; then
  ASSET_URL=$(pick_url "portable-all-os.zip" || true)
fi
[ -n "$ASSET_URL" ] || die "No compatible download archive found in release ${TAG_NAME:-unknown}."
validate_url "$ASSET_URL" || die "Refusing disallowed or non-HTTPS release asset URL: $ASSET_URL"
ASSET_NAME=${ASSET_URL##*/}
case "$ASSET_NAME" in
  ''|*/*|*\\*|*..*|*[[:space:]]*) die "Invalid release asset filename: $ASSET_NAME" ;;
esac

awk '/\/SHA256SUMS[^\/]*\.txt$/ { print }' "$WORK/urls.txt" > "$WORK/sum_urls.txt"

EXISTING_NODE=$(find_usable_node || true)

if [ "$DRY_RUN" -eq 1 ]; then
  printf 'release=%s\n' "${TAG_NAME:-unknown}"
  printf 'os=%s\n' "$OS"
  printf 'arch=%s\n' "$ARCH"
  printf 'preferred=%s\n' "$PREFERRED_SUFFIX"
  printf 'asset=%s\n' "$ASSET_NAME"
  printf 'url=%s\n' "$ASSET_URL"
  printf 'install_dir=%s\n' "$INSTALL_DIR"
  if [ -n "$EXISTING_NODE" ]; then
    printf 'node=%s\n' "$EXISTING_NODE"
  else
    printf 'node=bootstrap-v24\n'
  fi
  exit 0
fi

say "Downloading $ASSET_NAME (${TAG_NAME:-latest})..."
fetch_url "$ASSET_URL" "$WORK/$ASSET_NAME" || die "Failed to download $ASSET_URL"

# Fail-closed SHA-256 verification against release SHA256SUMS*.txt.
EXPECTED_SHA=
if [ -s "$WORK/sum_urls.txt" ]; then
  : > "$WORK/SHA256SUMS.all"
  i=0
  while IFS= read -r sum_url; do
    [ -n "$sum_url" ] || continue
    validate_url "$sum_url" || die "Refusing disallowed or non-HTTPS checksum URL: $sum_url"
    i=$((i + 1))
    if fetch_url "$sum_url" "$WORK/sums-$i.txt" 2>/dev/null; then
      cat "$WORK/sums-$i.txt" >> "$WORK/SHA256SUMS.all"
      printf '\n' >> "$WORK/SHA256SUMS.all"
    fi
  done < "$WORK/sum_urls.txt"

  EXPECTED_SHA=$(awk -v f="$ASSET_NAME" '
    {
      name = $2
      sub(/^\*/, "", name)
      sub(/^\.\//, "", name)
      if (name == f) { print tolower($1); exit }
    }
  ' "$WORK/SHA256SUMS.all")
fi

if [ -n "$EXPECTED_SHA" ]; then
  is_valid_sha256 "$EXPECTED_SHA" || die "Malformed SHA-256 checksum entry for $ASSET_NAME."
  ACTUAL_SHA=$(sha256_file "$WORK/$ASSET_NAME") || die "No SHA-256 tool (sha256sum, shasum, or openssl) available to verify $ASSET_NAME."
  if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
    die "SHA-256 checksum mismatch for $ASSET_NAME (expected $EXPECTED_SHA, got $ACTUAL_SHA)."
  fi
  say "Verified SHA-256 checksum for $ASSET_NAME."
elif [ "$ALLOW_UNVERIFIED" -eq 1 ]; then
  say "Warning: No SHA-256 checksum found for $ASSET_NAME; continuing because --allow-unverified / NFK_ALLOW_UNVERIFIED=1 is set."
else
  die "SHA-256 verification failed: no checksum found for $ASSET_NAME in release SHA256SUMS*.txt. Refusing unverified download (pass --allow-unverified or NFK_ALLOW_UNVERIFIED=1 to override)."
fi

mkdir -p "$WORK/extract"
case "$ASSET_NAME" in
  *.tar.gz|*.tgz)
    validate_tar_archive "$WORK/$ASSET_NAME" || die "Refusing unsafe archive (path traversal or escaping symlink detected): $ASSET_NAME"
    tar -xzf "$WORK/$ASSET_NAME" -C "$WORK/extract"
    ;;
  *.zip)
    validate_zip_archive "$WORK/$ASSET_NAME" || die "Refusing unsafe archive (zip-slip or escaping symlink detected): $ASSET_NAME"
    if command -v unzip >/dev/null 2>&1; then
      unzip -q "$WORK/$ASSET_NAME" -d "$WORK/extract"
    elif command -v ditto >/dev/null 2>&1; then
      ditto -xk "$WORK/$ASSET_NAME" "$WORK/extract"
    elif command -v python3 >/dev/null 2>&1; then
      python3 -m zipfile -e "$WORK/$ASSET_NAME" "$WORK/extract"
    elif command -v bsdtar >/dev/null 2>&1; then
      bsdtar -xf "$WORK/$ASSET_NAME" -C "$WORK/extract"
    else
      die "Need unzip (or python3 / bsdtar) to extract $ASSET_NAME."
    fi
    ;;
  *)
    die "Unsupported archive format: $ASSET_NAME"
    ;;
esac

SRC_DIR=
if [ -f "$WORK/extract/launch.mjs" ] || [ -f "$WORK/extract/run.sh" ]; then
  SRC_DIR="$WORK/extract"
else
  for d in "$WORK/extract"/*; do
    if [ -d "$d" ] && { [ -f "$d/launch.mjs" ] || [ -f "$d/run.sh" ]; }; then
      SRC_DIR=$d
      break
    fi
  done
fi
[ -n "$SRC_DIR" ] || die "Archive did not contain a Need for Kassie installation."

say "Installing into $INSTALL_DIR (preserving user saves)..."
mkdir -p "$INSTALL_DIR"

if [ -f "$INSTALL_DIR/public/map/tiles.pack" ] && [ ! -f "$SRC_DIR/public/map/tiles.pack" ]; then
  SAVED_MAP="$INSTALL_DIR/.nfk-keep-tiles.pack"
  mv "$INSTALL_DIR/public/map/tiles.pack" "$SAVED_MAP"
fi

# Replace managed game folders cleanly without touching window/, running.json, .node/, or data/.
for managed in public net desktop tools node_modules; do
  if [ -e "$INSTALL_DIR/$managed" ]; then
    rm -rf "$INSTALL_DIR/$managed"
  fi
done

(cd "$SRC_DIR" && tar -cf - .) | (cd "$INSTALL_DIR" && tar -xf -)

if [ -n "$SAVED_MAP" ] && [ -f "$SAVED_MAP" ]; then
  mkdir -p "$INSTALL_DIR/public/map"
  mv "$SAVED_MAP" "$INSTALL_DIR/public/map/tiles.pack"
  SAVED_MAP=
fi

for f in \
  run.sh \
  Play.sh \
  Launch-Linux.sh \
  Launch-macOS.command \
  Need-for-Kassie.desktop \
  install.sh \
  tools/get-map.sh \
  desktop/node_modules/electron/dist/electron
do
  if [ -f "$INSTALL_DIR/$f" ]; then
    chmod u+x "$INSTALL_DIR/$f" 2>/dev/null || true
  fi
done

if [ "$OS" = darwin ] && command -v xattr >/dev/null 2>&1; then
  xattr -dr com.apple.quarantine "$INSTALL_DIR" 2>/dev/null || true
fi

# Zero-sudo automatic Node.js 24 LTS bootstrap if Node >= 20 is missing.
if [ -z "$EXISTING_NODE" ]; then
  if [ "$OS" = other ] || [ "$ARCH" = other ]; then
    die "Node.js 24+ is required and automatic bootstrap is not available for ${RAW_OS}/${RAW_ARCH}. Install Node.js 24 from https://nodejs.org/ and run $INSTALL_DIR/run.sh"
  fi
  say "Node.js 20+ not found — downloading portable Node.js 24 LTS into $INSTALL_DIR/.node (no sudo needed)..."
  fetch_url "$NODE_DIST_URL/SHASUMS256.txt" "$WORK/node-shasums.txt" || die "Could not fetch Node.js 24 checksums from $NODE_DIST_URL/SHASUMS256.txt"
  NODE_SUF="-${OS}-${ARCH}.tar.gz"
  NODE_ENTRY=$(awk -v suf="$NODE_SUF" '$2 ~ /^node-v24\.[0-9]+\.[0-9]+/ && length($2) >= length(suf) && substr($2, length($2) - length(suf) + 1) == suf { print tolower($1) " " $2; exit }' "$WORK/node-shasums.txt")
  [ -n "$NODE_ENTRY" ] || die "Could not find a Node.js 24 archive for ${OS}-${ARCH} in SHASUMS256.txt."
  NODE_SHA=${NODE_ENTRY%% *}
  NODE_FILE=${NODE_ENTRY#* }
  is_valid_sha256 "$NODE_SHA" || die "Malformed SHA-256 entry for $NODE_FILE in SHASUMS256.txt."
  case "$NODE_FILE" in
    */*|*\\*|*..*|*[[:space:]]*) die "Invalid Node.js archive name in SHASUMS256.txt: $NODE_FILE" ;;
  esac

  fetch_url "$NODE_DIST_URL/$NODE_FILE" "$WORK/$NODE_FILE" || die "Failed to download $NODE_DIST_URL/$NODE_FILE"
  ACTUAL_NODE_SHA=$(sha256_file "$WORK/$NODE_FILE") || die "No SHA-256 tool available to verify $NODE_FILE."
  if [ "$ACTUAL_NODE_SHA" != "$NODE_SHA" ]; then
    die "SHA-256 checksum mismatch for $NODE_FILE (expected $NODE_SHA, got $ACTUAL_NODE_SHA)."
  fi
  say "Verified SHA-256 checksum for $NODE_FILE."

  validate_tar_archive "$WORK/$NODE_FILE" || die "Refusing unsafe Node.js archive (path traversal or escaping symlink): $NODE_FILE"
  mkdir -p "$WORK/node-extract"
  tar -xzf "$WORK/$NODE_FILE" -C "$WORK/node-extract"
  NODE_SRC=
  for d in "$WORK/node-extract"/*; do
    if [ -x "$d/bin/node" ]; then
      NODE_SRC=$d
      break
    fi
  done
  [ -n "$NODE_SRC" ] || die "Extracted Node.js archive did not contain bin/node."

  rm -rf "$INSTALL_DIR/.node.new"
  mkdir -p "$INSTALL_DIR/.node.new"
  (cd "$NODE_SRC" && tar -cf - .) | (cd "$INSTALL_DIR/.node.new" && tar -xf -)
  rm -rf "$INSTALL_DIR/.node"
  mv "$INSTALL_DIR/.node.new" "$INSTALL_DIR/.node"
  if [ "$OS" = darwin ] && command -v xattr >/dev/null 2>&1; then
    xattr -dr com.apple.quarantine "$INSTALL_DIR/.node" 2>/dev/null || true
  fi
  EXISTING_NODE="$INSTALL_DIR/.node/bin/node"
  say "Installed portable Node.js ($("$EXISTING_NODE" -v 2>/dev/null || echo v24)) into $INSTALL_DIR/.node."
fi

# Create convenient shortcuts.
QUOTED_DIR=$(sh_quote "$INSTALL_DIR")

mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/need-for-kassie" <<EOF
#!/bin/sh
exec sh '$QUOTED_DIR/run.sh' "\$@"
EOF
chmod u+x "$HOME/.local/bin/need-for-kassie"

SHORTCUT_NOTE="$HOME/.local/bin/need-for-kassie"
if [ "$OS" = linux ]; then
  APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$APP_DIR"
  EXEC_PATH=$(desktop_escape "$INSTALL_DIR/run.sh")
  ICON_PATH="$INSTALL_DIR/desktop/icon.png"
  [ -f "$ICON_PATH" ] || ICON_PATH="applications-games"
  cat > "$APP_DIR/need-for-kassie.desktop" <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Need for Kassie
Comment=Gauteng 3D street-racing and syndicate game
Exec="$EXEC_PATH" --pause
Path=$INSTALL_DIR
Icon=$ICON_PATH
Terminal=true
Categories=Game;
EOF
  chmod u+x "$APP_DIR/need-for-kassie.desktop"
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$APP_DIR" 2>/dev/null || true
  fi
  SHORTCUT_NOTE="$SHORTCUT_NOTE and $APP_DIR/need-for-kassie.desktop"
elif [ "$OS" = darwin ]; then
  mkdir -p "$HOME/Applications"
  MAC_CMD="$HOME/Applications/Need for Kassie.command"
  cat > "$MAC_CMD" <<EOF
#!/bin/sh
exec sh '$QUOTED_DIR/run.sh' --pause "\$@"
EOF
  chmod u+x "$MAC_CMD"
  if command -v xattr >/dev/null 2>&1; then
    xattr -d com.apple.quarantine "$MAC_CMD" 2>/dev/null || true
  fi
  SHORTCUT_NOTE="$SHORTCUT_NOTE and $MAC_CMD"
fi

say ""
say "Need for Kassie ${TAG_NAME:-latest} is ready!"
say "  Installed : $INSTALL_DIR"
say "  Shortcuts : $SHORTCUT_NOTE"
case ":${PATH:-}:" in
  *":$HOME/.local/bin:"*) say "  Command   : need-for-kassie" ;;
  *) say "  Command   : $HOME/.local/bin/need-for-kassie (add ~/.local/bin to PATH to run 'need-for-kassie')" ;;
esac

cleanup
trap - EXIT INT TERM

if [ "$NO_LAUNCH" -eq 0 ]; then
  say "Launching Need for Kassie..."
  if [ -t 0 ]; then
    exec sh "$INSTALL_DIR/run.sh"
  else
    exec sh "$INSTALL_DIR/run.sh" </dev/null
  fi
fi
