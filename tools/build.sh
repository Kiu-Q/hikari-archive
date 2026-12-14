#!/bin/bash
# Build and install Hikari from this checkout. Compatible with macOS Bash 3.2.
set -euo pipefail

BUILD=''
STAGE=''
OWN_STAGE=0
COMMITTED=0
PLACED_NEW=0
NEED_SUDO=0
install_run() {
  if [ "$NEED_SUDO" = 1 ]; then /usr/bin/sudo "$@"; else "$@"; fi
}

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'Hikari: %s\n' "$*" >&2; exit 1; }

# Only deletes directories this invocation created. An old app is kept until
# the new app at its final path has passed all checks.
cleanup() {
  local rc=$?
  trap - EXIT
  trap '' INT TERM HUP
  set +e
  if [ "$OWN_STAGE" = 1 ]; then
    if [ "$COMMITTED" = 0 ]; then
      if [ "$PLACED_NEW" = 1 ] && [ -e "$TARGET" ] && [ ! -d "$STAGE/next.app" ]; then
        install_run /bin/mv "$TARGET" "$STAGE/failed.app" || rc=1
      fi
      if [ -d "$STAGE/previous.app" ]; then
        if [ ! -e "$TARGET" ] && [ ! -L "$TARGET" ] &&
            install_run /bin/mv "$STAGE/previous.app" "$TARGET"; then
          printf 'Hikari: restored the previous app.\n' >&2
        else
          printf 'Hikari: rollback needs attention. Previous app: %s\n' "$STAGE/previous.app" >&2
          OWN_STAGE=0
          rc=1
        fi
      fi
    fi
    if [ "$OWN_STAGE" = 1 ]; then
      install_run /bin/rm -rf "$STAGE" || {
        printf 'Hikari: could not remove the installation staging directory: %s\n' "$STAGE" >&2
        rc=1
      }
    fi
  fi
  if [ -n "$BUILD" ]; then /bin/rm -rf "$BUILD" || rc=1; fi
  exit "$rc"
}

need_clt() {
  if xcode-select -p >/dev/null 2>&1 && xcrun --find clang >/dev/null 2>&1 &&
       xcrun --find swiftc >/dev/null 2>&1; then return; fi
  say 'Requesting Apple Command Line Tools. Click Install in the macOS dialog.'
  xcode-select --install || true
  local i
  for ((i=0; i<240; i++)); do
    if xcode-select -p >/dev/null 2>&1 && xcrun --find clang >/dev/null 2>&1 &&
         xcrun --find swiftc >/dev/null 2>&1; then return; fi
    sleep 5
  done
  die 'Finish the Apple Command Line Tools installation, then rerun this script.'
}

usable_node() {
  command -v node >/dev/null && command -v npm >/dev/null &&
    node -e 'const [m,n]=process.versions.node.split(".").map(Number); process.exit(process.arch!==process.argv[1] || !(m===24 || (m===22 && n>=12)) ? 1 : 0)' "$ARCH"
}

find_brew() {
  if [ "$ARCH" = arm64 ]; then
    [ ! -x /opt/homebrew/bin/brew ] || { printf '%s\n' /opt/homebrew/bin/brew; return; }
  else
    [ ! -x /usr/local/bin/brew ] || { printf '%s\n' /usr/local/bin/brew; return; }
  fi
  command -v brew
}

ensure_tools() {
  local brew='' prefix='' node_prefix='' formula
  set --
  usable_node || set -- "$@" node@24
  command -v ffmpeg >/dev/null || set -- "$@" ffmpeg
  command -v python3.11 >/dev/null || set -- "$@" python@3.11
  if [ "$#" -eq 0 ]; then return; fi
  export HOMEBREW_CACHE="$BUILD/brew-cache" HOMEBREW_TEMP="$BUILD/brew-tmp"
  /bin/mkdir -p "$HOMEBREW_CACHE" "$HOMEBREW_TEMP"
  if ! brew=$(find_brew); then
    say 'Homebrew is missing. Running its official installer; it may prompt for your approval.'
    /usr/bin/curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 \
      https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o "$BUILD/brew-install.sh"
    /bin/bash "$BUILD/brew-install.sh" || die 'Homebrew installation failed.'
    brew=$(find_brew) || die 'Homebrew was not found after installation.'
  fi
  prefix=$("$brew" --prefix)
  export PATH="$prefix/bin:$prefix/sbin:$PATH"
  for formula in "$@"; do
    if [ -z "$("$brew" list --versions "$formula" 2>/dev/null || true)" ]; then
      HOMEBREW_NO_INSTALL_CLEANUP=1 "$brew" install "$formula"
    fi
  done
  if ! usable_node; then
    node_prefix=$("$brew" --prefix node@24)
    export PATH="$node_prefix/bin:$PATH"
  fi
  usable_node || die 'Native Node 22.12+ or 24 with npm is required.'
  command -v ffmpeg >/dev/null && command -v python3.11 >/dev/null ||
    die 'FFmpeg and Python 3.11 must be on PATH.'
}

snapshot() {
  local file dest
  "$GIT" -C "$ROOT" ls-files --cached -z > "$BUILD/tracked"
  while IFS= read -r -d '' file; do
    case "$file" in
      .env|.env.*|*.env|*/.env|*/.env.*|.npmrc|*/.npmrc|\
      node_modules/*|out/*|dist/*|dist-web/*|dist-electron/*|electron/dist-electron/*|\
      tools/media-state/media-state|tools/voice-stt/voice-stt|tools/music-beat/music-beat|\
      tools/music-beat/_CodeSignature/*) continue ;;
    esac
    [ -f "$ROOT/$file" ] || continue
    [ ! -L "$ROOT/$file" ] || die "Refusing a symlinked source file: $file"
    dest="$BUILD/source/$file"
    /bin/mkdir -p "${dest%/*}"
    /bin/cp -p "$ROOT/$file" "$dest"
  done < "$BUILD/tracked"
}

bundle_field() { /usr/libexec/PlistBuddy -c "Print :$2" "$1/Contents/Info.plist"; }
copy_bundle() { install_run /usr/bin/ditto "$@"; }

validate_app() {
  local bundle=$1 exe version
  [ -d "$bundle" ] && [ ! -L "$bundle" ] || return 1
  [ "$(bundle_field "$bundle" CFBundleIdentifier)" = com.electron.hikari ] || return 1
  version=$(bundle_field "$bundle" CFBundleShortVersionString) || return 1
  [ "$version" = "$VERSION" ] || return 1
  exe=$(bundle_field "$bundle" CFBundleExecutable) || return 1
  case "$exe" in hikari|Hikari) ;; *) return 1 ;; esac
  [ -x "$bundle/Contents/MacOS/$exe" ] && [ -f "$bundle/Contents/Resources/app.asar" ] || return 1
  xcrun lipo -verify_arch "$ARCH" "$bundle/Contents/MacOS/$exe" || return 1
  /usr/bin/codesign --verify --deep --strict "$bundle" || return 1
}

running_app() {
  # Require the exact absolute executable at the destination, not any app called Hikari.
  /bin/ps -ax -o pid=,command= | /usr/bin/awk -v a="$TARGET/Contents/MacOS/" '
    {pid=$1; sub(/^[[:space:]]*[0-9]+[[:space:]]+/,"");
     if (index($0,a)==1 && substr($0,length(a)+1) ~ /^[Hh]ikari([[:space:]]|$)/) print pid}'
}

quit_old() {
  local i
  [ -n "$(running_app)" ] || return 0
  say 'Closing the running Hikari normally'
  /usr/bin/osascript -l JavaScript - "$TARGET" <<'JXA' || die 'Could not request a normal quit. Quit Hikari and rerun.'
ObjC.import('AppKit')
function run(argv) {
  const apps = $.NSWorkspace.sharedWorkspace.runningApplications;
  for (let i = 0; i < apps.count; i++) {
    const app = apps.objectAtIndex(i);
    const url = app.bundleURL;
    if (!url.isNil() && ObjC.unwrap(url.path) === argv[0]) app.terminate;
  }
}
JXA
  for ((i=0; i<30; i++)); do
    [ -n "$(running_app)" ] || return 0
    sleep 1
  done
  die 'Hikari is still running. No app was replaced. Quit it and rerun.'
}

install_app() {
  local app=$1
  if [ ! -w "${TARGET%/*}" ]; then
    say 'macOS requires administrator permission to write to Applications'
    /usr/bin/sudo -v || die 'Permission to install in Applications was not granted.'
    NEED_SUDO=1
  fi
  STAGE="${TARGET%/*}/.hikari-build-install.lock"
  install_run /bin/mkdir -m 755 "$STAGE" ||
    die "Cannot acquire $STAGE. Another installer may be running; inspect the directory if a previous install was interrupted."
  OWN_STAGE=1
  copy_bundle "$app" "$STAGE/next.app"
  validate_app "$STAGE/next.app" || die 'The staged app did not pass validation.'
  if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
    [ -d "$TARGET" ] && [ ! -L "$TARGET" ] &&
      [ "$(bundle_field "$TARGET" CFBundleIdentifier 2>/dev/null)" = com.electron.hikari ] ||
      die "Not replacing an unexpected app or symlink at $TARGET."
    quit_old
    install_run /bin/mv "$TARGET" "$STAGE/previous.app"
  fi
  [ ! -e "$TARGET" ] && [ ! -L "$TARGET" ] || die "Install destination is occupied: $TARGET"
  PLACED_NEW=1
  install_run /bin/mv "$STAGE/next.app" "$TARGET"
  validate_app "$TARGET" || die 'Installed bundle validation failed.'
  COMMITTED=1
}

main() {
  if [ "${1:-}" = --help ]; then
    printf '%s\n' 'Usage: bash tools/build.sh' 'Build the current checkout and install /Applications/Hikari.app on macOS.' 'Stage tracked working-tree files; no git pull, DMG or retained build directory.'
    return
  fi
  [ "$#" -eq 0 ] || die 'Usage: bash tools/build.sh'
  [ "$(uname -s)" = Darwin ] || die 'This installer requires macOS.'
  [ "$(id -u)" != 0 ] || die 'Run this as your normal user, not with sudo.'
  ARCH=$(uname -m)
  case "$ARCH" in arm64|x86_64) ;; *) die "Unsupported architecture: $ARCH";; esac
  [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" != 1 ] ||
    die 'Open a native Terminal (not Rosetta) and rerun.'
  [ "$ARCH" != x86_64 ] || ARCH=x64
  TARGET=/Applications/Hikari.app
  ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
  BUILD=$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/hikari-build.XXXXXXXX")
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP
  need_clt
  GIT=$(xcrun --find git)
  [ -f "$ROOT/package-lock.json" ] && [ -z "$("$GIT" -C "$ROOT" ls-files -u)" ] ||
    die 'package-lock.json is missing or the checkout has merge conflicts.'
  ensure_tools
  snapshot
  # Use per-build caches so generated output, native helpers and Node package
  # downloads never touch the checkout or survive a successful installation.
  export npm_config_cache="$BUILD/npm-cache"
  export npm_config_devdir="$BUILD/node-gyp-cache"
  export ELECTRON_CACHE="$BUILD/electron-cache"
  export HIKARI_SWIFT_MODULE_CACHE="$BUILD/swift-cache"
  export HIKARI_REQUIRE_NATIVE_STT=1
  unset ELECTRON_RUN_AS_NODE ELECTRON_SKIP_BINARY_DOWNLOAD
  # The lockfile references Electron's node-gyp fork via SSH; HTTPS needs no
  # GitHub account or SSH key on a clean machine. Do not write git config.
  say 'Installing npm packages from package-lock.json'
  cd "$BUILD/source"
  env GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=url.https://github.com/.insteadOf \
    GIT_CONFIG_VALUE_0=ssh://git@github.com/ \
    GIT_CONFIG_KEY_1=url.https://github.com/.insteadOf GIT_CONFIG_VALUE_1=git@github.com: \
    npm ci --include=dev --ignore-scripts=false
  # The pinned Electron fork assumes an English install history and legacy CLT
  # receipts. Fix its version probe only inside this temporary build checkout.
  python3.11 "$PWD/tools/prepare-macos-gyp.py" "$PWD"
  VERSION=$(node -p 'require("./package.json").version')
  say "Packaging Hikari $VERSION ($ARCH)"
  npm run package -- --platform=darwin "--arch=$ARCH"
  local app="$BUILD/source/out/Hikari-darwin-$ARCH/Hikari.app"
  # lipo uses the Mach-O spelling x86_64 rather than Electron's x64.
  if [ "$ARCH" = x64 ]; then ARCH=x86_64; fi
  validate_app "$app" || die 'Built app failed signature, version, architecture or bundle checks.'
  install_app "$app"
  say "Installed Hikari $VERSION at $TARGET. Removing temporary files."
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
