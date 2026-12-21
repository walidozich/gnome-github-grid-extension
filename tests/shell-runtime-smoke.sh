#!/usr/bin/env bash
# Boots a throwaway headless GNOME Shell (isolated HOME and D-Bus session),
# enables the extension with a cached grid, and fails unless it is ACTIVE
# with no JS errors. Catches shell-version gaps and removed Shell APIs.
#
# Usage: tests/shell-runtime-smoke.sh [extension-dir]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$(cd "${1:-$ROOT_DIR/github-grid@walidozich}" && pwd)"
UUID=github-grid@walidozich
FIXTURE="$ROOT_DIR/tests/fixtures/contributions.svg"

TMP_HOME="$(mktemp -d)"
trap 'rm -rf "$TMP_HOME"' EXIT

export HOME="$TMP_HOME"
export XDG_CONFIG_HOME="$TMP_HOME/.config" XDG_DATA_HOME="$TMP_HOME/.local/share"
export XDG_CACHE_HOME="$TMP_HOME/.cache" XDG_STATE_HOME="$TMP_HOME/.local/state"
export XDG_RUNTIME_DIR="$TMP_HOME/run"
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_DATA_HOME/gnome-shell/extensions"
chmod 700 "$XDG_RUNTIME_DIR"

EXT_DIR="$XDG_DATA_HOME/gnome-shell/extensions/$UUID"
cp -r "$SRC_DIR" "$EXT_DIR"
glib-compile-schemas "$EXT_DIR/schemas"

CACHE="$(gjs -m "$ROOT_DIR/tests/make-cache.js" "$EXT_DIR" "$FIXTURE")"
LOG="$TMP_HOME/shell.log"
export UUID EXT_DIR CACHE LOG

STATE="$(dbus-run-session -- bash -c '
  gsettings set org.gnome.shell enabled-extensions "[\"$UUID\"]"
  gsettings --schemadir "$EXT_DIR/schemas" \
    set org.gnome.shell.extensions.github-grid cached-result "$CACHE"
  gnome-shell --headless --virtual-monitor 1280x800 >"$LOG" 2>&1 &
  PID=$!
  STATE="State: TIMEOUT"
  for _ in $(seq 1 30); do
    sleep 1
    STATE="$(gnome-extensions info "$UUID" 2>/dev/null | grep "State:" || true)"
    case "$STATE" in *ACTIVE*|*ERROR*|*"OUT OF DATE"*) break ;; esac
  done
  kill "$PID"; wait "$PID" 2>/dev/null || true
  echo "$STATE"
' 2>/dev/null | tail -n1 | sed 's/^ *//')"

SHELL_VERSION="$(gnome-shell --version)"
ERRORS="$(grep -A3 -E "Extension $UUID|JS ERROR" "$LOG" || true)"

echo "$SHELL_VERSION: $UUID $STATE"
if [[ "$STATE" != "State: ACTIVE" || -n "$ERRORS" ]]; then
  [[ -n "$ERRORS" ]] && echo "$ERRORS"
  echo "Shell runtime smoke test FAILED."
  exit 1
fi
echo "Shell runtime smoke test passed."
