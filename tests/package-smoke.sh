#!/usr/bin/env bash
# Builds the release zip into a temporary folder and checks its exact file list
# (README.md, extensions.gnome.org section: no compiled schema, no repo files).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT

"$ROOT_DIR/scripts/package.sh" "$OUT" >/dev/null

EXPECTED="contributionData.js
extension.js
localCommits.js
metadata.json
prefs.js
schemas/org.gnome.shell.extensions.github-grid.gschema.xml
stylesheet.css"
ACTUAL="$(unzip -Z1 "$OUT"/*.zip | grep -v '/$' | LC_ALL=C sort)"

if [ "$ACTUAL" != "$EXPECTED" ]; then
  echo "FAIL release zip contents (< expected, > actual):"
  diff <(echo "$EXPECTED") <(echo "$ACTUAL") || true
  exit 1
fi
echo "Package test passed."
