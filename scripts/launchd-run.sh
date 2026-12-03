#!/bin/bash
# Entry point for the launchd agent.
# Runs the Next.js production server in the foreground so launchd can
# supervise it. launchd's KeepAlive will restart it automatically if it
# crashes or exits unexpectedly. Never daemonize here.

set -eu

DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"

# launchd provides only a minimal PATH. Add Homebrew + Node locations
# explicitly so `npm`, `node`, and `curl` resolve.
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$PATH"

PORT="${SA_PORT:-3147}"

# First-run build: if .next/BUILD_ID is missing, build once.
# Subsequent runs skip this and start instantly.
if [ ! -f "$DIR/.next/BUILD_ID" ]; then
  echo "[launchd] no build found; running npm run build..."
  npm run build
  echo "[launchd] build complete"
fi

echo "[launchd] starting next start on port $PORT at $(date)"
exec node_modules/.bin/next start -p "$PORT"
