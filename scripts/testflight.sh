#!/bin/sh
set -e
ROOT=$(pwd)
mkdir -p "$ROOT/.build-logs"
export SOURCEMAP_FILE="$ROOT/.build-logs/main.jsbundle.map"
cd apps/mobile/ios
BUILD=$(date +%Y%m%d%H%M)
xcrun agvtool new-version -all "$BUILD"
xcodebuild -workspace BetterRSS.xcworkspace -scheme BetterRSS -configuration Release \
  -destination 'generic/platform=iOS' -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -exportOptionsPlist ExportOptions.plist -exportPath ../../../.build-logs/export \
  -allowProvisioningUpdates

echo "Build $BUILD exported. JS source map: $SOURCEMAP_FILE (upload it to PostHog, see docs/testflight.md)"
