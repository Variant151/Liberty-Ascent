#!/usr/bin/env bash
# Brings main up to the given beta commit. Run from a checkout of main.
# Fast-forwards when it can. If main has commits of its own, merges them and
# stops on a conflict without changing main.
set -euo pipefail

sha="${1:?usage: copy-beta-to-main.sh <beta commit>}"

if ! git -c user.name="github-actions[bot]" \
  -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  merge --ff --no-edit -m "Copy beta to main" "$sha"; then
  git merge --abort || true
  echo "::error::main has its own changes that conflict with beta. Merge main into beta, fix the conflict there, and push beta again."
  exit 1
fi
git push origin HEAD:main
