#!/usr/bin/env bash
# Runs a hook with whichever Python 3 exists (python3 on Linux/macOS, often python on Windows).
for p in python3 python; do
  if command -v "$p" >/dev/null 2>&1 && "$p" -c '' >/dev/null 2>&1; then exec "$p" "$@"; fi
done
exit 0  # no Python: let the tool call through rather than break the session
