# Native Screens QA — Blockers

Branch: `cursor/native-screens-qa-9d45`  
Date: 2026-12-04 (America/New_York)

## BLOCKED — Physical native device / emulator testing

| Blocker | Detail |
|---|---|
| No Android emulator | `adb` missing, `ANDROID_HOME` empty |
| No iOS simulator | Linux host; no Xcode / Simulator |
| No self-hosted device worker | `list-self-hosted-workers` returned 0 |
| No new build allowed | Mission forbids APK/AAB/IPA/EAS/OTA |

**Status:** `NEW NATIVE BUILD REQUIRED` only if a future authorized build is needed to install updated JS/native modules on a physical/dev client. Existing Expo `developmentClient` profiles exist in `eas.json`, but launching them was not possible here without a device/emulator.

## PARTIALLY VERIFIED — Source / merge / automated checks

Executable without a device:

- Branch consolidation of recent native work
- Native vs WebView inventory
- Wallet navigation removal + deep-link soft-block
- TypeScript / unit tests where runnable

## Wallet removal correction (this run)

Confirmed FAIL then FIXED in source:

- Drawer Wallet / Promo Account entries removed
- Settings Payments no longer links to wallet/transfer/FM Card/MonCash
- `/wallet`, `/wallet-transfer`, `/wallet-card`, `/wallet-cashout`, `/wallet-history`, `/flex-card-repay` render `NativeWalletUnavailable`

Retest on device still required.
