#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="$ROOT_DIR/github-grid@walidozich"
OUT_DIR="${1:-$ROOT_DIR/dist}"
STAGE_DIR="$(mktemp -d)"

mkdir -p "$OUT_DIR"
OUT_DIR="$(cd "$OUT_DIR" && pwd)"
ZIP_PATH="$OUT_DIR/github-grid@walidozich.shell-extension.zip"

cleanup() {
  rm -rf "$STAGE_DIR"
}

trap cleanup EXIT

mkdir -p "$STAGE_DIR/schemas"

cp "$EXT_DIR/metadata.json" "$STAGE_DIR/metadata.json"
cp "$EXT_DIR/extension.js" "$STAGE_DIR/extension.js"
cp "$EXT_DIR/prefs.js" "$STAGE_DIR/prefs.js"
cp "$EXT_DIR/stylesheet.css" "$STAGE_DIR/stylesheet.css"
cp "$EXT_DIR/contributionData.js" "$STAGE_DIR/contributionData.js"
cp "$EXT_DIR/localCommits.js" "$STAGE_DIR/localCommits.js"
cp "$EXT_DIR/schemas/org.gnome.shell.extensions.github-grid.gschema.xml" \
  "$STAGE_DIR/schemas/org.gnome.shell.extensions.github-grid.gschema.xml"

# Validate the schema, but don't ship the compiled binary - EGO compiles
# schemas itself and flags pre-compiled gschemas.compiled in submissions.
glib-compile-schemas --strict "$STAGE_DIR/schemas"
rm -f "$STAGE_DIR/schemas/gschemas.compiled"

rm -f "$ZIP_PATH"
(cd "$STAGE_DIR" && zip -qr "$ZIP_PATH" .)
