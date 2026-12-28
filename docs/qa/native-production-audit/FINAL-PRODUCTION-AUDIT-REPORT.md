# Flexa Market — Final Native Production Audit (Correction Branch)

**Date:** 2026-12-05 (America/New_York)  
**Branch:** `cursor/native-production-audit-9d45` (from `origin/main` + signin native tree)  
**Decision:** **NO-GO for production build**

## Platform reality (mandatory)

| Platform | Available? | Status |
| --- | --- | --- |
| Android emulator / device | **NO** (`adb`/`emulator` not installed) | **NOT TESTED** (real native) |
| iOS Simulator / device | **NO** (Linux Cloud Agent, no Xcode) | **NOT TESTED** (real native) |
| Expo web `127.0.0.1:8081` | YES | Surrogate UI/route smoke only — **not** real native evidence |
| Authenticated 2-account chat / staff admin | NO credentials in this run | **NOT TESTED** / BLOCKED |

Never treat Expo-web screenshots as real Android/iOS screenshots.

---

## 1) Branch strategy

- Started from **latest `main`** (`b1d027c8`).
- Brought current native mobile + QA from `cursor/signin-layout-inset-9d45` (includes #376–#380) onto main to preserve legitimate corrections (main alone was missing ~392 native files / verticals).
- Full git merge of signin → main was aborted due to large conflicts outside mobile; mobile tree was checked out from the signin tip intentionally.

---

## 2) Screen inventory

| Metric | Count |
| --- | --- |
| Native Expo Router screens discovered (route files) | **246** |
| Mobile test files under `artifacts/mobile/tests` | **32** (27 historical + new) |
| Expo-web routes smoke-opened this run | **16** |

Inventory artifact: `docs/qa/native-production-audit/` + `/tmp/native-inventory.json`.

---

## 3) Corrections applied

| ID | Severity | Change |
| --- | --- | --- |
| WALLET-REDIRECT | P0 | All wallet / FM Card / BNPL / agents native routes **Redirect → `/orders`** (no wallet UI copy) |
| WALLET-DEEPLINK | P0 | `nativePath` + notification deep-links map wallet → `/orders` |
| SUPPORT-NO-VOICE | P0 | Support chats hide mic + block `onToggleRecord` via `conversationType`; mic stays hidden until conversation meta loads (no flash) |
| WALLET-NOTIF | P0 | `wallet_recharged` / transfer notification deep-links → `/orders` (not settings/payments) |
| REST-PAY | P1 | Restaurant checkout uses `presentRestaurantPayment`; clears cart after payment path |
| DELIVERY-ID | P1 | Delivery tracking clears loading when `id` missing |
| I18N-SCREENS | P2 | KYC / Subscription / Website wire `useLanguage` |
| PERMS-COPY | P2 | Camera/photo permission strings mention Restaurant & Beauty |
| ORDERS-COPY | P2 | Orders empty state no longer mentions Flexa Wallet |
| TESTS-PREFLIGHT | P1 | `npm run test:preflight` / `release:check` runs regression suite; obsolete tests corrected |

---

## 4) Expo-web smoke (surrogate)

Source: `/opt/cursor/artifacts/native-prod-audit/SMOKE.json`

| Route | Result |
| --- | --- |
| `/` | PASS |
| `/restaurant` `/beauty` `/services` `/autoparts` `/videos` `/music` `/admin` | PASS |
| `/orders` `/wholesale` `/support` `/chat/1` `/auth/login` | PASS_GATE (auth) |
| `/wallet` `/agents` `/bnpl` | PASS — land on auth/login (orders auth gate); **no wallet UI** |

---

## 5) Test execution

| Suite | Result |
| --- | --- |
| `node scripts/run-mobile-tests.mjs` (preflight) | **PASS** (13+ files) |
| Expo Doctor | **18/18 PASS** |
| Mobile TypeScript | **PASS** |
| `release-preflight.mjs` | **PASS** |
| All `tests/*` files | **24 PASS / 8 FAIL** (remaining obsolete layout/photo/music expectations — tracked as P2) |

New tests: `supportChatNoVoice.test.js`; updated `walletRemovalNative`, `criticalNativeDeepLinks`, `phase3b`, `phase3eKyc`, `nativeScreensI18n`, `restaurantCheckoutCart`, `seduireBeautyCategories`.

---

## 6) Module audit summary

| Module | Expo-web | Real device | Notes |
| --- | --- | --- | --- |
| Marketplace | Partial PASS | NOT TESTED | Auth-gated sell/checkout |
| Wholesale | PASS_GATE | NOT TESTED | |
| Restaurant | PASS + pay wiring fix | NOT TESTED | Stripe PaymentSheet needs native binary |
| Beauty | PASS | NOT TESTED | |
| Services | PASS | NOT TESTED | |
| Auto Parts | PASS | NOT TESTED | |
| Videos / Boost | PASS / GATE | NOT TESTED | IAP still blocked by design |
| Messaging / Support | GATE; support no-voice coded | NOT TESTED | 2-account voice sync NOT TESTED |
| Admin | Gate / shell | NOT TESTED | Staff accounts required |
| Driver / Delivery | Partial code fixes | NOT TESTED | |
| Checkout / Subscriptions | Stripe-only native | NOT TESTED | |

---

## 7) Store compliance (static)

- Stripe card checkout on native; wallet pay removed from mobile UX.
- iOS mic + Android `RECORD_AUDIO` + `UIBackgroundModes: audio` present.
- Broad Android media permissions remain blocked in `app.json`.
- Subscription screen does not call wallet-pay.
- **Real App Review / Play review evidence: NOT TESTED** without authorized binaries.

---

## 8) Totals

| Metric | Value |
| --- | --- |
| Screens discovered | 246 |
| Screens opened (Expo-web) | 16 |
| Screens passed (Expo-web / gate) | 16 |
| Real Android/iOS screens tested | **0 (NOT TESTED)** |
| Bugs corrected this branch | 8 clusters |
| Remaining release blockers | Real-device QA; staff/admin E2E; 2-account chat; remaining obsolete tests |

---

## 9) GO / NO-GO

### Production build / store submit: **NO-GO**
No real Android emulator or iOS simulator evidence. Cloud Agent cannot authorize production readiness.

### Internal testing build (after your explicit EAS authorization): **CONDITIONAL**
Code corrections on this branch are ready for an **authorized internal** EAS build so real-device permission/chat/payment QA can proceed. Do **not** submit to App Store / Play until that evidence exists and you approve.

### Infrastructure
Preserved: DigitalOcean App Platform, DO PostgreSQL, Wasabi, Stripe, existing auth. **No Neon.** No EAS build started.
