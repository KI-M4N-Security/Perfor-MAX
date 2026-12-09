#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
(cd "$ROOT/server" && npm run dev) &
PID1=$!
(cd "$ROOT/web" && npm run dev -- --host 0.0.0.0) &
PID2=$!
trap "kill $PID1 $PID2 2>/dev/null || true" EXIT
echo "Server: http://localhost:8787"
echo "Web:    http://localhost:5173"
wait
