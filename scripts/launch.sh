#!/bin/bash
# Slack Aggregator — one-click opener.
# The server is kept running by the launchd agent (see scripts/install-agent.sh).
# This script just opens the app window. It does NOT start or stop the server.

set -e

DIR="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${SA_PORT:-3147}"
APP_URL="http://localhost:$PORT"
LABEL="com.reactiongears.slack-aggregator"

bold="\033[1m"
green="\033[32m"
yellow="\033[33m"
dim="\033[2m"
reset="\033[0m"

# Quick reachability check. If the server isn't up, bail with a clear message
# rather than opening an error tab.
if ! curl -sfo /dev/null --max-time 2 "$APP_URL"; then
  echo -e "  ${yellow}⚠${reset}  Server unreachable at $APP_URL"
  if launchctl list 2>/dev/null | grep -q "$LABEL"; then
    echo "     launchd agent is registered; it may still be starting."
    echo "     Check log:  tail -20 $DIR/.slack-aggregator.log"
  else
    echo "     launchd agent is not installed."
    echo "     Install it:  bash $DIR/scripts/install-agent.sh"
  fi
  exit 1
fi

# Prefer Chrome --app (chromeless standalone window). Fall back to default browser.
if [ -d "/Applications/Google Chrome.app" ]; then
  osascript -e "do shell script \"/Applications/Google\\\\ Chrome.app/Contents/MacOS/Google\\\\ Chrome --app=$APP_URL --window-size=1200,800 &> /dev/null &\""
else
  open "$APP_URL" 2>/dev/null
fi

echo -e "  ${green}●${reset} Opened $APP_URL"
