#!/bin/bash
# Install (or reinstall) the launchd agent that keeps the Slack Aggregator
# server running at all times. Safe to run repeatedly — it unloads any
# existing version first.

set -eu

DIR="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.reactiongears.slack-aggregator"
TEMPLATE="$DIR/scripts/com.reactiongears.slack-aggregator.plist"
TARGET="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ ! -f "$TEMPLATE" ]; then
  echo "error: template not found at $TEMPLATE" >&2
  exit 1
fi

mkdir -p "$HOME/Library/LaunchAgents"

# Unload any existing version so the new plist is picked up cleanly.
if launchctl list | grep -q "$LABEL"; then
  echo "  unloading existing agent..."
  launchctl unload "$TARGET" 2>/dev/null || true
fi

# Render the template with this project's absolute path baked in.
sed "s#__SA_DIR__#$DIR#g" "$TEMPLATE" > "$TARGET"

echo "  installed plist at $TARGET"

launchctl load -w "$TARGET"
echo "  loaded agent $LABEL"
echo
echo "The server will now start at login and auto-restart if it crashes."
echo "Check status:  launchctl list | grep $LABEL"
echo "View log:      tail -f $DIR/.slack-aggregator.log"
echo "Uninstall:     bash $DIR/scripts/uninstall-agent.sh"
