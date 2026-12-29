#!/usr/bin/env bash
# Boots a throwaway headless GNOME Shell (isolated HOME and D-Bus session),
# enables the extension with a cached grid, and fails unless it is ACTIVE
# with no JS errors. Catches shell-version gaps and removed Shell APIs.
# A test-only probe extension then drives the real indicator and checks the
# top bar label (spec.md R3), the streak-at-risk reminder (spec.md R4), the
# legacy token wipe (R5), and local unpushed commits (R6).
#
# Usage: tests/shell-runtime-smoke.sh [extension-dir]
#   PROBE_SCREENSHOT=/abs/path.png  also save a screenshot with the popup open
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$(cd "${1:-$ROOT_DIR/github-grid@walidozich}" && pwd)"
UUID=github-grid@walidozich
PROBE_UUID=ui-probe@github-grid-tests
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
cp -r "$ROOT_DIR/tests/$PROBE_UUID" "$XDG_DATA_HOME/gnome-shell/extensions/$PROBE_UUID"

CACHE="$(gjs -m "$ROOT_DIR/tests/make-cache.js" "$EXT_DIR" "$FIXTURE")"

# A local repo with one unpushed commit today, for the R6 probe step.
export PROBE_LOCAL_REPO="$TMP_HOME/code/demo"
mkdir -p "$PROBE_LOCAL_REPO"
git -C "$PROBE_LOCAL_REPO" init -q -b main
git -C "$PROBE_LOCAL_REPO" config user.email probe@example.com
git -C "$PROBE_LOCAL_REPO" config user.name Probe
git -C "$PROBE_LOCAL_REPO" commit -q --allow-empty -m "today's work"
LOG="$TMP_HOME/shell.log"
export UUID PROBE_UUID EXT_DIR CACHE LOG TMP_HOME

STATE="$(dbus-run-session -- bash -c '
  gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
  gsettings set org.gnome.shell enabled-extensions "[\"$UUID\", \"$PROBE_UUID\"]"
  gsettings --schemadir "$EXT_DIR/schemas" \
    set org.gnome.shell.extensions.github-grid cached-result "$CACHE"
  # Legacy token from version 3 or earlier; the extension must wipe it (spec.md R5).
  gsettings --schemadir "$EXT_DIR/schemas" \
    set org.gnome.shell.extensions.github-grid github-token "fake-legacy-token"
  # Fresh-install default (spec.md R7), read before anything sets it.
  gsettings --schemadir "$EXT_DIR/schemas" \
    get org.gnome.shell.extensions.github-grid username >"$TMP_HOME/default-username"
  # Dead proxy: every fetch fails fast, so the test never reaches GitHub and
  # the error path is exercised. Data the probe injects is never overwritten.
  gsettings set org.gnome.system.proxy mode "manual"
  gsettings set org.gnome.system.proxy.https host "127.0.0.1"
  gsettings set org.gnome.system.proxy.https port 9
  gnome-shell --headless --virtual-monitor 1280x800 >"$LOG" 2>&1 &
  PID=$!
  STATE="State: TIMEOUT"
  for _ in $(seq 1 30); do
    sleep 1
    STATE="$(gnome-extensions info "$UUID" 2>/dev/null | grep "State:" || true)"
    case "$STATE" in *ACTIVE*|*ERROR*|*"OUT OF DATE"*) break ;; esac
  done
  case "$STATE" in *ACTIVE*)
    for _ in $(seq 1 20); do grep -qE "PROBE (done|error)" "$LOG" && break; sleep 1; done
    # Open the preferences window; its process logs to this session'\''s stderr.
    gnome-extensions prefs "$UUID" >/dev/null 2>&1
    sleep 4 ;;
  esac
  kill "$PID"; wait "$PID" 2>/dev/null || true
  echo "$STATE"
' 2>"$TMP_HOME/session.err" | tail -n1 | sed 's/^ *//')"

SHELL_VERSION="$(gnome-shell --version)"
ERRORS="$(grep -A3 -E "Extension $UUID|JS ERROR" "$LOG" || true)"
# Preferences: any JS error, or a label whose text fails to parse as markup.
PREFS_ERRORS="$(grep -E "org\.gnome\.Shell\.Extensions.*(markup|CRITICAL)|JS ERROR" "$TMP_HOME/session.err" || true)"

echo "$SHELL_VERSION: $UUID $STATE"
FAILED=0
if [[ "$STATE" != "State: ACTIVE" || -n "$ERRORS" ]]; then
  [[ -n "$ERRORS" ]] && echo "$ERRORS"
  FAILED=1
else
  # Probe history: 34 days with contributions before today (spec.md R3 rules).
  expect_probe() {
    if grep -qF "PROBE $1" "$LOG"; then echo "ok   $1"; else echo "FAIL expected: PROBE $1"; FAILED=1; fi
  }
  grep -E "PROBE" "$LOG" | sed 's/.*PROBE/  probe:/'
  if [[ "$(cat "$TMP_HOME/default-username")" == "''" ]]; then
    echo "ok   default username is empty"
  else
    echo "FAIL default username is $(cat "$TMP_HOME/default-username"), expected ''"; FAILED=1
  fi
  expect_probe 'fresh label="GH" state="Set your GitHub username to start."'
  expect_probe 'offline state="Unable to load @octocat."'
  expect_probe 'legacy-token-cleared=true'
  expect_probe 'met label="🔥 35 · 2/1" pending=false best="Personal best: 35 days"'
  expect_probe 'range-hint cut=false text="Public contributions from '
  expect_probe 'long-error-hint cut=false'
  expect_probe 'pending label="🔥 34 · 0/1" pending=true best="Personal best: 34 days"'
  expect_probe 'reminder 19:59 count=0'
  expect_probe 'reminder 20:00 count=1 title="Streak at risk" body="Your 34-day streak ends at midnight. 0/1 today."'
  expect_probe 'reminder 20:01 count=1 title="Streak at risk"'
  expect_probe 'reminder-met count=1 last-sent-today=true'
  expect_probe 'rollover label="🔥 34 · 0/1" pending=true'
  expect_probe 'local label="🔥 35 · 1/1" pending=false'
  expect_probe 'local-line="Local unpushed today: 1 (1 repo scanned)"'
  expect_probe 'cleared label="GH" state="Set your GitHub username to start." loaded=false'
  expect_probe 'menu-signal before-destroy=1 after-destroy=0'
  expect_probe 'done'
  # The clock error boundary must log the error with a stack frame, not just the message.
  if grep -A3 -F 'clock tick failed' "$LOG" | grep -qE 'probe clock failure' \
     && grep -A3 -F 'clock tick failed' "$LOG" | grep -qE '^[^ ]*@.*ui-probe@github-grid-tests/extension\.js:[0-9]+'; then
    echo "ok   clock error logged with stack trace"
  else
    echo "FAIL clock error not logged with a stack trace:"; grep -A3 -F 'clock tick failed' "$LOG" || echo "  (no log line)"; FAILED=1
  fi
  if [[ -n "$PREFS_ERRORS" ]]; then
    echo "FAIL preferences window logged errors:"; echo "$PREFS_ERRORS"; FAILED=1
  else
    echo "ok   preferences window opened with no markup or JS errors"
  fi
fi
if [[ "$FAILED" -ne 0 ]]; then
  echo "Shell runtime smoke test FAILED."
  exit 1
fi
echo "Shell runtime smoke test passed."
