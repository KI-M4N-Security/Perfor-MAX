#!/usr/bin/env bash
# Starts the Perfor-MAX API and web app on macOS, then opens the browser.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

if [ ! -d server/node_modules ] || [ ! -d web/node_modules ]; then
  echo "Dependencies are missing. Running install first…"
  "$ROOT/scripts/macos/install.sh"
fi

cleanup() {
  [ -n "${API_PID:-}" ] && kill "$API_PID" 2>/dev/null || true
  [ -n "${WEB_PID:-}" ] && kill "$WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting Perfor-MAX…"
(cd server && npm run dev) &
API_PID=$!
(cd web && npm run dev -- --host 0.0.0.0) &
WEB_PID=$!

# Open the dashboard once Vite is likely ready.
( sleep 3; open "http://localhost:5173" 2>/dev/null || true ) &

echo "API: http://localhost:8787"
echo "Web: http://localhost:5173"
echo "Press Ctrl+C to stop."

wait
