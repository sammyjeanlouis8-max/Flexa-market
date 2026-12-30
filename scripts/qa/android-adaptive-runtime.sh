#!/usr/bin/env bash
set -euo pipefail
APK=artifacts/mobile/android/app/build/outputs/apk/release/app-release.apk
PACKAGE=com.flexamarket.app
adb install "$APK"
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$PACKAGE/.MainActivity"

capture() {
  sleep 15
  adb shell pidof "$PACKAGE"
  adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity' | grep -F "$PACKAGE"
  adb exec-out screencap -p > "$RUNNER_TEMP/flexa-android16-$1.png"
}

capture phone
# An effective smallest width of ~1066dp exercises the >=600dp adaptive
# layout path without bypassing Android 16's universal resize behaviour.
adb shell wm size 1600x2560
adb shell wm density 240
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0
capture tablet-portrait
adb shell settings put system user_rotation 1
capture tablet-landscape
python3 - "$RUNNER_TEMP" <<'PY'
import pathlib, struct, sys
root = pathlib.Path(sys.argv[1])
def dimensions(name):
    with (root / f"flexa-android16-{name}.png").open("rb") as image:
        header = image.read(24)
    assert header.startswith(b"\x89PNG\r\n\x1a\n"), name
    return struct.unpack(">II", header[16:24])
w, h = dimensions("tablet-portrait")
assert h > w >= 1500, (w, h)
w, h = dimensions("tablet-landscape")
assert w > h >= 1500, (w, h)
PY
adb shell wm size reset
adb shell wm density reset
adb shell settings put system accelerometer_rotation 1
