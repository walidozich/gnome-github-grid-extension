#!/usr/bin/env bash
# Regenerates the README screenshots (dropdown.png, parameters.png) from the
# real extension in a headless GNOME Shell. Uses synthetic data for the
# placeholder account `demo-user`, blocks the network, and never touches your
# session or settings.
#
#   scripts/screenshots.sh            # writes to the repo root
#   scripts/screenshots.sh /some/dir  # writes there instead
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$(realpath -m "${1:-$ROOT_DIR}")"
UUID="github-grid@walidozich"
PROBE_UUID="screenshot-probe@github-grid-tests"
mkdir -p "$OUT_DIR"

TMP_HOME="$(mktemp -d)"
trap 'rm -rf "$TMP_HOME"' EXIT
export HOME="$TMP_HOME" XDG_CONFIG_HOME="$TMP_HOME/.config" XDG_DATA_HOME="$TMP_HOME/.local/share"
export XDG_CACHE_HOME="$TMP_HOME/.cache" XDG_STATE_HOME="$TMP_HOME/.local/state" XDG_RUNTIME_DIR="$TMP_HOME/run"
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_DATA_HOME/gnome-shell/extensions"
chmod 700 "$XDG_RUNTIME_DIR"

EXT_DIR="$XDG_DATA_HOME/gnome-shell/extensions/$UUID"
cp -r "$ROOT_DIR/$UUID" "$EXT_DIR"
glib-compile-schemas "$EXT_DIR/schemas"
cp -r "$ROOT_DIR/scripts/$PROBE_UUID" "$XDG_DATA_HOME/gnome-shell/extensions/"

# One unpushed commit today, so the popup shows the local commits line.
SHOTS_REPO="$TMP_HOME/code/demo"
mkdir -p "$SHOTS_REPO"
git -C "$SHOTS_REPO" init -q -b main
git -C "$SHOTS_REPO" config user.email demo@example.com
git -C "$SHOTS_REPO" config user.name Demo
git -C "$SHOTS_REPO" commit -q --allow-empty -m wip

LOG="$TMP_HOME/shell.log"
export UUID PROBE_UUID EXT_DIR LOG SHOTS_REPO
export SHOTS_DIR="$OUT_DIR"

dbus-run-session -- bash -c '
  gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
  # Dead proxy: the extension cannot reach GitHub, so only synthetic data shows.
  gsettings set org.gnome.system.proxy mode "manual"
  gsettings set org.gnome.system.proxy.https host "127.0.0.1"
  gsettings set org.gnome.system.proxy.https port 9
  gsettings --schemadir "$EXT_DIR/schemas" set org.gnome.shell.extensions.github-grid username "demo-user"
  gsettings set org.gnome.shell enabled-extensions "[\"$UUID\", \"$PROBE_UUID\"]"
  gnome-shell --headless --virtual-monitor 1280x1500 >"$LOG" 2>&1 &
  PID=$!
  for _ in $(seq 1 60); do
    grep -qE "SHOTS (done|error)" "$LOG" && break
    sleep 1
  done
  kill "$PID" 2>/dev/null || true
  wait "$PID" 2>/dev/null || true
' >/dev/null 2>&1

grep -E "SHOTS" "$LOG" | sed 's/.*SHOTS/  /'
if ! grep -q "SHOTS done" "$LOG" || grep -qE "JS ERROR|SHOTS error" "$LOG"; then
  echo "Screenshot run FAILED. Shell log:"
  grep -A5 -E "JS ERROR|SHOTS error|Extension $UUID" "$LOG" || tail -20 "$LOG"
  exit 1
fi
echo "Wrote $OUT_DIR/dropdown.png and $OUT_DIR/parameters.png"
