# Native pre-build GO/NO-GO report (final)

**Date:** 2026-12-04 (America/New_York)  
**PR:** https://github.com/sammyjeanlouis8-max/Flexa-market/pull/378  
**Head:** `cursor/native-prebuild-hardening-9d45`  
**CI (#378):** **PASS** — `Verify iOS release inputs` (Mobile release preflight)

## 1) Target branch of PR #378

| Field | Value |
| --- | --- |
| Base | **`cursor/signin-layout-inset-9d45`** |
| Head | `cursor/native-prebuild-hardening-9d45` |
| Mergeable | MERGEABLE |
| Not targeting | `main` (directly) |

## 2) Integration into `main` without losing #377 / prior work

| Check | Result |
| --- | --- |
| #377 merge commit `3ce1fbe3` ancestor of #378 head | **YES** |
| #377 present on `signin-layout-inset` | **YES** |
| Commits on #378 head not in `main` | **45** (full native stack + #378) |

**Safe path (no loss):**
1. Merge **#378 → `signin-layout-inset-9d45`** (includes #377 already).
2. Later merge **`signin-layout-inset-9d45` → `main`** as a dedicated integration PR (or stacked release), so the ~45-commit native line lands together.

**Unsafe / not done:** retargeting #378 alone onto `main` without the parent stack would either fail or drop intermediate native commits unless the full ancestry is included.

## 3) iOS `NSMicrophoneUsageDescription` (generated config)

- Source of truth: `artifacts/mobile/app.json` → `expo.ios.infoPlist`
- Value: *“Flexa Market uses your microphone to record voice messages in chat and short video clips of items you want to sell.”*
- Confirmed via **`npx expo config` / introspect** (Expo merges this into generated `Info.plist` at prebuild).
- Checked-in `ios/` folder: **absent** (CNG / prebuild-on-EAS); therefore verification is via Expo resolved config, not a committed plist.
- `UIBackgroundModes` includes **`audio`**.

## 4) Android `RECORD_AUDIO`

- `expo.android.permissions` includes **`android.permission.RECORD_AUDIO`**
- Also present: `CAMERA`, `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`
- Confirmed via Expo resolved config / introspect.

## 5) Translation keys (EN + HT + FR + ES)

| Locale file | Keys |
| --- | --- |
| `locales/extraEn.ts` | **782** |
| `locales/extraHt.ts` | **782** (parity) |
| `locales/extraFr.ts` | **782** (parity) |
| `locales/extraEs.ts` | **782** (parity) |

- Merged in `LanguageContext` via `Object.assign` onto `T.en` / `T.ht` / `T.fr` / `T.es`
- `tests/i18nCoverage.test.js` asserts key-count parity + required hub keys
- Used `t()` / `labelKey` keys missing from EN+EXTRA: **0**
- Note: HT/FR/ES hub strings are glossary/phrase translations (not a full human linguistic review of every long sentence)

## 6) Native wallet inaccessible

Static + regression audit **PASS**:
- Drawer: no `/wallet`, `/agents`, `/bnpl` consumer entries; no balance fetch
- Profile: no wallet href / balance fetch
- Routes: `wallet*`, `flex-card-repay`, `bnpl`, `agents` → `NativeWalletUnavailable`
- `nativePath` remaps wallet deep links; notifications do not return bare `/wallet`
- Checkout: no `paymentMethod: "wallet"` / `cartCheckout`
- `walletRemovalNative.test.js` OK

## 7) Tooling / regression

| Check | Result |
| --- | --- |
| GitHub CI `Verify iOS release inputs` | **PASS** |
| `npx expo-doctor` | **18/18 PASS** |
| `npm run typecheck` | **PASS** |
| `npm run release:check` | **PASS** |
| All `artifacts/mobile/tests/*.js` | **PASS** |

## 8) Testing distinction

| Mode | Status |
| --- | --- |
| Expo web / browser smoke | Done earlier (hubs, wallet shells, music) |
| Static / unit / CI | **PASS** |
| **True iOS/Android device** (OS permission sheets for mic/camera/gallery/location) | **BLOCKED** in this Cloud Agent VM |

## 9) GO / NO-GO

### Merge of #378 into `signin-layout-inset`: **GO**
CI green, #377 retained, permissions + i18n + wallet regressions green.

### Store / TestFlight / EAS binary: **NO-GO**
Do **not** generate an EAS build yet. Remaining gates:
1. Merge #378 → signin  
2. Plan `signin` → `main` integration so the 45-commit stack is not lost  
3. Real-device mic/camera/gallery/location pass  
4. Explicit owner authorization for EAS  

**EAS build:** not generated (per instruction).
