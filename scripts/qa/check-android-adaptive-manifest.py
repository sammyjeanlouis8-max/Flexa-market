"""Inspect the packaged Android manifest, not merely the Expo source config."""
import sys
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
root = ET.parse(sys.argv[1]).getroot()
app = root.find("application")
assert app is not None
activities = {a.get(ANDROID + "name"): a for a in app.findall("activity")}
launcher = next(a for name, a in activities.items() if name and name.endswith(".MainActivity"))
scanner = activities["com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity"]
for activity in (launcher, scanner):
    # apkanalyzer can print enum values numerically: unspecified = -1.
    assert activity.get(ANDROID + "screenOrientation") in (None, "unspecified", "-1", "0xffffffff"), activity.attrib
    assert activity.get(ANDROID + "resizeableActivity") != "false", activity.attrib
assert launcher.get(ANDROID + "resizeableActivity") == "true", launcher.attrib
assert app.get(ANDROID + "resizeableActivity") != "false", app.attrib
assert scanner.get(ANDROID + "exported") != "true", "Scanner delegate must not be exported"
print("Verified adaptive launcher and ML Kit delegate in packaged APK")
