#!/bin/bash
# Build "Slack Aggregator.app" as a thin Electron shell around the Next.js
# server run by the launchd agent (http://localhost:3147).
#
# The shell needs no node_modules at runtime, so instead of electron-builder
# (which hangs on this machine) we assemble the bundle directly from the
# prebuilt Electron.app: copy it, drop our compiled main/preload into
# Resources/app, rebrand Info.plist, set the icon, and ad-hoc sign.

set -euo pipefail

DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$DIR"

APP_NAME="Slack Aggregator"
BUNDLE_ID="com.reactiongears.slack-aggregator"
OUT_DIR="$DIR/release/mac-arm64"
APP="$OUT_DIR/$APP_NAME.app"
ELECTRON_APP="$DIR/node_modules/electron/dist/Electron.app"
APP_VERSION="$(node -p 'require("./package.json").version')"
PLIST="$APP/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$PLIST"; }

[ -d "$ELECTRON_APP" ] || { echo "✗ $ELECTRON_APP missing — run npm install"; exit 1; }

echo "▸ Compiling main process"
npm run --silent electron:main

echo "▸ Assembling bundle"
rm -rf "$APP"
mkdir -p "$OUT_DIR"
ditto "$ELECTRON_APP" "$APP"

RES="$APP/Contents/Resources"
rm -f "$RES/default_app.asar"
mkdir -p "$RES/app"
cp -R dist-electron "$RES/app/dist-electron"
cat > "$RES/app/package.json" <<EOF
{
  "name": "slack-aggregator",
  "productName": "$APP_NAME",
  "version": "$APP_VERSION",
  "main": "dist-electron/electron/main.js"
}
EOF

echo "▸ Icon"
ICONSET="$(mktemp -d)/icon.iconset"
mkdir -p "$ICONSET"
SRC_ICON="public/icon-512.png"
for s in 16 32 128 256 512; do
  sips -z $s $s "$SRC_ICON" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  d=$((s * 2))
  [ $d -le 512 ] && sips -z $d $d "$SRC_ICON" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$RES/app-icon.icns"
rm -f "$RES/electron.icns"

echo "▸ Info.plist"
pb "Set :CFBundleName $APP_NAME"
pb "Set :CFBundleDisplayName $APP_NAME" 2>/dev/null || pb "Add :CFBundleDisplayName string $APP_NAME"
pb "Set :CFBundleIdentifier $BUNDLE_ID"
pb "Set :CFBundleIconFile app-icon.icns"
pb "Set :CFBundleShortVersionString $APP_VERSION"
pb "Set :CFBundleVersion $APP_VERSION"
# Default notification style = Alerts (stay until dismissed).
pb "Delete :NSUserNotificationAlertStyle" 2>/dev/null || true
pb "Add :NSUserNotificationAlertStyle string alert"
pb "Delete :LSApplicationCategoryType" 2>/dev/null || true
pb "Add :LSApplicationCategoryType string public.app-category.productivity"

echo "▸ Signing (ad-hoc)"
codesign --force --deep --sign - "$APP" 2>&1 | grep -v "replacing existing signature" || true
codesign --verify --deep "$APP"

echo "✓ Built: $APP"
