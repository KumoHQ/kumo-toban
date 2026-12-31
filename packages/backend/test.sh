#!/bin/sh
# Every test file, four at a time. Most are plain scripts that throw when a check
# fails; the ones that import bun:test need its runner.
cd convex || exit 1 # away from .env.local, which bun would load
find . -name '*.test.ts' | xargs -n 1 -P 4 sh -c '
  if grep -q bun:test "$0"; then set -- test "$0"; else set -- "$0"; fi
  out=$(bun "$@" 2>&1) || { echo "FAILED $0"; echo "$out" | tail -20; exit 1; }
'
