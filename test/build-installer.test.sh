#!/bin/bash
# Portable test of the exact filesystem transaction, with macOS-only bundle
# identity, signature, copy, and quit operations replaced by test doubles.
set -eu
cd "$(dirname "$0")/.."
entry="$PWD/tools/build.sh"
test_root=$(mktemp -d)
trap 'rm -rf "$test_root"' EXIT
for scenario in fresh replace stage_invalid rollback occupied; do
  (
    . "$entry"
    base="$test_root/$scenario"
    mkdir -p "$base/Applications" "$base/source.app" "$base/build"
    printf 'new' > "$base/source.app/value"
    TARGET="$base/Applications/Hikari.app"
    BUILD="$base/build"
    case "$scenario" in
      fresh) ;;
      occupied) ln -s "$base/source.app" "$TARGET" ;;
      *) mkdir "$TARGET"; printf 'old' > "$TARGET/value" ;;
    esac
    bundle_field() { printf '%s\n' com.electron.hikari; }
    copy_bundle() { cp -R "$1" "$2"; }
    quit_old() { :; }
    validate_app() {
      case "$scenario:$1" in
        stage_invalid:*/next.app|rollback:"$TARGET") return 1 ;;
      esac
      [ -f "$1/value" ]
    }
    trap cleanup EXIT
    install_app "$base/source.app"
  ) > "$test_root/$scenario.log" 2>&1 && rc=0 || rc=$?
  case "$scenario" in
    fresh|replace)
      [ "$rc" -eq 0 ]
      [ "$(cat "$test_root/$scenario/Applications/Hikari.app/value")" = new ] ;;
    stage_invalid|rollback)
      [ "$rc" -ne 0 ]
      [ "$(cat "$test_root/$scenario/Applications/Hikari.app/value")" = old ] ;;
    occupied)
      [ "$rc" -ne 0 ]
      [ -L "$test_root/$scenario/Applications/Hikari.app" ] ;;
  esac
  [ ! -e "$test_root/$scenario/build" ]
  [ ! -e "$test_root/$scenario/Applications/.hikari-build-install.lock" ]
  printf 'PASS %s\n' "$scenario"
done

(
  . "$entry"
  ROOT="$test_root/snapshot-source"
  BUILD="$test_root/snapshot-build"
  GIT=$(command -v git)
  mkdir -p "$ROOT/dist" "$BUILD"
  git -C "$ROOT" init -q
  printf old > "$ROOT/package.json"
  printf secret > "$ROOT/.env.local"
  printf stale > "$ROOT/dist/app.js"
  git -C "$ROOT" add package.json .env.local dist/app.js
  printf latest > "$ROOT/package.json"
  printf temp > "$ROOT/untracked.log"
  snapshot
  [ "$(cat "$BUILD/source/package.json")" = latest ]
  [ ! -e "$BUILD/source/.env.local" ]
  [ ! -e "$BUILD/source/dist" ]
  [ ! -e "$BUILD/source/untracked.log" ]
  printf 'PASS snapshot uses tracked working files and excludes secrets/build output\n'
)
