#!/bin/sh
set -e
cd apps/mobile/ios
BUILD=$(date +%Y%m%d%H%M)
xcrun agvtool new-version -all "$BUILD"
xcodebuild -workspace BetterRSS.xcworkspace -scheme BetterRSS -configuration Release \
  -destination 'generic/platform=iOS' -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -allowProvisioningUpdates archive
xcodebuild -exportArchive -archivePath ../../../.build-logs/BetterRSS.xcarchive \
  -exportOptionsPlist ExportOptions.plist -exportPath ../../../.build-logs/export \
  -allowProvisioningUpdates
