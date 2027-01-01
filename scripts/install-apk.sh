#!/usr/bin/env bash
set -euo pipefail
apk="$1"
mkdir -p native-build/diagnostics
bt=$(find "$ANDROID_SDK_ROOT/build-tools" -maxdepth 1 -mindepth 1 -type d | sort -V | tail -1)
pkg=$("$bt/aapt" dump badging "$apk" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")
trap 'adb logcat -d -t 800 > native-build/diagnostics/logcat.txt || true; adb exec-out screencap -p > native-build/diagnostics/launch.png || true' EXIT
adb install -r "$apk" | tee native-build/diagnostics/install.txt
grep -Fx Success native-build/diagnostics/install.txt
adb shell am start -W -n "$pkg/tv.almukhbity.app.MainActivity" | tee native-build/diagnostics/launch.txt
grep -q 'Status: ok' native-build/diagnostics/launch.txt
sleep 12
adb shell pidof "$pkg"
adb shell dumpsys activity activities | grep -E "(mResumedActivity|topResumedActivity).*${pkg//./\\.}"
echo "Installed and launched $pkg on Android emulator."
