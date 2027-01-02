#!/usr/bin/env bash
set -euo pipefail
apk="$1"
# Install build tools 35+ by Flutter/runner before this step; detect most recent.
bt=$(find "$ANDROID_SDK_ROOT/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -1)
"$bt/apksigner" verify --verbose --print-certs "$apk"
"$bt/zipalign" -c -P 16 4 "$apk"
"$bt/aapt" dump badging "$apk" | tee /tmp/alm-apk-metadata.txt
# A universal APK must contain ARM and x86_64 Flutter libraries.
for abi in arm64-v8a armeabi-v7a x86_64; do
  unzip -Z1 "$apk" | grep -Fx "lib/$abi/libflutter.so"
done
grep -E "package: name='tv\.almukhbity\.(pilot\.v123|app)' versionCode='9'" /tmp/alm-apk-metadata.txt
unzip -tq "$apk"
sha256sum "$apk"
