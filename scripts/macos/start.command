#!/bin/bash
# Double-clickable macOS launcher (Finder). Delegates to start.sh.
cd "$(dirname "$0")" || exit 1
exec ./start.sh
