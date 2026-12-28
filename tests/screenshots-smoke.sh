#!/usr/bin/env bash
# Runs scripts/screenshots.sh into a temporary folder and checks it produced the
# two README images: valid PNGs of the expected sizes, popup hint not cut off.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
FAILED=0

LOG_OUT="$("$ROOT_DIR/scripts/screenshots.sh" "$OUT" 2>&1)" || { echo "$LOG_OUT"; echo "FAIL screenshots.sh exited non-zero"; exit 1; }
grep -q 'hint-cut=false' <<<"$LOG_OUT" && echo "ok   popup hint not cut off" || { echo "FAIL popup hint cut off"; FAILED=1; }

# PNG width/height live in the IHDR chunk at bytes 16-23 (big-endian).
png_size() {
  local hex
  hex="$(od -An -tx1 -j16 -N8 "$1" | tr -d ' \n')"
  echo "$((16#${hex:0:8}))x$((16#${hex:8:8}))"
}

for spec in "dropdown.png:600:400" "parameters.png:600:1300"; do
  IFS=: read -r name min_w min_h <<<"$spec"
  file="$OUT/$name"
  if [ ! -s "$file" ] || [ "$(head -c8 "$file" | od -An -tx1 | tr -d ' \n')" != "89504e470d0a1a0a" ]; then
    echo "FAIL $name missing or not a PNG"; FAILED=1; continue
  fi
  size="$(png_size "$file")"; w="${size%x*}"; h="${size#*x}"
  if [ "$w" -ge "$min_w" ] && [ "$h" -ge "$min_h" ]; then
    echo "ok   $name is a PNG ($size)"
  else
    echo "FAIL $name is $size, expected at least ${min_w}x${min_h}"; FAILED=1
  fi
done

if [ "$FAILED" -ne 0 ]; then
  echo "Screenshot test FAILED."
  exit 1
fi
echo "Screenshot test passed."
