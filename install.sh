#!/bin/sh
# Instant installer & updater for Need for Kassie (Linux & macOS).
#   curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
# Options: --dir <path>  --version <tag>  --no-launch  --portable  --dry-run  --help
set -eu

REPO="${NFK_REPO:-s-b-repo/need-for-kassie}"
API_BASE="${NFK_API_BASE:-https://api.github.com/repos/$REPO}"
NODE_DIST_URL="${NFK_NODE_DIST_URL:-https://nodejs.org/dist/latest-v24.x}"
INSTALL_DIR="${NFK_DIR:-$HOME/.local/share/need-for-kassie}"
REQ_VERSION="${NFK_VERSION:-}"
NO_LAUNCH=0
FORCE_PORTABLE=0
DRY_RUN=0

case "${NFK_NO_LAUNCH:-}" in 1|true|TRUE|yes|YES|on|ON) NO_LAUNCH=1 ;; esac
case "${NFK_PORTABLE:-}" in 1|true|TRUE|yes|YES|on|ON) FORCE_PORTABLE=1 ;; esac
case "${NFK_DRY_RUN:-}" in 1|true|TRUE|yes|YES|on|ON) DRY_RUN=1 ;; esac

usage() {
  cat <<'EOF'
Need for Kassie — Instant Installer (Linux & macOS)

Usage:
  curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh
  sh install.sh [options]

Options:
  --dir <path>       Install or update into this folder (default: ~/.local/share/need-for-kassie)
  --version <tag>    Install a specific release tag (e.g. v0.10.0) instead of latest
  --no-launch        Install or update without starting the game afterwards
  --portable         Use the portable-all-os archive instead of the native desktop build
  --dry-run          Print detected system, release asset, and plan without modifying disk
  --help, -h         Show this help message

Environment variables:
  NFK_DIR, NFK_VERSION, NFK_NO_LAUNCH, NFK_PORTABLE

User saves, map tiles, and bundled Node.js 24 LTS are preserved across updates.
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
fi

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
  if [ "$DOWNLOADER" = curl ]; then
    if [ -n "$accept" ]; then
      curl -fsSL -H "User-Agent: need-for-kassie-installer" -H "Accept: $accept" "$url" -o "$dest"
    else
      curl -fsSL -H "User-Agent: need-for-kassie-installer" "$url" -o "$dest"
    fi
  else
    if [ -n "$accept" ]; then
      wget -q -U "need-for-kassie-installer" --header="Accept: $accept" -O "$dest" "$url"
    else
      wget -q -U "need-for-kassie-installer" -O "$dest" "$url"
    fi
  fi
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
  if [ -x "$INSTALL_DIR/.node/bin/node" ]; then
    m=$(node_major "$INSTALL_DIR/.node/bin/node" || echo 0)
    if [ "$m" -ge 20 ]; then
      printf '%s\n' "$INSTALL_DIR/.node/bin/node"
      return 0
    fi
  fi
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
ASSET_NAME=${ASSET_URL##*/}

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

if [ -s "$WORK/sum_urls.txt" ]; then
  : > "$WORK/SHA256SUMS.all"
  i=0
  while IFS= read -r sum_url; do
    [ -n "$sum_url" ] || continue
    i=$((i + 1))
    if fetch_url "$sum_url" "$WORK/sums-$i.txt" 2>/dev/null; then
      cat "$WORK/sums-$i.txt" >> "$WORK/SHA256SUMS.all"
      printf '\n' >> "$WORK/SHA256SUMS.all"
    fi
  done < "$WORK/sum_urls.txt"

  EXPECTED_SHA=$(awk -v f="$ASSET_NAME" '($2 == f || $2 == ("*" f)) { print tolower($1); exit }' "$WORK/SHA256SUMS.all")
  if [ -n "$EXPECTED_SHA" ]; then
    ACTUAL_SHA=$(sha256_file "$WORK/$ASSET_NAME") || die "No SHA-256 tool (sha256sum, shasum, or openssl) available to verify $ASSET_NAME."
    if [ "$ACTUAL_SHA" != "$EXPECTED_SHA" ]; then
      die "SHA-256 checksum mismatch for $ASSET_NAME (expected $EXPECTED_SHA, got $ACTUAL_SHA)."
    fi
    say "Verified SHA-256 checksum for $ASSET_NAME."
  fi
fi

mkdir -p "$WORK/extract"
case "$ASSET_NAME" in
  *.tar.gz|*.tgz)
    tar -xzf "$WORK/$ASSET_NAME" -C "$WORK/extract"
    ;;
  *.zip)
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
    chmod +x "$INSTALL_DIR/$f" 2>/dev/null || true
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
  NODE_ENTRY=$(awk -v suf="$NODE_SUF" '$2 ~ /^node-v24\./ && length($2) >= length(suf) && substr($2, length($2) - length(suf) + 1) == suf { print tolower($1) " " $2; exit }' "$WORK/node-shasums.txt")
  [ -n "$NODE_ENTRY" ] || die "Could not find a Node.js 24 archive for ${OS}-${ARCH} in SHASUMS256.txt."
  NODE_SHA=${NODE_ENTRY%% *}
  NODE_FILE=${NODE_ENTRY#* }

  fetch_url "$NODE_DIST_URL/$NODE_FILE" "$WORK/$NODE_FILE" || die "Failed to download $NODE_DIST_URL/$NODE_FILE"
  ACTUAL_NODE_SHA=$(sha256_file "$WORK/$NODE_FILE") || die "No SHA-256 tool available to verify $NODE_FILE."
  if [ "$ACTUAL_NODE_SHA" != "$NODE_SHA" ]; then
    die "SHA-256 checksum mismatch for $NODE_FILE (expected $NODE_SHA, got $ACTUAL_NODE_SHA)."
  fi
  say "Verified SHA-256 checksum for $NODE_FILE."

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
chmod +x "$HOME/.local/bin/need-for-kassie"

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
  chmod +x "$APP_DIR/need-for-kassie.desktop"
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
  chmod +x "$MAC_CMD"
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
