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

### Phase E — Pro-Max Production Corrections: Self-Interaction Block, Single Country Source of Truth, Wholesale PDP UX, i18n & Currency Formatting (`4762f4a57`, `9224def6d`, `aff1d60e1`, `5c2f38bc0`, `8b4abf966`)
- **P0 Self-Messaging, Inquiry, Quote & Push Notification Integrity (`SELF_INTERACTION_NOT_ALLOWED`):**
  - Removed Super Admin & Staff self-chat bypasses in `artifacts/api-server/src/routes/wholesale.ts` (`POST /wholesale/conversations`, `POST /wholesale/inquiries`) and `autoparts.ts`; added uniform `400 SELF_INTERACTION_NOT_ALLOWED` guards in `wholesaleQuotes.ts` (`ensureConversation`, `/wholesale/quote-requests`, `/wholesale/quotations`), `messages.ts` (`POST /conversations`, plus blocking `POST /conversations/:id/messages` on legacy `buyerId === sellerId` conversations), `agents.ts`, `beauty.ts`, `services.ts`, `restaurants.ts`, and `digitalServices.ts`.
  - Guarded message notification inserts + WebPush + ExpoPush in `messages.ts` so `recipientId === senderId` is impossible, and normalized sender language handling for `es`/`ht`/`fr`/`en`.
  - Removed Web Super Admin `isSa` self-chat bypass in `artifacts/marketplace/src/pages/WholesaleProduct.tsx`, hid buyer-only actions (`Request quote`, `Message supplier`, `Compare`, `Report`, `Block`, `Favorite`) on owned listings across Web (`WholesaleProduct.tsx`, `WholesaleProductActions.tsx`) and Native (`artifacts/mobile/app/wholesale/products/[id].tsx`), and added owner actions (`Edit listing`, `My wholesale`/`Seller Center`, `Inventory`, `Hide`/`Republish listing`, `Delete listing` with confirmation).
  - Replaced misleading `"Description du dépôt (facultatif)"` PDP heading with `wholesale_productDescription` / `wholesale.productDescription` (`Product description`, `Description du produit`, `Deskripsyon pwodwi a`, `Descripción del producto`) while keeping `wholesale_description` exclusively on warehouse forms; removed technical `"Stripe card only / no Wallet or FM Card"` implementation copy from customer-facing Wholesale PDP text.
- **P0 Country Filtering, Admin/SuperAdmin Storefront Browsing & Single Country Source of Truth:**
  - Extended `artifacts/api-server/src/lib/marketplaceCountryEligibility.ts` with ISO-2 (`HT`, `DO`, `US`, ...), ISO-3 (`HTI`, `DOM`, `USA`, ...), and multilingual aliases (`"République dominicaine"`, `"República Dominicana"`, `"Ayiti"`, `"Etazini"`, `"United States"`) plus `marketplaceCountryIsoCode`, `getMarketplaceCountryAliases`, and `marketplaceCountrySqlCondition` (zero destructive DB migration).
  - Fixed storefront resolution across `listings.ts` (`/listings`, `/listings/trending`, `/listings/foryou`, `/listings/featured`, `/listings/boosted-feed`, `/listings/personalized`, `/listings/:id`), `stats.ts` (`/stats/home`), `videos.ts` (`resolveViewerScope`), and `global-search.ts`: explicit manual `?country=` takes precedence over registration `users.country` without granting regular users global `allCountries` access; Admin/SuperAdmin manual selections honor selected single country or `allCountries=1` cleanly without mixing countries; `buildSameCountryGeoUser` prevents physical Haiti GPS/location from zeroing out Dominican Republic / USA Home feeds; `mixHomePicks` falls back cleanly to same-country popular/recent items when personalization history is absent.
  - Updated Web (`shoppingLocation.ts`, `shopping-location.tsx`, `admin-country.tsx`, `Home.tsx`, `Search.tsx`, `ListingDetail.tsx`, `SettingsCountryRegion.tsx`, `Layout.tsx`) and Native Mobile (`MarketplaceContext.tsx`, `settings.tsx`, `(tabs)/index.tsx`, `(tabs)/search.tsx`, `videosApi.ts`) to maintain one authoritative storefront browsing country separate from registration country, render Admin country selectors across mobile (`390px`) & desktop viewports, abort stale requests on rapid `HT -> DO -> US -> HT` switching, fix `(tabs)/search.tsx` `__ALL__` leak, and surface retry states instead of false empty states on network errors.
- **Localization & DOP Currency Clarity:**
  - Fixed `artifacts/marketplace/src/lib/currency.ts` (`"Dominican Republic"` / `"DOP"` symbol `"RD "` → `"RD$ "`).
  - Added missing `es.ts` Home category translations (`art-collectibles`, `beauty-health`, `books-education`, `food-agriculture`, `music-entertainment`, `office-business`, `sports-outdoors`, `tools-equipment`), `common.edit` across `en/fr/ht/es.ts`, `wholesale.*` chrome/PDP keys across `wholesaleLocales.ts` & `wholesale{En,Fr,Ht,Es}.ts`, fixed Franglais/Spanglish strings in mobile `extra{Fr,Ht,Es}.ts`, and localized Home/Search/PDP/ChatComposer hardcoded UI strings on mobile & web.
- **Final Post-Edit Verified Results (`8b4abf966`):**
  - `pnpm run typecheck`: **PASS** (`0` errors across `typecheck:libs`, `api-server`, `marketplace`, `mobile`, `mockup-sandbox`, `scripts`)
  - `@workspace/api-server` non-DB Vitest + FFmpeg 9.1 + Loopback HTTP: **267/267 files (`2,025` passed, `1` conditional skip, `0` failed)** (includes new `selfInteractionGuard.test.ts` `6/6` & `countryStorefrontSwitch.test.ts` `3/3`, and documented updates to `videos.test.ts` & `wholesaleProductSocial.test.ts`)
  - Isolated PostgreSQL (`run-pg-tests.mjs` via `embedded-postgres` + `drizzle-kit push --force`): **4/4 files (`40/40` passed, `0` skipped, `0` failed)**
  - Combined `@workspace/api-server`: **271/271 files (`2,065` passed, `1` conditional skip, `0` failed)**
  - `@workspace/marketplace` `test:calculator`: **38/38 passed**
  - `@workspace/mobile` `release:check`: **47/47 test files passed**
  - Isolated Production Build + Playwright Chromium E2E (`run-e2e-visual.mjs`): **37/37 passed (`0` failed, `0` missing i18n keys logged, `0` pageerrors)**
  - `node scripts/flexa-release-gate/run.mjs --mode pr`: **READY (`PASS=34 FAIL=0 MANUAL_REVIEW=7`)**
  - macOS/Xcode iOS & Android SDK/Emulator native binary builds: **`NOT EXECUTED`** (unavailable on Windows host)

### Phase F — Master Senior Audit, Store Compliance Hardening, Taxonomy Expansion & Admin Category CRUD (Current Checkpoint)
- **Apple App Store & Google Play Compliance + Anti-Steering + Deletion Flow:**
  - `artifacts/ios-native/Sources/PrivacyInfo.xcprivacy` & `artifacts/mobile/app.json` (`ios.privacyManifests`): Added standard Apple Required Reason API declarations (`UserDefaults CA92.1`, `FileTimestamp C617.1`, `SystemBootTime 35F9.1`, `DiskSpace E174.1`).
  - `artifacts/mobile/app/{boost,boost-renew,wholesale/seller/plans,wholesale/terms,services/digital/[id],admin/[module],beauty/center-settings,services/center-settings}.tsx`, `AdminActionList.tsx`, `boostApi.ts`, `i18n/nativeScreens.ts`, `locales/extra{En,Fr,Ht,Es}.ts`: Removed external web checkout anti-steering strings (`"Paid boosts complete on Flexa web"`, `"or website checkout"`, `"Use Flexa Control on the website"`) and internal store review jargon while localizing mixed FR/HT/ES strings cleanly.
  - `artifacts/marketplace/src/pages/DeleteAccount.tsx`: Added live interactive web account deletion form (`DELETE /api/users/me` when authenticated, or sign-in redirect + forgot-password recovery link) directly on `/delete-account` to satisfy Google Play web account deletion requirements.
- **Complete Taxonomy Expansion & Schema Sync:**
  - `restaurantMenuCategoriesCatalog.ts` (API, Web, Mobile) & `moduleSchemas.ts` / `index.ts` / `marketplaceFormSchemas.test.ts`: Expanded Restaurant menu taxonomy from `6` to `19` official categories (`appetizers`, `main-dishes`, `rice-dishes`, `chicken`, `beef`, `pork`, `seafood`, `vegetarian`, `fast-food`, `sandwiches`, `pizza`, `salads`, `local-specialties` alongside `food`, `beverages`, `desserts`, `combos`, `breakfast`, `sides`) and wired localized `RESTAURANT_MENU_CATEGORIES` chips into Mobile `app/restaurant/owner/menu-create.tsx` so new restaurants immediately see menu categories.
  - `wholesaleTaxonomy.ts` (API, Web, Mobile) & `moduleSchemas.ts`: Added `restaurant-supplies` (`13` official B2B wholesale categories total) while preserving all existing slugs and aliases.
  - `seedCategories.ts`: Added Market subcategories `smartwatches`, `car-accessories`, `hardware-fasteners`, and `pet-grooming` under existing parent categories (`onConflictDoNothing`).
- **Admin Category CRUD & Mobile Sell Publish Hardening:**
  - `artifacts/api-server/src/routes/admin.ts`: Added `GET /admin/categories`, `POST /admin/categories`, `PATCH /admin/categories/:id`, and `DELETE /admin/categories/:id` with RBAC (`moderator` read, `admin` create/edit, `superadmin` delete), circular-parent guards, listing/child reference protection on delete, and central `logAdminAction` audit logging.
  - `artifacts/mobile/app/(tabs)/sell.tsx` & `lib/sellerApi.ts`: Added retry-safe `publishIdempotencyKeyRef` + `Idempotency-Key` forwarding and primary `Main` cover image selection on tap (`makeMainImage`).
- **Final Post-Edit Validations:**
  - `pnpm run typecheck`: **PASS** (`0` errors across `libs`, `api-server`, `marketplace`, `mobile`, `mockup-sandbox`, `scripts`)
  - `@workspace/api-server` non-PG Vitest + FFmpeg 9.1 + Loopback HTTP: **268/268 files (`2,030` passed, `1` conditional skip, `0` failed)** (includes `masterAuditCompliance.test.ts` `5/5` and updated `marketplaceFormSchemas.test.ts` `9/9`)
  - Isolated PostgreSQL (`run-pg-tests.mjs`): **4/4 files (`40/40` passed, `0` skipped, `0` failed)**
  - Combined `@workspace/api-server`: **272/272 files (`2,070` passed, `1` conditional skip, `0` failed)**
  - `@workspace/marketplace` `test:calculator`: **38/38 passed**
  - `@workspace/mobile` `release:check`: **47/47 files passed**
  - Isolated Production Build + Playwright Chromium E2E (`run-e2e-visual.mjs`): **37/37 passed (`0` failed)**
  - `node scripts/flexa-release-gate/run.mjs --mode pr`: **READY (`PASS=34 FAIL=0 MANUAL_REVIEW=7`)**
  - `pnpm audit --prod --audit-level=high`: **FAIL (`201` upstream transitive advisories — `12` low, `63` moderate, `123` high, `3` critical e.g. `proxy-addr`, `shell-quote`, `tar`; not auto-upgraded to avoid breaking Expo SDK 54 / Express lockfile compatibility without explicit approval)**
  - macOS/Xcode iOS & Android SDK/Emulator native binary builds: **`NOT EXECUTED`** (unavailable on Windows host)

### Phase G — Séduire Beauty Native Complete Audit, Add Studio & Add Model Pro-Max Remediation (`1fe4bd793`, merged with `origin/main` `#746–#753` at `18ce5edc4` / `e4a51bb4d`)
- **Backend Owner Categories (`artifacts/api-server/src/routes/beauty.ts`):**
  - Updated `GET /api/beauty/my-businesses/:id` to load `beautyBusinessCategoriesTable` joined with `beautyCategoriesTable` and include `categories` on the returned `business`, fixing style-taxonomy resolution for all non-barbershop studio types (`nail-studio`, `braids-locs`, `makeup-studio`, `lashes-brows`, `wigs-extensions`, etc.).
- **Add Studio (`artifacts/mobile/app/beauty/onboarding.tsx`):**
  - Wrapped form in `KeyboardAvoidingView`, added country quick-chips (`Haiti`, `Dominican Republic`, `United States`) with canonical currency calculation (`defaultCurrencyForCountry`), added `Feather` checkmarks inside both `homeService` and `terms` checkboxes, added a draft reset control (`beauty-onboarding-reset-draft`), added email/phone/latitude/longitude validation and double-submit `submitLock` ref guard, and removed the redundant `updateMyBeautyBusiness` + duplicate `createBeautyProfessional` calls.
- **Add Model & Non-Barbershop Style Translations (`artifacts/mobile/app/beauty/center-add-model.tsx`, `lib/beautyServiceStylesCatalog.ts`, `locales/beautyBarbershop{En,Fr,Ht,Es}.ts`):**
  - Added `validBusinessId` missing-studio guard + `"Go to Beauty Center"` recovery screen (replacing dead silent Publish return), wrapped wizard in `KeyboardAvoidingView`, fixed chip active contrast (`DURATIONS`, `LOCATIONS`, `PAY_MODES`), replaced generic alert with exact per-field `validateStep(step)` inline + alert validation (custom duration 5–600 min, strict positive variation prices), and added `stylesForPrimaryCategories` + `formatBeautyStyleSlugLabel` + `tx(...)` + complete EN/FR/HT/ES translations for all Hair Salon, Braids, Nail Studio, Makeup, and Lashes/Brows style categories and subcategories so raw `beauty_barberCat_*`/`beauty_barberSub_*` keys never render.
- **Beauty Management, Browse & Localization Polish (`center-staff.tsx`, `center-services.tsx`, `center-portfolio.tsx`, `center-settings.tsx`, `center-reviews.tsx`, `center-calendar.tsx`, `index.tsx`, `discover.tsx`, `c/[slug].tsx`, `map.tsx`, `BeautyCountryPicker.tsx`, `locales/extra{En,Fr,Ht,Es}.ts`):**
  - Fixed `center-staff.tsx` edit flow (`editingProId` -> `PATCH` `updateBeautyProfessional` instead of duplicating on save) + proper delete confirmation key (`beauty_deleteStaffConfirm`), added `KeyboardAvoidingView` across all Beauty forms, added delete confirmation on `center-portfolio.tsx`, added price-input currency labels + empty-name validation on `center-services.tsx`, localized `beauty/index.tsx` category badges + copy, wired `q` and `serviceLocation` URL search params + stale-request guards on `beauty/discover.tsx` / `c/[slug].tsx` / `map.tsx` with `resolveStaffBrowseCountry`, added `"United States"` to `BeautyCountryPicker`, and cleaned 150+ broken/placeholder `beauty_*` strings across `extra{En,Fr,Ht,Es}.ts`.
  - Added `artifacts/mobile/tests/seduireBeautyStudioModelProMax.test.js` (`6/6` passed).

### Phase H — Pour Toi Country-Wide New Listing Visibility & Alias Normalization (Current Checkpoint)
- **`artifacts/api-server/src/routes/listings.ts` (`GET /listings/personalized`):**
  - Fixed `Pour toi` (`mode === "for_you"`, `offset === 0`) so newly approved products (`<= 7 days`) across the entire selected country (`countryRecent`) surface on Page 1 for **every user in that country** (passed through `diversifyProducts` alongside `ownRecent`), instead of pinning new products only for `sellerId === uid`.
  - Fixed `baseConditions` to use `coalesce(lifecycle_status, 'published') NOT IN (...)` (preventing SQL `NULL` exclusion) and `marketplaceCountrySqlCondition` on `interests` signal lookup.
- **`artifacts/mobile/lib/planBoosts.ts` & `artifacts/marketplace/src/pages/Home.tsx`:**
  - Added missing Dominican Republic & USA localized country aliases (`República Dominicana`, `République dominicaine`, `Etazini`, `Estados Unidos`, etc.) in `planBoosts.ts` and normalized `activeCountry` comparison on Web `Home.tsx` boosted cards via `normalizeShoppingCountry`.
- **Validated (`personalizedFeed`, `personalizedFeedV2`, `personalizedOwnListings`, `homeMix`, `countryStorefrontSwitch`, `productEligibility`):** `6/6` files (`49/49` tests passed); `@workspace/mobile run release:check`: `47/47` passed; `nativeHomeAdminDiscovery` + `seduireBeautyStudioModelProMax`: `8/8` passed; `flexa-release-gate --mode pr`: `PASS=34 FAIL=0 READY`.

---

## Blockers Requiring External Action (Do NOT Merge Unapproved)
1. **GitHub Consolidated PR (`audit/production-readiness-20261216` -> `main`)**: Built-in browser session is unauthenticated (`AUTH_REQUIRED`); open via external authenticated session at: https://github.com/sammyjeanlouis8-max/Flexa-market/compare/main...audit/production-readiness-20261216?expand=1
2. **macOS / Xcode iOS Native Build & Android SDK / Emulator Gradle Build**: Not available on Windows host -> `NOT TESTED` locally (`PrivacyInfo.xcprivacy`, `ios-native.yml`, and Android Gradle builds require CI / macOS / Android SDK runners).
3. **Production Deployment / Store Gate (`MANUAL_REVIEW`)**: Merging `main` automatically triggers DigitalOcean deployment (`deploy.yml`) and EAS preview OTA updates (`eas-update-preview.yml`). Also requires manual review of App Store Connect Privacy Nutrition Labels, Google Play Data Safety form, live `AUDD_API_TOKEN` production secret, device visual QA, and explicit user merge approval.
