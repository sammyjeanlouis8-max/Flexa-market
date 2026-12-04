# Native QA Evidence — `cursor/native-screens-qa-9d45`

## Environment blocker (2026-12-04 America/New_York)

This Cloud Agent VM has:

- No Android SDK / `ANDROID_HOME`
- No `adb` / emulator
- No iOS Simulator / `xcrun`
- No connected self-hosted worker with a device farm

Therefore **real native Android/iOS screenshots could not be captured in this run**.

Per mission rules:

- Web / browser screenshots are **not** accepted as native proof and were **not** placed in these folders.
- No APK / AAB / IPA / EAS Build / OTA was generated.

## Folder layout

- `android/<module>/` — intended for sequential native Android screenshots
- `ios/<module>/` — intended for sequential native iOS screenshots

Place files here after an authorized development-client session on emulator/device, e.g.:

`001-add-product-initial.png`
