#!/usr/bin/env bash
# Every tracked shell script must be committed executable (mode 100755), or a
# fresh clone gets "permission denied". The working copy cannot tell us: this
# repo may live on a filesystem where git ignores file modes (core.fileMode=false).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

FAILED=0
while read -r mode _ _ path; do
  if [[ "$mode" == "100755" ]]; then
    echo "ok   $path ($mode)"
  else
    echo "FAIL $path is $mode in git, expected 100755"
    FAILED=1
  fi
done < <(git ls-files -s -- '*.sh')

if [[ "$FAILED" -ne 0 ]]; then
  echo "Repo mode test FAILED. Fix with: git update-index --chmod=+x <path>"
  exit 1
fi
echo "Repo mode test passed."
