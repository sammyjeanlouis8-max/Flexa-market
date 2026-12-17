# Flexa Market — Production Audit & Remediation Progress

**Branch:** `audit/production-readiness-20261216`  
**Base (`main`):** `bad70828ee9adfc79aca7ce21654a81f7af2e1dc` (PR #742 squash merge of initial 54 Phase 1–2 files)  
**Consolidated Compare URL:** https://github.com/sammyjeanlouis8-max/Flexa-market/compare/main...audit/production-readiness-20261216?expand=1  
**Last Updated:** 2026-12-17  

---

## Non-Negotiable Constraints
1. **Flexa Music stays disabled** (`FLEXA_MUSIC_ENABLED !== "true"`).
2. **Flexa Restaurant stays merchant-managed** (`RESTAURANT_FLEXA_DELIVERY_ENABLED = false`; never assign restaurant orders to Flexa drivers; preserve Pickup, Delivery, Both).
3. Preserve all **54** prior validated files merged via PR #742 plus all subsequent commits in **one** consolidated PR targeting `main`.
4. **Never merge into `main`, deploy to DigitalOcean, publish EAS OTA updates, modify production data, or submit store binaries without explicit approval** (`deploy.yml` and `eas-update-preview.yml` auto-trigger on `push` to `main`).
5. Never invent test results; classify unavailable native environments (macOS/Xcode, Android SDK/emulator) as `NOT TESTED`.

---

## Completed Checkpoints

### Phase 1 & 2 — Core Security, Database, Payments, Restaurant Delivery & CI Build (Merged into `main` via PR #742, `559b54d61` / `bad70828e`)
- Hardened private storage proxy & IDV/KYC docs (`storage.ts`, `kyc.ts`, `sellerVerificationDocs.ts`, `driverDocAccess.ts`), RBAC & SQL parameterization (`credit-score.ts`, `loans.ts`, `ai-guardian.ts`, `seller-payouts.ts`, `bnpl.ts`, `vehicle-images.ts`), Auth/SSE/OTP/Selfie (`auth.ts`, `recovery.ts`, `index.ts`, `offers.ts`, `driverSelfie.ts`, `moncash-otp.ts`, `users.ts`, `transactions.ts`), Restaurant self-delivery isolation, Admin iframe sandbox (`Admin.tsx`, `AdminBroadcastPage.tsx`), `Sell.tsx` route fix, `WebViewController.swift`, and Windows build scripts.

### Phase 3 — Store Compliance, Services Native Payment Block, Web UI/UX & Isolated Runtime E2E (`f75a169a3`)
- `artifacts/api-server/src/routes/services.ts`: Blocked upfront digital/remote service Stripe payments on native binaries (`isDigitalServicesPaymentBlockedForUa` inside `createBookingCore` and `POST /services/bookings/:id/pay`).
- `artifacts/ios-native/Sources/PrivacyInfo.xcprivacy`: Added Apple Privacy Manifest (`UserDefaults` `CA92.1`).
- `artifacts/marketplace/src/components/Layout.tsx` & `PushNotificationsBanner.tsx`: Fixed global banner left-clipping under desktop `w-56` sidebar (`md:pl-56`) and localized push banner via `useTranslation()`.
- `artifacts/marketplace/src/pages/FlexaRestaurant.tsx`: Removed rigid `max-h-[240px]` causing `+ Add Restaurant` button overflow.
- `artifacts/marketplace/src/pages/ListingDetail.tsx`: Fixed `returnWindowDays >= 0` localization so zero-day markets (Haiti/DR) render `localizedReturnPolicy` cleanly in active UI language.
- `artifacts/marketplace/src/lib/promoVideoPlayerController.ts`, `AdaptiveVideoPlayer.tsx`, `BoostVideoOverlay.tsx`: Added `silenceOtherDocumentVideos()` to enforce single-video audio exclusivity on Web.
- `artifacts/mobile/app/sell.tsx` & `artifacts/mobile/components/seller/ListingEditor.tsx`: Added retry-safe `publishIdempotencyKeyRef` and one-tap `← Cover` photo reorder control.
- `artifacts/mobile/locales/beautyBarbershop{Fr,Ht,Es}.ts`: Completed all 119 missing Barbershop/Beauty keys (150/150 parity across EN/FR/HT/ES).
- `artifacts/api-server/src/app.ts`: Fixed SPA fallback (`res.sendFile("index.html", { root: publicDir })`).
- **Validated Results (`815a26356` / `f75a169a3`):**
  - `pnpm run typecheck`: PASS (`0` errors across all workspace packages)
  - `api-server` Vitest + FFmpeg 9.1 + Loopback HTTP: **264/264 files (2,011 passed, 1 skipped)**
  - Isolated PostgreSQL (`embedded-postgres` + `drizzle push-force`): **4/4 files (40/40 tests passed)**
  - Combined `api-server`: **268/268 files (2,051 passed, 1 skipped, 0 failed)**
  - `test:calculator`: **38/38 passed** | Mobile `release:check`: **47/47 files passed** | Release Gate `--mode pr`: **READY (`PASS=34 FAIL=0 MANUAL_REVIEW=7`)**
  - Isolated Production Build + Playwright Chromium E2E: **22/22 passed (`0` errors, 15 runtime PNGs captured)**

### Phase A — Web i18n Parity (`ht.ts`, `fr.ts`) & Pour Toi `7/2/1` + Cursor Tests (`981f4044a`)
- `artifacts/marketplace/src/i18n/locales/ht.ts`: Added all 54 missing keys (`sell.*`, `myDrafts.*`, `myBoosts.budgetLabel`, `adminApps.*`) -> **0 missing keys vs EN (`8,935` keys verified via esbuild)**.
- `artifacts/marketplace/src/i18n/locales/fr.ts`: Added all 252 missing keys (`sell.*`, `notifications.*`, `messages.*`, `booster.*`, `myDrafts.*`, `errors.restock`, `myBoosts.budgetLabel`, `adminAnalytics.vsYesterday`, `adminApps.*`, `driverApplyPro.*`, `driverDash.*`, `driverJob.*`) -> **0 missing keys vs EN (`8,940` keys verified via esbuild)**.
- `artifacts/api-server/src/tests/personalizedFeed.test.ts`: Added regression tests verifying `mixHomePicks` (`7` personalized / `2` popular / `1` recent), cold-start fallback, and cross-user/mode/country cursor rejection (**9/9 tests passed**).

### Phase B — Admin Panel Central Audit Trail & Vertical Report Moderation (`05a03a6da`)
- `artifacts/api-server/src/routes/restaurants.ts`: Wired central `logAdminAction` (`adminAuditLogsTable`) alongside `restaurantModerationLogsTable` on country updates, identity decide/revoke/request-documents, visibility (`hide`/`restore`/`remove`/`reactivate`), menu item moderation, application decisions, and restaurant suspensions.
- `artifacts/api-server/src/routes/beauty.ts`, `beautyApi.ts`, `AdminBeauty.tsx`: Wired central `logAdminAction` across all Beauty admin mutations (identity, business decisions, single/bulk service reject/delete, categories, countries), added `PATCH /api/beauty/admin/reports/:id/decide` (`requireAuth, requireModerator`), and wired `decideBeautyReport` moderation actions (`Resolved`/`Dismissed`/`Reviewing`) in `AdminBeauty.tsx`.
- `artifacts/api-server/src/routes/services.ts`, `servicesApi.ts`, `AdminServices.tsx`: Wired central `logAdminAction` across Services admin mutations (business decisions, categories, countries, identity decide), added `PATCH /api/services/admin/reports/:id/decide` (`requireAuth, requireSuperAdmin`), and wired `decideServicesReport` moderation actions in `AdminServices.tsx`.
- `artifacts/api-server/src/routes/autoparts.ts`: Wired central `logAdminAction` across AutoParts admin mutations (store review, listing review, store suspend, catalog moderate, report decide).
- `artifacts/api-server/src/tests/adminVerticalAudit.test.ts`: Verified `logAdminAction` + report-moderation wiring and unauthenticated `401` enforcement over loopback HTTP (`3/3` Vitest files, `19/19` tests passed; `@workspace/api-server` & `@workspace/marketplace` typechecks PASS).

### Phase C — Web Spanish Priority Coverage & Mobile Navigation / Keyboard Safety (`4b6a13444`)
- `artifacts/marketplace/src/i18n/locales/es.ts`: Added all missing user-facing & store-compliance priority keys across 24 namespaces (`cardCancellation`, `haitiCheckout`, `androidPurchasePolicy`, `authGate`, `nav`, `auth`, `listing`, `home`, `sell`, `notifications`, `profile`, `offers`, `messages`, `settings`, `booster`, `myDrafts`, `subscription.android`, `restriction`, `myBoosts`, `cart`, `flexCard`, `upload`, `adminAnalytics`, `adminApps`) -> **0 missing keys across all 24 priority namespaces**.
- `artifacts/mobile/app/support.tsx` & `artifacts/mobile/app/delete-account.tsx`: Wrapped support ticket compose `<Modal>` and in-app account deletion `<ScrollView>` in `KeyboardAvoidingView` + `keyboardShouldPersistTaps="handled"` so iOS/Android soft keyboards never occlude multi-line ticket or password confirmation inputs; verified all `AppDrawer.tsx` route hrefs exist under `artifacts/mobile/app/` and Music routes stay guarded by `<Stack.Protected guard={enabled}>`.

### Phase D — Runtime Rate-Limiter Fix, Badge Layout, Core i18n Cleanup & Full Final Validation (Current Checkpoint)
- `artifacts/api-server/src/routes/digitalServices.ts` & `src/tests/adminVerticalAudit.test.ts`: Scoped `digitalLimiter` strictly to `/services/digital` and `/services/hub` (previously mounted bare `router.use(digitalLimiter)` on global `/api`, leaking 90 req/60s `"Too many digital services requests."` onto `/search` and `/admin/*`); added regression assertion in `adminVerticalAudit.test.ts`.
- `artifacts/marketplace/src/components/ListingCard.tsx`: Moved `VIP`, `Sponsored` (`isBoosted`), and `Near You` badges into a single top-left `flex-wrap` container so `Sponsored` and `Near You` never overlap on compact search/product cards (verified in Chromium E2E bounding-box assertion and `search-desktop.png`).
- `artifacts/marketplace/src/i18n/locales/{en,fr,ht,es}.ts` & `artifacts/api-server/src/routes/homeBanners.ts`: Completed missing runtime `home.*`, `listing.*`, `sell.*`, `checkout.*`, `cart.*`, `payment.*`, `review.*`, `search.*`, `authGate.*`, `push.*`, `seo.*`, `videoProfile.title`, and `driverDash.myDeliveries` keys, separated `adminNav.moderation` (`Moderation`) from `adminNav.reports` (`Reports`), and localized official Tech hero fallback strings in `homeBanners.ts`.
- `artifacts/marketplace/src/pages/Admin.tsx` & `SupportAdminPanel.tsx`: Replaced hardcoded Creole country-switcher labels (`"Tout peyi"`, `"Haïti"`, `"Dominikani"`) with localized/English labels (`t("common.allCountries", { defaultValue: "All countries" })`, `"Haiti"`, `"Dominican Republic"`).
- **Final Post-Edit Validations:**
  - `pnpm run typecheck`: **PASS** (`0` errors across `typecheck:libs`, `api-server`, `marketplace`, `mobile`, `mockup-sandbox`, `scripts`)
  - `api-server` Vitest + FFmpeg 9.1 + Loopback HTTP: **265/265 non-DB files (`2,026` passed, `1` conditional skip excluding the 4 PG-only suites)**
  - Isolated PostgreSQL (`embedded-postgres` + `drizzle push-force`): **4/4 files (`40/40` tests passed)**
  - Combined `api-server`: **269/269 files (`2,066` passed, `1` conditional skip, `0` failed)**
  - `test:calculator`: **38/38 passed**
  - `@workspace/mobile` `release:check`: **47/47 files passed**
  - Isolated Production Build + Playwright Chromium E2E: **31/31 passed (`0` failed, `0` missing core i18n keys, `0` pageerrors)**
  - `flexa-release-gate --mode pr`: **READY (`PASS=34 FAIL=0 MANUAL_REVIEW=7`)**

---

## Blockers Requiring External Action (Do NOT Merge Unapproved)
1. **GitHub Consolidated PR (`audit/production-readiness-20261216` -> `main`)**: Built-in browser session is unauthenticated (`AUTH_REQUIRED`); open via external authenticated session at: https://github.com/sammyjeanlouis8-max/Flexa-market/compare/main...audit/production-readiness-20261216?expand=1
2. **macOS / Xcode iOS Native Build & Android SDK / Emulator Gradle Build**: Not available on Windows host -> `NOT TESTED` locally (`PrivacyInfo.xcprivacy`, `ios-native.yml`, and Android Gradle builds require CI / macOS / Android SDK runners).
3. **Production Deployment / Store Gate (`MANUAL_REVIEW`)**: Merging `main` automatically triggers DigitalOcean deployment (`deploy.yml`) and EAS preview OTA updates (`eas-update-preview.yml`). Also requires manual review of App Store Connect Privacy Nutrition Labels, Google Play Data Safety form, live `AUDD_API_TOKEN` production secret, device visual QA, and explicit user merge approval.
