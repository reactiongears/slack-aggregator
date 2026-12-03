#!/bin/bash
# Remove the launchd agent. The app will no longer auto-start at login
# and will not be kept alive. Your code and data are untouched.

set -eu

LABEL="com.reactiongears.slack-aggregator"
TARGET="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ -f "$TARGET" ]; then
  launchctl unload "$TARGET" 2>/dev/null || true
  rm -f "$TARGET"
  echo "  removed $TARGET"
else
  echo "  not installed ($TARGET missing)"
fi
