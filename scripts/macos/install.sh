#!/usr/bin/env bash
# Perfor-MAX macOS installer: verifies Node, installs deps, sets executable bits.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

say() { printf '\033[1;36m%s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m%s\033[0m\n' "$*"; }
fail() { printf '\033[1;31m%s\033[0m\n' "$*" >&2; exit 1; }

say "Perfor-MAX · macOS setup"
say "Repository: $ROOT"

if ! command -v node >/dev/null 2>&1; then
  fail "Node.js was not found. Install Node 20+ (recommended: 'brew install node' or nvm) and re-run."
fi
if ! command -v npm >/dev/null 2>&1; then
  fail "npm was not found. Reinstall Node.js (which includes npm) and re-run."
fi

NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  fail "Node.js $NODE_MAJOR detected; Node 20+ is required (22 LTS recommended)."
fi
say "Node $(node -v) · npm $(npm -v) · arch $(node -p 'process.arch')"

if [ "$(uname -m)" = "arm64" ] && [ "$(node -p 'process.arch')" = "x64" ]; then
  warn "This shell is running an x64 Node under Rosetta on Apple Silicon."
  warn "For maximum performance install a native arm64 Node (brew install node, or nvm install 22)."
fi

chmod +x scripts/macos/*.sh scripts/macos/*.command 2>/dev/null || true

say "Installing server dependencies…"
if [ -f server/package-lock.json ]; then
  npm --prefix server ci --no-audit --no-fund
else
  npm --prefix server install --no-audit --no-fund
fi

say "Installing web dependencies…"
if [ -f web/package-lock.json ]; then
  npm --prefix web ci --no-audit --no-fund
else
  npm --prefix web install --no-audit --no-fund
fi

say "Done. Start the app with:"
echo "  ./scripts/macos/start.command     # double-clickable in Finder"
echo "  ./scripts/macos/start.sh          # from Terminal"
echo "  npm run dev                        # from the repo root"
echo
echo "Then open http://localhost:5173"
