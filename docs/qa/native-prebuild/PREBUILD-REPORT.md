# Native pre-build hardening report

**Date:** 2026-12-04 (America/New_York)  
**Branch:** `cursor/native-prebuild-hardening-9d45`  
**Base tip:** `cursor/native-music-provider-fix-9d45` (includes unmerged PR #377)  
**`main` status:** behind native stack (~43 commits on signin line); this work is **not** cherry-picked onto bare `main`.

## 1) PR #377 verification

| Item | Result |
| --- | --- |
| PR | https://github.com/sammyjeanlouis8-max/Flexa-market/pull/377 |
| State | **OPEN — not merged** |
| CI | success (prior notification) |
| Included here? | Yes — this branch starts from #377 head (`aa021e59`) |

## 2) Corrections implemented

### i18n
- Added `artifacts/mobile/locales/extraEn.ts` (~780 keys) and merged into `T.en` via `LanguageContext`.
- Missing `t()` / `labelKey` coverage for Services / Beauty / Restaurant / Autoparts / media helpers → **0 remaining** vs `T.en+EXTRA_EN`.
- Other languages fall back to English through existing `t()` chain.

### Microphone / voice messaging
- New `lib/voiceRecorder.ts` (`Audio.requestPermissionsAsync` + `Audio.Recording`).
- Native chat `app/chat/[id].tsx`: record / stop-send, playback for audio bubbles.
- `uploadChatAudio` in `chatApi.ts`.
- `SafeWebView`: iOS mic request via expo-av for `/messages` and `/chat` (was Android-only).
- `app.json`: `NSMicrophoneUsageDescription` mentions voice messages; `UIBackgroundModes` includes `audio`.

### Permissions audit (static)
- iOS: camera, photo library (+ add), location when-in-use, microphone, Face ID — present.
- Android: CAMERA, RECORD_AUDIO, FINE/COARSE location — present.
- Runtime call sites: image picker / camera / location hubs / push / voice recorder / SafeWebView.

### Wallet removal
- `/wallet*` already unavailable.
- `/agents` and `/bnpl` now render `NativeWalletUnavailable` (were still functional).
- Regression tests updated/aligned.

### Tests / tooling
- New: `tests/i18nCoverage.test.js`, `tests/permissionsNative.test.js`.
- Updated stale assertions in marketplace/auth/policy/phase3b/phase3c/wallet tests.
- `npm run typecheck` — pass  
- `npx expo-doctor` — **18/18 pass**  
- `npm run release:check` — pass  
- All `artifacts/mobile/tests/*.js` — pass  

## 3) Testing method (important)

| Mode | What ran | Limitation |
| --- | --- | --- |
| **Browser / Expo web** (`127.0.0.1:8081`) | Route smoke via Puppeteer CDP + screenshots | Not a real iOS/Android permission dialog, camera, or mic hardware path |
| **Static / unit** | Source + Jest/node tests | Cannot prove device OS permission sheets |
| **True native device / emulator** | **BLOCKED** in this Cloud Agent VM (no Android SDK/emulator, no Mac/Xcode/iOS sim) | Voice mic grant, camera, gallery, location OS prompts **not** exercised on device |

## 4) Screenshot evidence

Under `docs/qa/native-prebuild/` and `/opt/cursor/artifacts/native-prebuild/`:

- `home.png`, `services.png` / `services-i18n.png`, `beauty.png`, `restaurant.png`, `autoparts-i18n.png`
- `music.png`, `wallet.png`, `agents.png`, `bnpl.png`, `admin.png`

## 5) Modified files (this branch)

- `artifacts/mobile/app/_layout.tsx` (inherited MusicPlayerProvider from #377)
- `artifacts/mobile/app.json`
- `artifacts/mobile/app/agents.tsx`, `app/bnpl.tsx`, `app/chat/[id].tsx`
- `artifacts/mobile/components/SafeWebView.tsx`
- `artifacts/mobile/context/LanguageContext.tsx`
- `artifacts/mobile/locales/extraEn.ts` (new)
- `artifacts/mobile/lib/chatApi.ts`, `lib/voiceRecorder.ts` (new)
- `artifacts/mobile/tests/*` (coverage + stale fixups)
- `docs/qa/native-prebuild/*`

## 6) Unresolved / residual

1. **PR #377 still unmerged** into `signin-layout-inset` / `main`.
2. **True device QA BLOCKED** — iOS mic prompt, voice send E2E, camera/gallery/location OS dialogs.
3. Non-English locale strings for hub keys still **English fallback** (not HT/FR translations).
4. Some hub note/category copy may still be generic humanized English where no in-code fallback existed.
5. Admin Flexa Control deep modules still require staff credentials (auth gate only verified).
6. Store / EAS build **not** produced (per instruction).

## 7) GO / NO-GO

### Recommendation: **NO-GO for store/TestFlight build**

**GO** for merging this hardening into the native integration line (after #377), continuing CI, and preparing a later authorized EAS build.

**NO-GO** for shipping a production native binary until:
1. #377 + this PR are merged into the intended release branch / `main` as needed  
2. At least one **real iOS device** pass for mic/voice + camera/gallery  
3. At least one **real Android device/emulator** pass for the same permissions  
4. Owner-authorized EAS build is explicitly requested  

### Why NO-GO is honest
Cloud Agent verified Expo web + static/CI only. Microphone permission and voice messaging cannot be fully certified without a physical/OS permission sheet.
