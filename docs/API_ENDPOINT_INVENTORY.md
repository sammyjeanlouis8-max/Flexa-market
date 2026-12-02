# Flexa Market — Express API Endpoint Inventory

Audit of `artifacts/api-server` route surface. Facts extracted from source (static parse of `router.get|post|put|patch|delete|all`), not runtime introspection.

## Totals

| Metric | Value |
| --- | --- |
| Endpoint count | **1059** (1056 from route routers + 3 app-level) |
| Route modules with HTTP handlers | **95** |
| Files under `src/routes/` | 100 (includes `index.ts`, helpers without `router.*`, and one `.test.ts`) |
| Mount prefix | `/api` via `app.use("/api", androidDigitalPurchaseGuard, router)` |

### Endpoint counts by file

| Endpoints | File |
| --- | --- |
| 78 | `src/routes/admin.ts` |
| 71 | `src/routes/services.ts` |
| 59 | `src/routes/restaurants.ts` |
| 52 | `src/routes/beauty.ts` |
| 50 | `src/routes/delivery.ts` |
| 48 | `src/routes/music.ts` |
| 32 | `src/routes/autoparts.ts` |
| 32 | `src/routes/transactions.ts` |
| 32 | `src/routes/tv.ts` |
| 27 | `src/routes/digitalServices.ts` |
| 26 | `src/routes/support.ts` |
| 24 | `src/routes/wallet.ts` |
| 23 | `src/routes/listings.ts` |
| 20 | `src/routes/wholesale.ts` |
| 18 | `src/routes/subscription.ts` |
| 17 | `src/routes/agents.ts` |
| 17 | `src/routes/servicesSafety.ts` |
| 16 | `src/routes/auth.ts` |
| 16 | `src/routes/push.ts` |
| 15 | `src/routes/jobs.ts` |
| 14 | `src/routes/fintech.ts` |
| 14 | `src/routes/users.ts` |
| 13 | `src/routes/seller-payouts.ts` |
| 12 | `src/routes/boost.ts` |
| 12 | `src/routes/cashout.ts` |
| 11 | `src/routes/flexaAi.ts` |
| 10 | `src/routes/boosterPro.ts` |
| 10 | `src/routes/fraud.ts` |
| 10 | `src/routes/recovery.ts` |
| 10 | `src/routes/stripeCheckout.ts` |
| 10 | `src/routes/transfers.ts` |
| 9 | `src/routes/flex-card.ts` |
| 9 | `src/routes/loans.ts` |
| 8 | `src/routes/adminOperations.ts` |
| 8 | `src/routes/mediaReviews.ts` |
| 8 | `src/routes/promo.ts` |
| 8 | `src/routes/shipping.ts` |
| 8 | `src/routes/storage.ts` |
| 7 | `src/routes/haiti-money.ts` |
| 7 | `src/routes/messages.ts` |
| 7 | `src/routes/offers.ts` |
| 7 | `src/routes/payment-providers.ts` |
| 7 | `src/routes/ratings.ts` |
| 6 | `src/routes/comments.ts` |
| 6 | `src/routes/notifications.ts` |
| 6 | `src/routes/referrals.ts` |
| 6 | `src/routes/returns.ts` |
| 6 | `src/routes/smartScan.ts` |
| 6 | `src/routes/storeManager.ts` |
| 5 | `src/routes/adminAiControl.ts` |
| 5 | `src/routes/adminStripeTransactions.ts` |
| 5 | `src/routes/bnpl.ts` |
| 5 | `src/routes/kyc.ts` |
| 5 | `src/routes/stripeConnect.ts` |
| 5 | `src/routes/userAddresses.ts` |
| 5 | `src/routes/vehicle-images.ts` |
| 5 | `src/routes/videoProfile.ts` |
| 4 | `src/routes/ai-guardian.ts` |
| 4 | `src/routes/audit.ts` |
| 4 | `src/routes/moncash-pay.ts` |
| 4 | `src/routes/tips.ts` |
| 4 | `src/routes/trackingCenter.ts` |
| 4 | `src/routes/translation.ts` |
| 4 | `src/routes/videoSaves.ts` |
| 3 | `src/routes/blocks.ts` |
| 3 | `src/routes/boostAnalytics.ts` |
| 3 | `src/routes/credit-score.ts` |
| 3 | `src/routes/driverSelfie.ts` |
| 3 | `src/routes/favorites.ts` |
| 3 | `src/routes/promoPurchaseCommissions.ts` |
| 3 | `src/routes/videos.ts` |
| 3 | `src/routes/walletMonitor.ts` |
| 2 | `src/routes/adminVideos.ts` |
| 2 | `src/routes/bridge.ts` |
| 2 | `src/routes/cardCancellation.ts` |
| 2 | `src/routes/chatbot.ts` |
| 2 | `src/routes/global-search.ts` |
| 2 | `src/routes/moncash-otp.ts` |
| 2 | `src/routes/og.ts` |
| 2 | `src/routes/phone-otp.ts` |
| 2 | `src/routes/presence.ts` |
| 2 | `src/routes/reports.ts` |
| 2 | `src/routes/s3-upload.ts` |
| 2 | `src/routes/seo.ts` |
| 2 | `src/routes/sitemap.ts` |
| 1 | `src/routes/analytics.ts` |
| 1 | `src/routes/calculator.ts` |
| 1 | `src/routes/categories.ts` |
| 1 | `src/routes/health.ts` |
| 1 | `src/routes/locations.ts` |
| 1 | `src/routes/reviews.ts` |
| 1 | `src/routes/sellerAnalytics.ts` |
| 1 | `src/routes/stats.ts` |
| 1 | `src/routes/vehicle-verify.ts` |
| 1 | `src/routes/visual-search.ts` |
| 3 | `src/app.ts` (webhooks + version) |

## How routes are mounted

1. `src/app.ts` creates Express `app`.
2. **Before** `express.json()`:
   - `POST /api/stripe/webhook` → `stripeWebhookHandler`
   - `POST /api/shipping/aftership/webhook` → `afterShipWebhookHandler`
3. `app.use("/api", androidDigitalPurchaseGuard, router)` mounts `src/routes/index.ts`.
4. `src/routes/index.ts` does **not** add further path prefixes: every sub-router is `router.use(fooRouter)`. Paths declared in each file are already absolute under `/api` (e.g. `/listings`, `/admin/users`).
5. Global gates on the aggregated router:
   - `profileCompletionGuard` (403 `PROFILE_INCOMPLETE` if JWT present and name empty; exempts `/auth/`, `/healthz`, `/categories`, `/storage/`, `/users/:id`, `/fintech/vendors`)
   - Rate limiters: general 120/min; stricter on auth register/OTP/login and `/recovery`
6. `GET /api/version` is registered on `app` itself (outside the routes index).

### Route files list (handler modules scanned)

- `artifacts/api-server/src/routes/admin.ts`
- `artifacts/api-server/src/routes/adminAiControl.ts`
- `artifacts/api-server/src/routes/adminOperations.ts`
- `artifacts/api-server/src/routes/adminStripeTransactions.ts`
- `artifacts/api-server/src/routes/adminVideos.ts`
- `artifacts/api-server/src/routes/agents.ts`
- `artifacts/api-server/src/routes/ai-guardian.ts`
- `artifacts/api-server/src/routes/analytics.ts`
- `artifacts/api-server/src/routes/androidSubscriptionMapping.ts`
- `artifacts/api-server/src/routes/audit.ts`
- `artifacts/api-server/src/routes/auth.ts`
- `artifacts/api-server/src/routes/autoparts.ts`
- `artifacts/api-server/src/routes/beauty.ts`
- `artifacts/api-server/src/routes/blocks.ts`
- `artifacts/api-server/src/routes/bnpl.ts`
- `artifacts/api-server/src/routes/boost.ts`
- `artifacts/api-server/src/routes/boostAnalytics.ts`
- `artifacts/api-server/src/routes/boosterPro.ts`
- `artifacts/api-server/src/routes/bridge.ts`
- `artifacts/api-server/src/routes/calculator.ts`
- `artifacts/api-server/src/routes/cardCancellation.ts`
- `artifacts/api-server/src/routes/cashout.ts`
- `artifacts/api-server/src/routes/categories.ts`
- `artifacts/api-server/src/routes/chatbot.ts`
- `artifacts/api-server/src/routes/comments.ts`
- `artifacts/api-server/src/routes/credit-score.ts`
- `artifacts/api-server/src/routes/delivery.ts`
- `artifacts/api-server/src/routes/digitalServices.ts`
- `artifacts/api-server/src/routes/driverSelfie.ts`
- `artifacts/api-server/src/routes/favorites.ts`
- `artifacts/api-server/src/routes/fintech.ts`
- `artifacts/api-server/src/routes/flex-card.ts`
- `artifacts/api-server/src/routes/flexaAi.ts`
- `artifacts/api-server/src/routes/fraud.ts`
- `artifacts/api-server/src/routes/global-search.ts`
- `artifacts/api-server/src/routes/haiti-money.ts`
- `artifacts/api-server/src/routes/health.ts`
- `artifacts/api-server/src/routes/jobs.ts`
- `artifacts/api-server/src/routes/kyc.ts`
- `artifacts/api-server/src/routes/listings.ts`
- `artifacts/api-server/src/routes/loans.ts`
- `artifacts/api-server/src/routes/locations.ts`
- `artifacts/api-server/src/routes/mediaReviews.ts`
- `artifacts/api-server/src/routes/messages.ts`
- `artifacts/api-server/src/routes/moncash-otp.ts`
- `artifacts/api-server/src/routes/moncash-pay.ts`
- `artifacts/api-server/src/routes/music.ts`
- `artifacts/api-server/src/routes/notifications.ts`
- `artifacts/api-server/src/routes/offers.ts`
- `artifacts/api-server/src/routes/og.ts`
- `artifacts/api-server/src/routes/payment-providers.ts`
- `artifacts/api-server/src/routes/phone-otp.ts`
- `artifacts/api-server/src/routes/presence.ts`
- `artifacts/api-server/src/routes/promo.ts`
- `artifacts/api-server/src/routes/promoPurchaseCommissions.ts`
- `artifacts/api-server/src/routes/push.ts`
- `artifacts/api-server/src/routes/ratings.ts`
- `artifacts/api-server/src/routes/recovery.ts`
- `artifacts/api-server/src/routes/referrals.ts`
- `artifacts/api-server/src/routes/reports.ts`
- `artifacts/api-server/src/routes/restaurants.ts`
- `artifacts/api-server/src/routes/returns.ts`
- `artifacts/api-server/src/routes/reviews.ts`
- `artifacts/api-server/src/routes/s3-upload.ts`
- `artifacts/api-server/src/routes/seller-payouts.ts`
- `artifacts/api-server/src/routes/sellerAnalytics.ts`
- `artifacts/api-server/src/routes/sellerSalesDashboard.ts`
- `artifacts/api-server/src/routes/sellerSalesReport.ts`
- `artifacts/api-server/src/routes/seo.ts`
- `artifacts/api-server/src/routes/services.ts`
- `artifacts/api-server/src/routes/servicesSafety.ts`
- `artifacts/api-server/src/routes/shipping.ts`
- `artifacts/api-server/src/routes/sitemap.ts`
- `artifacts/api-server/src/routes/smartScan.ts`
- `artifacts/api-server/src/routes/stats.ts`
- `artifacts/api-server/src/routes/storage.ts`
- `artifacts/api-server/src/routes/storeManager.ts`
- `artifacts/api-server/src/routes/stripeCheckout.ts`
- `artifacts/api-server/src/routes/stripeConnect.ts`
- `artifacts/api-server/src/routes/subscription.ts`
- `artifacts/api-server/src/routes/support.ts`
- `artifacts/api-server/src/routes/tips.ts`
- `artifacts/api-server/src/routes/trackingCenter.ts`
- `artifacts/api-server/src/routes/transactions.ts`
- `artifacts/api-server/src/routes/transfers.ts`
- `artifacts/api-server/src/routes/translation.ts`
- `artifacts/api-server/src/routes/tv.ts`
- `artifacts/api-server/src/routes/userAddresses.ts`
- `artifacts/api-server/src/routes/users.ts`
- `artifacts/api-server/src/routes/vehicle-images.ts`
- `artifacts/api-server/src/routes/vehicle-verify.ts`
- `artifacts/api-server/src/routes/videoProfile.ts`
- `artifacts/api-server/src/routes/videoSaves.ts`
- `artifacts/api-server/src/routes/videos.ts`
- `artifacts/api-server/src/routes/visual-search.ts`
- `artifacts/api-server/src/routes/wallet.ts`
- `artifacts/api-server/src/routes/walletMonitor.ts`
- `artifacts/api-server/src/routes/wholesale.ts`

**Present under `src/routes/` but not endpoint routers** (no `router.METHOD`):
- `index.ts` — mount aggregator
- `sellerSalesDashboard.ts` / `sellerSalesReport.ts` — handlers imported by `transactions.ts`
- `androidSubscriptionMapping.ts` (+ `.test.ts`) — mapping helper, not HTTP routes

## Middlewares (`src/middlewares`)

| File | Exports / role |
| --- | --- |
| `auth.ts` | `loadAuthUser`, `invalidateAuthUserCache`, `markSeen`, `getOnlineUserCount`, `requireAuth`, `optionalAuth`, `requireAdmin`, `requireSuperAdmin`, `getRole`, `hasRole`, `isAdminAccessSuspended`, `hasFinanceAdminAccess`, `requireRole` / `requireSupport` / `requireModerator`, `requireNotRestricted`, `requireFinanceAdmin`, `requireCardNotBlocked` |
| `listingPublicationAccess.ts` | `requireListingPublicationAccess` — Kat FM / Stripe-only sellers: restriction still blocks publish unless `isStripeOnlySale`; resolves listing country from seller profile (admins may submit body country) |
| `androidDigitalPurchaseGuard.ts` | Global on `/api`: blocks native Android/iOS UA from initiating digital-goods charges (subscription checkout/wallet-pay, boosts, music buys, wallet topup, etc.) with `ANDROID_DIGITAL_PURCHASE_UNAVAILABLE` |

### Auth middleware behavior (key functions)

- **`requireAuth`** (`middlewares/auth.ts`): Bearer JWT via `lib/auth.extractToken` + `verifyToken`; loads user (`loadAuthUser` / 8s cache); rejects banned / invalidated tokens; sets `req.userId` / `req.user`; marks online presence.
- **`optionalAuth`**: same parse, never 401; attaches user when valid.
- **`requireAdmin`**: `requireAuth` + role admin/superadmin; respects admin suspension.
- **`requireSuperAdmin`**: `requireAuth` + `user.isSuperAdmin`.
- **`requireRole(min)`**: rank ladder `user < support < moderator < admin < superadmin`.
- **`requireFinanceAdmin`**: superadmin or admin with `isAdmin` and not suspended (`hasFinanceAdminAccess`).
- **`requireNotRestricted`**: after auth; auto-lifts expired restrictions; else 403 `USER_RESTRICTED`.
- **`requireCardNotBlocked`**: Flex Card debt gate for money-out endpoints; 403 `CARD_BLOCKED`.
- **Token primitives**: `lib/auth.ts` — `hashPassword`, `verifyPassword`, `generateToken`, `verifyToken`, `extractToken`, phone OTP tokens, `generateOtp`.
- **MFA (not Express middleware)**: `lib/adminMfa.requireAdminMfaIfEnrolled` called inside sensitive admin handlers.
- **Module-local guards** (defined in route files): `requireWholesaleAccess` / `requireWholesaleAuthAccess`, `requireRestaurantAccess` / `requireRestaurantAuthAccess`, `requireBeauty*`, `requireServices*`, `requireAutoparts*`, `requireSmartScanAccess` / `requireSmartScanAuth`, `requireAdminOrModerator` (autoparts/servicesSafety).

## Country resolution

There is **no** single global `resolveCountry` export. Country is resolved per domain:

### Marketplace listings / discovery
- File: `lib/marketplaceCountryEligibility.ts`
- `listingCountryMatchesViewer`, `isListingEligibleForMarketplaceCountry`, `isBoostAudienceCountryCompatible`
- Rule: viewer marketplace country = profile `users.country` (or guest `?country=`); listing visibility uses `listings.country`; GPS/IP/CF-IPCountry must not override explicit selection.
- Applied in `routes/listings.ts`: authenticated non-admins locked to `req.user.country`; guests require `?country=` (fail closed); admin scope via `enforceAdminCountryScope` + `lib/adminScope.ts`.

### Wholesale / Smart Scan buyer country
- File: `lib/wholesaleCountry.ts` — `resolveBuyerCountry`, `normalizeWholesaleCountry`, `countriesMatch`, `isWarehouseBuyerVisible`
- Auth buyers: profile country wins (query cannot spoof). Guests: query `country`. Admins: all countries or filter. `mine` seller mode: optional query filter.
- `routes/smartScan.ts` local **`resolveScanCountry(req)`** wraps `resolveBuyerCountry({ queryCountry: body/query, profileCountry: req.user?.country, admin: isAdmin/super })`.

### Restaurants
- `lib/restaurantCountryPolicy.ts` — normalize codes, default-deny public ops, `assertCountryAllowsPublicOps`, `isCountryPubliclyActive` (Haiti authorized launch; US/CA default disabled).
- `lib/restaurantCountryStore.ts` — DB-backed availability rows + seeds.

### Analytics visits
- `routes/analytics.ts` local **`countryFromRequest`**: body country if in allowed CF map, else `CF-IPCountry` header mapping (no raw IP stored).

### Admin geographic scope
- `lib/adminScope.ts` — `parseAdminCountries`, `hasGlobalCountryAdminScope`, `getAdminScopeCountries`, `listingInAdminScope`, `userInAdminScope`.

## Key lib helpers (country / auth / stripe / storage / AI)

| Area | Paths |
| --- | --- |
| Auth | `lib/auth.ts`, `middlewares/auth.ts`, `lib/adminMfa.ts`, `lib/superAdmins.ts` |
| Country / geo | `lib/marketplaceCountryEligibility.ts`, `lib/wholesaleCountry.ts`, `lib/restaurantCountryPolicy.ts`, `lib/restaurantCountryStore.ts`, `lib/adminScope.ts`, `lib/geoPlaces.ts`, `lib/geoRanking.ts`, `lib/haitiGeography.ts` |
| Stripe | `lib/stripeClient.ts`, `lib/stripeCustomer.ts`, `lib/stripeConnectStatus.ts`, `lib/stripePaymentCapabilities.ts`, `lib/stripeSellerPrefill.ts`, `lib/restaurantStripe.ts`, `lib/beautyStripe.ts`, `lib/servicesStripe.ts`, `lib/usSellerPayoutPolicy.ts` |
| Storage | `lib/storage.ts`, `lib/objectStorage.ts`, `lib/s3.ts`, `lib/wasabi.ts`, `lib/cloudinary.ts`, `lib/uploadProxyTokens.ts`, `lib/objectAcl.ts` |
| Gemini / AI | `lib/geminiProvider.ts`, `lib/flexaAi.ts`, `lib/flexaAiUsage.ts`, `lib/ai-guardian.ts`, `lib/aiImageSecurity.ts`, `lib/aiProductSuggest.ts`, `lib/smartScanProviders.ts`, `lib/chatbot*` |

## Tests

- **Unit/smoke**: `artifacts/api-server/src/tests/` — **149** `*.ts` files (Vitest; `pnpm test` → `vitest run`).
- **Integration**: `artifacts/api-server/tests/sales-notifications.integration.ts`.
- No `it.skip` / `describe.skip` / `test.skip` matches under `src/tests` at audit time.
- This environment had **no `node_modules`** for api-server when audited (`vitest: not found`); suite was **not executed** here.
- Repo memory / docs note **non-code** PR noise: leftover Vercel GitHub App statuses `Vercel – flexa-market-api-server-{2jmn,fihd,g97n}` (DigitalOcean is deploy target). Latest `main` Actions checks observed: `deploy` + `Verify iOS release inputs` succeeded.
- Many tests are **source-contract / smoke** (string-contains route wiring) rather than live HTTP against DB — see `*.smoke.test.ts`, `*Route.test.ts`, admin/security contract tests.

## Inventory tables

Auth column = middleware tokens found in the registration call window (~500 chars). Notes = country helper names detected in the following ~1800 chars of handler code when present. Some in-handler MFA calls may appear in Auth if they sit immediately after the route registration.

### admin.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/stats/online` | admin.ts | requireRole("moderator") |  |
| GET | `/api/admin/stats` | admin.ts | requireRole("moderator") |  |
| GET | `/api/admin/analytics/traffic` | admin.ts | requireAdmin |  |
| GET | `/api/admin/password-hash-stats` | admin.ts | requireAdmin |  |
| POST | `/api/admin/invalidate-sha256-passwords` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/notify-legacy-password-users` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/reset-nudge-cooldown` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/nudge-cooldown-settings` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/users` | admin.ts | requireAdmin |  |
| GET | `/api/admin/users/:id` | admin.ts | requireAdmin |  |
| GET | `/api/admin/users/:id/devices` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/sign-out-all` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/internal-note` | admin.ts | requireAdmin |  |
| GET | `/api/admin/users/:id/activity` | admin.ts | requireAdmin |  |
| GET | `/api/admin/users/:id/security` | admin.ts | requireAdmin |  |
| PATCH | `/api/admin/users/:id/phone` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/trust` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/untrust` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/ban` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/unban` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/restrict` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/users/:id/unrestrict` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/users/:id/admin-suspend` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/:id/admin-unsuspend` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/:id/reset-country-lock` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/:id/set-country` | admin.ts | requireAdmin, requireRole("moderator") |  |
| POST | `/api/admin/users/:id/unflag` | admin.ts | requireRole("moderator") |  |
| DELETE | `/api/admin/users/:id` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/admins` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/users/:id/loan-status` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/:id/set-role` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/:id/set-scope` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/users/add-admin-by-email` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/listings` | admin.ts | requireRole("moderator") |  |
| PUT | `/api/admin/listings/:id` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/listings/:id/remove` | admin.ts | requireRole("moderator") |  |
| GET | `/api/admin/jobs` | admin.ts | requireAdmin |  |
| PUT | `/api/admin/jobs/:id` | admin.ts | requireAdmin |  |
| DELETE | `/api/admin/jobs/:id` | admin.ts | requireAdmin |  |
| GET | `/api/admin/moderation/overview` | admin.ts | requireRole("moderator") |  |
| GET | `/api/admin/moderation` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/moderation/:id/approve` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/moderation/:id/reject` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/moderation/:id/suspend` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/listings/:id/feature` | admin.ts | requireAdmin |  |
| GET | `/api/admin/boosts` | admin.ts | requireAdmin |  |
| GET | `/api/admin/free-boost-quota` | admin.ts | requireAdmin |  |
| POST | `/api/admin/listings/:id/boost` | admin.ts | requireAdmin |  |
| DELETE | `/api/admin/listings/:id/boost` | admin.ts | requireAdmin |  |
| POST | `/api/admin/listings/:id/boost/extend` | admin.ts | requireAdmin |  |
| POST | `/api/admin/boosts/:boostId/approve` | admin.ts | requireAdmin |  |
| POST | `/api/admin/boosts/:boostId/reject` | admin.ts | requireAdmin |  |
| GET | `/api/admin/logs` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/users/:id/verify` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/unverify` | admin.ts | requireAdmin |  |
| POST | `/api/admin/users/:id/reset-password` | admin.ts | requireAdmin, requireSuperAdmin, requireAdminMfaIfEnrolled, requireAdminMfaIfEnrolled(
    req.userId!,
    (req.body as any) |  |
| GET | `/api/admin/payments` | admin.ts | requireRole("admin") |  |
| POST | `/api/admin/payments/:id/mark-verified` | admin.ts | requireAdmin, requireFinanceAdmin, requireAdminMfaIfEnrolled, requireAdminMfaIfEnrolled(
    req.userId!,
    body.mfaCode ?? (req.headers["x-admin-mfa-code"] as string \| undefined) |  |
| POST | `/api/admin/payments/:id/refund` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/users/:id/admin-audit` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/scope-options` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/analytics/views` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/me` | admin.ts | requireRole("support") |  |
| GET | `/api/admin/chargebacks` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/chargebacks/:id/resolve` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/orders-overview` | admin.ts | requireAdmin |  |
| POST | `/api/admin/orders/:id/cancel` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/platform-fees` | admin.ts | requireSuperAdmin |  |
| PUT | `/api/admin/platform-fees` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/broadcast-sms-recipients` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/broadcast-sms` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/broadcast-recipients` | admin.ts | requireSuperAdmin |  |
| POST | `/api/admin/broadcast-email` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/product-verification-policy` | admin.ts | requireSuperAdmin |  |
| PUT | `/api/admin/product-verification-policy` | admin.ts | requireSuperAdmin |  |
| GET | `/api/admin/mfa/status` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/mfa/enroll` | admin.ts | requireRole("moderator") |  |
| POST | `/api/admin/mfa/confirm` | admin.ts | requireRole("moderator") |  |

### adminAiControl.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/ai/control` | adminAiControl.ts | requireSuperAdmin |  |
| POST | `/api/admin/ai/ping` | adminAiControl.ts | requireSuperAdmin |  |
| PATCH | `/api/admin/ai/control` | adminAiControl.ts | requireSuperAdmin |  |
| GET | `/api/admin/ai/usage` | adminAiControl.ts | requireAdmin, requireSuperAdmin |  |
| GET | `/api/admin/ai/search-intelligence` | adminAiControl.ts | requireSuperAdmin |  |

### adminOperations.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/action-queue` | adminOperations.ts | requireRole("moderator") |  |
| POST | `/api/admin/:kind/bulk` | adminOperations.ts | requireRole("moderator") |  |
| POST | `/api/admin/reports/:id/assign` | adminOperations.ts | requireRole("moderator") |  |
| POST | `/api/admin/reports/:id/decision` | adminOperations.ts | requireRole("moderator") |  |
| POST | `/api/admin/appeals` | adminOperations.ts | requireRole("moderator") |  |
| GET | `/api/admin/appeals` | adminOperations.ts | requireRole("moderator") |  |
| GET | `/api/admin/appeals/:id` | adminOperations.ts | requireRole("moderator") |  |
| POST | `/api/admin/appeals/:id/decision` | adminOperations.ts | requireRole("admin") |  |

### adminStripeTransactions.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/stripe-transactions` | adminStripeTransactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/stripe-transactions/:id` | adminStripeTransactions.ts | requireSuperAdmin |  |
| POST | `/api/admin/stripe-transactions/:id/refunds` | adminStripeTransactions.ts | requireSuperAdmin |  |
| POST | `/api/admin/stripe-transactions/:id/refunds/:refundId/approve` | adminStripeTransactions.ts | requireSuperAdmin |  |
| POST | `/api/admin/stripe-transactions/:id/refunds/offline` | adminStripeTransactions.ts | requireSuperAdmin |  |

### adminVideos.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/admin/videos/:id/reject` | adminVideos.ts | requireRole("moderator") |  |
| POST | `/api/admin/videos/:id/delete` | adminVideos.ts | requireRole("moderator") |  |

### agents.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/agents/public` | agents.ts | requireAuth |  |
| PATCH | `/api/agents/set-online` | agents.ts | requireAuth |  |
| PATCH | `/api/agents/my/profile` | agents.ts | requireAuth |  |
| POST | `/api/agents/:userId/start-chat` | agents.ts | requireAuth, requireNotRestricted |  |
| GET | `/api/agents/my` | agents.ts | requireAuth |  |
| POST | `/api/agents/apply` | agents.ts | requireAuth |  |
| GET | `/api/admin/agents` | agents.ts | requireAdmin |  |
| PATCH | `/api/admin/agents/:id/approve` | agents.ts | requireAdmin |  |
| PATCH | `/api/admin/agents/:id/reject` | agents.ts | requireAdmin |  |
| PATCH | `/api/admin/agents/:id/request-changes` | agents.ts | requireAdmin |  |
| PATCH | `/api/admin/agents/:id/suspend` | agents.ts | requireAdmin |  |
| PATCH | `/api/admin/agents/:id/unsuspend` | agents.ts | requireAdmin |  |
| GET | `/api/admin/agent-user-search` | agents.ts | requireAdmin |  |
| POST | `/api/admin/agents/add-manual` | agents.ts | requireAdmin |  |
| POST | `/api/agents/cards/purchase` | agents.ts | requireAuth |  |
| GET | `/api/agents/cards` | agents.ts | requireAuth |  |
| GET | `/api/agents/my-suspension` | agents.ts | requireAuth |  |

### ai-guardian.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/ai-guardian/decisions` | ai-guardian.ts | requireAdmin |  |
| GET | `/api/admin/ai-guardian/stats` | ai-guardian.ts | requireAdmin |  |
| PATCH | `/api/admin/ai-guardian/decisions/:id/review` | ai-guardian.ts | requireAdmin, requireSuperAdmin |  |
| POST | `/api/admin/ai-guardian/run` | ai-guardian.ts | requireSuperAdmin |  |

### analytics.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/analytics/site-visit` | analytics.ts | optionalAuth | country: countryFromRequest |

### app.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/stripe/webhook` | app.ts | none (stripe signature) | registered on app before json parser |
| POST | `/api/shipping/aftership/webhook` | app.ts | none (aftership) | registered on app before json parser |
| GET | `/api/version` | app.ts | none | app-level |

### audit.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/audit-logs` | audit.ts | requireAuth, requireAdmin |  |
| GET | `/api/admin/audit-logs/:auditId` | audit.ts | requireAuth, requireAdmin |  |
| PATCH | `/api/admin/audit-logs/:id/flag` | audit.ts | requireAuth, requireAdmin |  |
| GET | `/api/admin/audit-stats` | audit.ts | requireAuth, requireAdmin |  |

### auth.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | auth.ts | none |  |
| POST | `/api/auth/setup` | auth.ts | none |  |
| POST | `/api/auth/login-phone` | auth.ts | none |  |
| POST | `/api/auth/change-country` | auth.ts | requireAuth |  |
| POST | `/api/auth/login` | auth.ts | none |  |
| POST | `/api/auth/logout` | auth.ts | none |  |
| POST | `/api/auth/login-temp` | auth.ts | none |  |
| POST | `/api/auth/set-new-password` | auth.ts | requireAuth |  |
| POST | `/api/auth/forgot-password` | auth.ts | none |  |
| POST | `/api/auth/change-email` | auth.ts | requireAuth |  |
| POST | `/api/auth/change-password` | auth.ts | requireAuth |  |
| GET | `/api/auth/detect-country` | auth.ts | none |  |
| GET | `/api/auth/me` | auth.ts | requireAuth |  |
| PATCH | `/api/auth/theme` | auth.ts | requireAuth |  |
| PATCH | `/api/auth/language` | auth.ts | requireAuth |  |
| POST | `/api/auth/refresh` | auth.ts | requireAuth |  |

### autoparts.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/autoparts/launch` | autoparts.ts | requireAutopartsAccess |  |
| GET | `/api/autoparts/categories` | autoparts.ts | requireAutopartsAccess |  |
| GET | `/api/autoparts/stores` | autoparts.ts | requireAutopartsAccess |  |
| GET | `/api/autoparts/stores/me` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess | country: normalizeCountry |
| POST | `/api/autoparts/stores/me` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess | country: normalizeCountry |
| PATCH | `/api/autoparts/stores/me` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess | country: normalizeCountry |
| GET | `/api/autoparts/stores/:idOrSlug` | autoparts.ts | requireAutopartsAccess |  |
| POST | `/api/autoparts/stores/:id/submit` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |
| GET | `/api/autoparts/listings/me` | autoparts.ts | requireAutopartsAuthAccess |  |
| POST | `/api/autoparts/listings/me` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |
| PATCH | `/api/autoparts/listings/me/:id` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |
| POST | `/api/autoparts/listings/:id/publish` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |
| GET | `/api/autoparts/listings/:id` | autoparts.ts | requireAutopartsAccess |  |
| GET | `/api/autoparts/products/search` | autoparts.ts | requireAutopartsAccess |  |
| GET | `/api/autoparts/garage` | autoparts.ts | requireAutopartsAuthAccess |  |
| POST | `/api/autoparts/garage` | autoparts.ts | requireAutopartsAuthAccess |  |
| PATCH | `/api/autoparts/garage/:id` | autoparts.ts | requireAutopartsAuthAccess |  |
| DELETE | `/api/autoparts/garage/:id` | autoparts.ts | requireAutopartsAuthAccess | country: normalizeCountry |
| POST | `/api/autoparts/part-requests` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess | country: normalizeCountry |
| GET | `/api/autoparts/part-requests/me` | autoparts.ts | requireAutopartsAuthAccess | country: normalizeCountry |
| GET | `/api/autoparts/part-requests` | autoparts.ts | requireAutopartsAuthAccess | country: normalizeCountry |
| POST | `/api/autoparts/part-requests/:id/offers` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |
| GET | `/api/autoparts/part-requests/:id/offers` | autoparts.ts | requireAutopartsAuthAccess |  |
| GET | `/api/autoparts/admin/metrics` | autoparts.ts | requireAdmin, requireAdminOrModerator | country: normalizeCountry |
| GET | `/api/autoparts/admin/stores` | autoparts.ts | requireAdmin, requireAdminOrModerator | country: normalizeCountry |
| POST | `/api/autoparts/admin/stores/:id/review` | autoparts.ts | requireAdmin, requireAdminOrModerator |  |
| POST | `/api/autoparts/admin/stores/:id/suspend` | autoparts.ts | requireAdmin, requireAdminOrModerator |  |
| GET | `/api/autoparts/admin/catalog` | autoparts.ts | requireAdmin, requireAdminOrModerator |  |
| POST | `/api/autoparts/admin/catalog/:id/moderate` | autoparts.ts | requireAdmin, requireAdminOrModerator |  |
| GET | `/api/autoparts/admin/control-center-module` | autoparts.ts | requireAuth, requireAdmin, requireSuperAdmin, requireAdminOrModerator |  |
| POST | `/api/autoparts/admin/seed-categories` | autoparts.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/autoparts/conversations` | autoparts.ts | requireNotRestricted, requireAutopartsAuthAccess |  |

### beauty.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/beauty/launch` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/categories` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/countries` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/businesses` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/businesses/:id` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/businesses/:id/portfolio` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/businesses/:id/reviews` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/professionals/:id` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/services/:id` | beauty.ts | requireBeautyAccess |  |
| GET | `/api/beauty/availability` | beauty.ts | requireBeautyAccess |  |
| POST | `/api/beauty/businesses` | beauty.ts | requireNotRestricted, requireBeautyAuthAccess |  |
| GET | `/api/beauty/my-businesses` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/my-businesses/:id` | beauty.ts | requireBeautyAuthAccess |  |
| PATCH | `/api/beauty/my-businesses/:id` | beauty.ts | requireBeautyAuthAccess |  |
| PUT | `/api/beauty/my-businesses/:id/hours` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/my-businesses/:id/services` | beauty.ts | requireBeautyAuthAccess |  |
| PATCH | `/api/beauty/my-businesses/:id/services/:serviceId` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/my-businesses/:id/professionals` | beauty.ts | requireBeautyAuthAccess |  |
| PATCH | `/api/beauty/my-businesses/:id/professionals/:proId` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/my-businesses/:id/portfolio` | beauty.ts | requireBeautyAuthAccess |  |
| DELETE | `/api/beauty/my-businesses/:id/portfolio/:itemId` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/appointments` | beauty.ts | requireNotRestricted, requireBeautyAuthAccess |  |
| GET | `/api/beauty/my-appointments` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/appointments/:id` | beauty.ts | requireBeautyAuthAccess |  |
| PATCH | `/api/beauty/appointments/:id/status` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/appointments/:id/reschedule` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/appointments/:id/cancel` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/appointments/:id/pay` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/center/:businessId/overview` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/center/:businessId/appointments` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/center/:businessId/revenue` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/center/:businessId/calendar` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/center/:businessId/appointments/manual` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/center/:businessId/blocks` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/favorites/businesses/:id` | beauty.ts | requireBeautyAuthAccess |  |
| DELETE | `/api/beauty/favorites/businesses/:id` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/favorites` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/recently-viewed/:businessId` | beauty.ts | requireBeautyAuthAccess |  |
| GET | `/api/beauty/recently-viewed` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/appointments/:id/review` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/reviews/:id/reply` | beauty.ts | requireBeautyAuthAccess |  |
| POST | `/api/beauty/conversations` | beauty.ts | requireNotRestricted, requireBeautyAuthAccess |  |
| POST | `/api/beauty/reports` | beauty.ts | requireNotRestricted, requireBeautyAuthAccess |  |
| GET | `/api/beauty/admin/overview` | beauty.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/beauty/admin/businesses` | beauty.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/beauty/admin/businesses/:id/decide` | beauty.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/beauty/admin/categories` | beauty.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/beauty/admin/categories` | beauty.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/beauty/admin/countries` | beauty.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/beauty/admin/countries` | beauty.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/beauty/admin/reports` | beauty.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/beauty/admin/audit` | beauty.ts | requireAuth, requireSuperAdmin |  |

### blocks.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/users/me/blocks` | blocks.ts | requireAuth |  |
| POST | `/api/users/:id/block` | blocks.ts | requireAuth |  |
| DELETE | `/api/users/:id/block` | blocks.ts | requireAuth |  |

### bnpl.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/bnpl/settings` | bnpl.ts | none |  |
| GET | `/api/bnpl/eligibility` | bnpl.ts | requireAuth |  |
| POST | `/api/bnpl/checkout` | bnpl.ts | requireAuth |  |
| PATCH | `/api/admin/bnpl/settings` | bnpl.ts | requireAuth, requireAdmin |  |
| GET | `/api/admin/bnpl/analytics` | bnpl.ts | requireAuth, requireAdmin |  |

### boost.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/boost/methods` | boost.ts | requireAuth |  |
| POST | `/api/boost/estimate` | boost.ts | requireAuth |  |
| POST | `/api/listings/:id/boost/initiate` | boost.ts | requireAuth, requireNotRestricted, requireCardNotBlocked |  |
| POST | `/api/listings/:id/boost/confirm` | boost.ts | requireAuth |  |
| GET | `/api/boost/random-video` | boost.ts | optionalAuth |  |
| POST | `/api/boost/video-only` | boost.ts | requireAuth, requireNotRestricted, requireCardNotBlocked |  |
| POST | `/api/listings/:id/boost/stripe-checkout` | boost.ts | requireAuth, requireCardNotBlocked |  |
| GET | `/api/listings/:id/boosts` | boost.ts | requireAuth |  |
| GET | `/api/boost/my-active` | boost.ts | requireAuth |  |
| PATCH | `/api/boost/:boostId/video` | boost.ts | requireAuth |  |
| POST | `/api/boost/:boostId/cancel` | boost.ts | requireAuth |  |
| POST | `/api/boost/verify-stripe-payment` | boost.ts | requireAuth |  |

### boostAnalytics.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/boost-analytics` | boostAnalytics.ts | requireAuth |  |
| GET | `/api/boost-analytics/:boostId` | boostAnalytics.ts | requireAuth |  |
| POST | `/api/boost-analytics/events` | boostAnalytics.ts | optionalAuth |  |

### boosterPro.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/booster/meta` | boosterPro.ts | requireAuth |  |
| GET | `/api/booster/audiences` | boosterPro.ts | requireAuth |  |
| POST | `/api/booster/audiences` | boosterPro.ts | requireAuth |  |
| DELETE | `/api/booster/audiences/:id` | boosterPro.ts | requireAuth |  |
| GET | `/api/booster/campaigns` | boosterPro.ts | requireAuth |  |
| GET | `/api/booster/analytics` | boosterPro.ts | requireAuth |  |
| POST | `/api/booster/campaigns` | boosterPro.ts | requireAuth, requireNotRestricted, requireCardNotBlocked |  |
| POST | `/api/booster/campaigns/:id/pause` | boosterPro.ts | requireAuth |  |
| POST | `/api/booster/campaigns/:id/resume` | boosterPro.ts | requireAuth |  |
| POST | `/api/booster/events` | boosterPro.ts | optionalAuth |  |

### bridge.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/bridge/v1/users/search` | bridge.ts | none |  |
| POST | `/api/bridge/v1/wallet/credits` | bridge.ts | none |  |

### calculator.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/calculator/ask` | calculator.ts | requireAuth |  |

### cardCancellation.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/orders/:id/card-cancellation` | cardCancellation.ts | requireAuth |  |
| GET | `/api/admin/card-cancellations` | cardCancellation.ts | requireAuth, requireFinanceAdmin |  |

### cashout.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/cashout/request` | cashout.ts | requireAuth, requireCardNotBlocked |  |
| POST | `/api/cashout/stripe` | cashout.ts | requireAuth |  |
| GET | `/api/cashout/agent-transfer/pending` | cashout.ts | requireAuth |  |
| PATCH | `/api/cashout/agent-transfer/:id/complete` | cashout.ts | requireAuth |  |
| GET | `/api/cashout/my` | cashout.ts | requireAuth |  |
| GET | `/api/cashout/agent/pending` | cashout.ts | requireAuth |  |
| POST | `/api/cashout/agent/verify` | cashout.ts | requireAuth |  |
| GET | `/api/cashout/admin/all` | cashout.ts | requireFinanceAdmin |  |
| POST | `/api/cashout/admin/moncash/:requestId/reconcile` | cashout.ts | requireSuperAdmin |  |
| POST | `/api/cashout/admin/review` | cashout.ts | requireFinanceAdmin |  |
| GET | `/api/cashout/admin/agents` | cashout.ts | requireFinanceAdmin |  |
| POST | `/api/cashout/admin/agent/toggle` | cashout.ts | requireSuperAdmin |  |

### categories.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/categories` | categories.ts | none |  |

### chatbot.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/chatbot/status` | chatbot.ts | requireAuth |  |
| POST | `/api/chatbot/message` | chatbot.ts | requireAuth |  |

### comments.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/listings/:id/comments` | comments.ts | optionalAuth |  |
| POST | `/api/listings/:id/comments` | comments.ts | requireAuth, requireNotRestricted |  |
| PATCH | `/api/comments/:id` | comments.ts | requireAuth |  |
| DELETE | `/api/comments/:id` | comments.ts | requireAuth |  |
| POST | `/api/comments/:id/like` | comments.ts | requireAuth |  |
| DELETE | `/api/comments/:id/like` | comments.ts | requireAuth |  |

### credit-score.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/credit-score/my` | credit-score.ts | requireAuth |  |
| GET | `/api/credit-score/user/:id` | credit-score.ts | requireAuth |  |
| GET | `/api/admin/credit-scores` | credit-score.ts | requireAuth |  |

### delivery.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/delivery/application` | delivery.ts | requireAuth |  |
| GET | `/api/driver/my-application` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/application/upload` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/application/document` | delivery.ts | requireAuth |  |
| PUT | `/api/delivery/application/draft` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/apply` | delivery.ts | requireAuth |  |
| GET | `/api/admin/delivery/applications` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/approve` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/reject` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/request-changes` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/suspend` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/unsuspend` | delivery.ts | requireAdmin |  |
| GET | `/api/delivery/my-suspension` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/browse` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/available` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/my` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/:id/driver-view` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/accept` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/seller-self` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/seller-accept` | delivery.ts | requireAuth |  |
| PATCH | `/api/delivery/:id/seller-status` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/seller-verify-code` | delivery.ts | requireAuth |  |
| PATCH | `/api/delivery/:id/status` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/verify-code` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/report-buyer-absent` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/reschedule` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/driver-return` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/confirm-buyer-return` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/seller-closed` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/report-failed` | delivery.ts | requireAuth |  |
| POST | `/api/delivery/:id/confirm-return` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/tracking/:id` | delivery.ts | requireAuth |  |
| GET | `/api/admin/deliveries` | delivery.ts | requireAdmin |  |
| POST | `/api/admin/deliveries/:id/cancel` | delivery.ts | requireAdmin |  |
| POST | `/api/admin/deliveries/:id/force-complete` | delivery.ts | requireAdmin |  |
| GET | `/api/delivery/driver/zones` | delivery.ts | requireAuth |  |
| PATCH | `/api/delivery/driver/location` | delivery.ts | requireAuth |  |
| GET | `/api/admin/drivers/live` | delivery.ts | requireAdmin |  |
| GET | `/api/delivery/driver/stats` | delivery.ts | requireAuth |  |
| PATCH | `/api/admin/delivery/applications/:id/request-changes` | delivery.ts | requireAdmin |  |
| PATCH | `/api/admin/delivery/applications/:id/reactivate` | delivery.ts | requireAdmin |  |
| POST | `/api/delivery/calculate-price` | delivery.ts | requireAuth |  |
| GET | `/api/driver/delivery-history` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/cities` | delivery.ts | requireAuth |  |
| POST | `/api/delivery` | delivery.ts | requireAuth |  |
| GET | `/api/track/:trackingNumber` | delivery.ts | none |  |
| PATCH | `/api/delivery/:id/tip` | delivery.ts | requireAuth |  |
| GET | `/api/delivery/buyer/active` | delivery.ts | requireAuth |  |
| GET | `/api/admin/delivery/list` | delivery.ts | requireAdmin |  |
| POST | `/api/delivery/:id/driver-cancel` | delivery.ts | requireAuth |  |

### digitalServices.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/services/hub` | digitalServices.ts | requireAuth |  |
| POST | `/api/services/digital/checkout` | digitalServices.ts | requireAuth, optionalAuth |  |
| POST | `/api/services/digital/orders/:id/checkout` | digitalServices.ts | requireAuth, optionalAuth |  |
| POST | `/api/services/digital/orders/:id/pay` | digitalServices.ts | requireAuth, optionalAuth |  |
| POST | `/api/services/digital/listings/:id/checkout` | digitalServices.ts | requireAuth, optionalAuth |  |
| GET | `/api/services/digital/profiles/:userId` | digitalServices.ts | optionalAuth |  |
| GET | `/api/services/digital/profile/me` | digitalServices.ts | requireAuth |  |
| PUT | `/api/services/digital/profile` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/listings` | digitalServices.ts | optionalAuth |  |
| GET | `/api/services/digital/listings/:id` | digitalServices.ts | optionalAuth |  |
| POST | `/api/services/digital/listings` | digitalServices.ts | requireAuth |  |
| PATCH | `/api/services/digital/listings/:id` | digitalServices.ts | requireAuth |  |
| PUT | `/api/services/digital/listings/:id/packages` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/listings/:id/packages` | digitalServices.ts | optionalAuth |  |
| POST | `/api/services/digital/custom-offers` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/custom-offers` | digitalServices.ts | requireAuth |  |
| PATCH | `/api/services/digital/custom-offers/:id` | digitalServices.ts | requireAuth |  |
| POST | `/api/services/digital/orders` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/orders` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/orders/:id` | digitalServices.ts | requireAuth |  |
| PATCH | `/api/services/digital/orders/:id` | digitalServices.ts | requireAuth |  |
| POST | `/api/services/digital/orders/:id/reviews` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/listings/:id/reviews` | digitalServices.ts | requireAuth, optionalAuth |  |
| POST | `/api/services/digital/orders/:id/disputes` | digitalServices.ts | requireAuth |  |
| POST | `/api/services/digital/orders/:id/files` | digitalServices.ts | requireAuth |  |
| GET | `/api/services/digital/orders/:id/files` | digitalServices.ts | requireAuth |  |
| POST | `/api/services/digital/ai/listing-assist` | digitalServices.ts | requireAuth |  |

### driverSelfie.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/driver/selfie-session` | driverSelfie.ts | none |  |
| GET | `/api/driver/selfie-session/:id` | driverSelfie.ts | none |  |
| POST | `/api/driver/selfie-session/:id/complete` | driverSelfie.ts | none |  |

### favorites.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/favorites` | favorites.ts | requireAuth |  |
| POST | `/api/favorites/:listingId` | favorites.ts | requireAuth |  |
| DELETE | `/api/favorites/:listingId` | favorites.ts | requireAuth |  |

### fintech.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/fintech/vendors` | fintech.ts | none |  |
| GET | `/api/fintech/vendor/me` | fintech.ts | requireAuth |  |
| PUT | `/api/fintech/vendor/me` | fintech.ts | requireAuth |  |
| GET | `/api/fintech/vendor/stats` | fintech.ts | requireAuth |  |
| GET | `/api/fintech/vendor/orders` | fintech.ts | requireAuth |  |
| GET | `/api/fintech/vendor/payouts` | fintech.ts | requireAuth |  |
| GET | `/api/fintech/orders` | fintech.ts | requireAuth |  |
| POST | `/api/fintech/orders` | fintech.ts | requireAuth |  |
| POST | `/api/fintech/orders/:id/complete` | fintech.ts | requireFinanceAdmin |  |
| GET | `/api/fintech/admin/stats` | fintech.ts | requireFinanceAdmin |  |
| GET | `/api/fintech/admin/vendors` | fintech.ts | requireFinanceAdmin |  |
| POST | `/api/fintech/admin/vendors/:id/pay` | fintech.ts | requireFinanceAdmin |  |
| GET | `/api/fintech/admin/orders` | fintech.ts | requireFinanceAdmin |  |
| GET | `/api/fintech/admin/payouts` | fintech.ts | requireFinanceAdmin |  |

### flex-card.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/admin/flex-card/block` | flex-card.ts | requireFinanceAdmin |  |
| POST | `/api/admin/flex-card/adjust` | flex-card.ts | requireFinanceAdmin |  |
| POST | `/api/admin/flex-card/unblock` | flex-card.ts | requireFinanceAdmin |  |
| GET | `/api/admin/flex-card` | flex-card.ts | requireFinanceAdmin |  |
| GET | `/api/admin/flex-card/users` | flex-card.ts | requireFinanceAdmin |  |
| GET | `/api/flex-card/me` | flex-card.ts | requireAuth |  |
| GET | `/api/admin/flex-card/:userId` | flex-card.ts | requireFinanceAdmin |  |
| POST | `/api/flex-card/repay` | flex-card.ts | requireAuth |  |
| POST | `/api/admin/flex-card/record-repayment` | flex-card.ts | requireFinanceAdmin |  |

### flexaAi.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/flexa-ai/status` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/support` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/product-assist` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/restaurant-assist` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/product-description` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/translate` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/boost-recommend` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/seller-insights` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/admin-assist` | flexaAi.ts | requireAdmin |  |
| POST | `/api/flexa-ai/scan-product` | flexaAi.ts | requireAuth |  |
| POST | `/api/flexa-ai/autoparts-scan` | flexaAi.ts | requireAuth |  |

### fraud.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/fraud/fingerprint` | fraud.ts | requireAuth |  |
| GET | `/api/admin/fraud/dashboard` | fraud.ts | requireAdmin |  |
| GET | `/api/admin/fraud/alerts` | fraud.ts | requireAdmin |  |
| POST | `/api/admin/fraud/alerts/:id/resolve` | fraud.ts | requireAdmin |  |
| GET | `/api/admin/fraud/users` | fraud.ts | requireAdmin |  |
| GET | `/api/admin/fraud/user/:id` | fraud.ts | requireAdmin |  |
| POST | `/api/admin/fraud/user/:id/action` | fraud.ts | requireAdmin |  |
| GET | `/api/admin/fraud/events` | fraud.ts | requireAdmin |  |
| GET | `/api/admin/fraud/rules` | fraud.ts | requireAdmin |  |
| POST | `/api/admin/fraud/rules` | fraud.ts | requireAdmin |  |

### global-search.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/search/global` | global-search.ts | optionalAuth |  |
| POST | `/api/search/global` | global-search.ts | optionalAuth |  |

### haiti-money.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/wallet/haiti/providers` | haiti-money.ts | requireAuth |  |
| POST | `/api/wallet/haiti/quote` | haiti-money.ts | requireAuth |  |
| POST | `/api/wallet/haiti/initiate` | haiti-money.ts | requireAuth |  |
| POST | `/api/wallet/haiti/reconcile` | haiti-money.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/wallet/haiti/admin/transactions` | haiti-money.ts | requireSuperAdmin |  |
| POST | `/api/wallet/haiti/admin/reconcile/:userId` | haiti-money.ts | requireSuperAdmin |  |
| POST | `/api/wallet/haiti/admin/reconcile-transaction/:transactionId` | haiti-money.ts | requireSuperAdmin |  |

### health.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/healthz` | health.ts | none |  |

### jobs.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/jobs` | jobs.ts | requireAuth |  |
| GET | `/api/jobs/me` | jobs.ts | requireAuth |  |
| GET | `/api/jobs/:id` | jobs.ts | requireAuth |  |
| POST | `/api/jobs` | jobs.ts | requireAuth, requireNotRestricted |  |
| POST | `/api/jobs/:id/pay` | jobs.ts | requireAuth |  |
| POST | `/api/jobs/:id/claim` | jobs.ts | requireAuth |  |
| DELETE | `/api/jobs/:id` | jobs.ts | requireAuth |  |
| GET | `/api/jobs/my-applications` | jobs.ts | requireAuth |  |
| GET | `/api/jobs/employer-status` | jobs.ts | requireAuth |  |
| POST | `/api/jobs/employer-apply` | jobs.ts | requireAuth |  |
| GET | `/api/jobs/:id/applications` | jobs.ts | requireAuth |  |
| POST | `/api/jobs/:id/apply` | jobs.ts | requireAuth, requireNotRestricted |  |
| PATCH | `/api/jobs/:id/applications/:appId` | jobs.ts | requireAuth |  |
| GET | `/api/admin/employer-verifications` | jobs.ts | requireSuperAdmin |  |
| PATCH | `/api/admin/employer-verifications/:id` | jobs.ts | requireSuperAdmin |  |

### kyc.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/kyc/status` | kyc.ts | requireAuth |  |
| POST | `/api/kyc/submit` | kyc.ts | requireAuth |  |
| GET | `/api/admin/kyc` | kyc.ts | requireAdmin |  |
| GET | `/api/admin/kyc/:userId/documents` | kyc.ts | requireSuperAdmin |  |
| PATCH | `/api/admin/kyc/:userId/decide` | kyc.ts | requireAdmin |  |

### listings.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/listings` | listings.ts | optionalAuth |  |
| GET | `/api/listings/trending` | listings.ts | optionalAuth |  |
| GET | `/api/listings/foryou` | listings.ts | optionalAuth |  |
| GET | `/api/listings/featured` | listings.ts | optionalAuth |  |
| GET | `/api/listings/boosted-feed` | listings.ts | optionalAuth |  |
| POST | `/api/listings` | listings.ts | requireAuth, requireListingPublicationAccess |  |
| GET | `/api/listings/my-count` | listings.ts | requireAuth |  |
| GET | `/api/listings/:id` | listings.ts | optionalAuth |  |
| PUT | `/api/listings/:id` | listings.ts | requireAuth |  |
| POST | `/api/listings/:id/appeal` | listings.ts | requireAuth |  |
| POST | `/api/listings/:id/resubmit` | listings.ts | requireAuth, requireListingPublicationAccess |  |
| DELETE | `/api/listings/:id` | listings.ts | requireAuth |  |
| DELETE | `/api/listings/:id/video` | listings.ts | requireAuth |  |
| POST | `/api/listings/:id/boost` | listings.ts | requireAuth |  |
| POST | `/api/listings/:id/purchase` | listings.ts | requireAuth |  |
| POST | `/api/listings/:id/view` | listings.ts | optionalAuth |  |
| POST | `/api/listings/:id/share` | listings.ts | optionalAuth |  |
| POST | `/api/listings/:id/impression` | listings.ts | optionalAuth |  |
| POST | `/api/listings/:id/mark-sold` | listings.ts | requireAuth |  |
| PATCH | `/api/listings/:id/restock` | listings.ts | requireAuth, requireNotRestricted |  |
| POST | `/api/listings/search-history` | listings.ts | requireAuth |  |
| GET | `/api/listings/search-history` | listings.ts | requireAuth |  |
| GET | `/api/listings/personalized` | listings.ts | requireAuth |  |

### loans.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/loans/eligibility` | loans.ts | requireAuth |  |
| POST | `/api/loans/apply` | loans.ts | requireAuth |  |
| GET | `/api/loans/my` | loans.ts | requireAuth |  |
| GET | `/api/loans/my/installments` | loans.ts | requireAuth |  |
| POST | `/api/loans/:id/retry-payment` | loans.ts | requireAuth |  |
| GET | `/api/admin/loans` | loans.ts | requireAuth |  |
| GET | `/api/admin/loans/:id/installments` | loans.ts | requireAuth |  |
| POST | `/api/admin/loans/:id/installments/:instId/retry` | loans.ts | requireAuth |  |
| PATCH | `/api/admin/loans/:id` | loans.ts | requireAuth |  |

### locations.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/locations/autocomplete` | locations.ts | requireAuth |  |

### mediaReviews.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/media-reviews/mine` | mediaReviews.ts | requireAuth |  |
| GET | `/api/media-reviews/:id` | mediaReviews.ts | requireAuth |  |
| POST | `/api/media-reviews/:id/appeal` | mediaReviews.ts | requireAuth |  |
| POST | `/api/media-reviews/:id/replace` | mediaReviews.ts | requireAuth |  |
| GET | `/api/admin/media-reviews` | mediaReviews.ts | requireModerator |  |
| POST | `/api/admin/media-reviews/:id/decide` | mediaReviews.ts | requireModerator |  |
| POST | `/api/admin/media-reviews/:id/appeal-decision` | mediaReviews.ts | requireModerator |  |
| POST | `/api/admin/media-reviews/sweep` | mediaReviews.ts | requireModerator |  |

### messages.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/conversations/unread-count` | messages.ts | requireAuth |  |
| GET | `/api/conversations` | messages.ts | requireAuth |  |
| POST | `/api/conversations` | messages.ts | requireAuth, requireNotRestricted |  |
| GET | `/api/conversations/:id/messages` | messages.ts | requireAuth |  |
| POST | `/api/conversations/:id/messages` | messages.ts | requireAuth, requireNotRestricted |  |
| PATCH | `/api/conversations/:id/messages/:msgId/listened` | messages.ts | requireAuth |  |
| DELETE | `/api/conversations/:id/messages/:msgId` | messages.ts | requireAuth |  |

### moncash-otp.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/moncash/otp/send` | moncash-otp.ts | requireAuth |  |
| POST | `/api/moncash/otp/verify` | moncash-otp.ts | requireAuth |  |

### moncash-pay.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/moncash/pay` | moncash-pay.ts | requireAuth |  |
| POST | `/api/bazik/webhook` | moncash-pay.ts | none |  |
| GET | `/api/bazik/return` | moncash-pay.ts | none |  |
| GET | `/api/moncash/return` | moncash-pay.ts | none |  |

### music.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/music/sponsored-ad` | music.ts | optionalAuth |  |
| GET | `/api/music` | music.ts | none |  |
| GET | `/api/music/purchased` | music.ts | requireAuth |  |
| GET | `/api/music/playlists` | music.ts | none |  |
| GET | `/api/music/playlists/:id` | music.ts | none |  |
| GET | `/api/music/library` | music.ts | requireAuth |  |
| GET | `/api/music/artist/plan` | music.ts | requireAuth |  |
| POST | `/api/music/artist/subscribe` | music.ts | requireAuth |  |
| POST | `/api/music/artist/subscribe/wallet` | music.ts | requireAuth, requireCardNotBlocked |  |
| POST | `/api/music/:id/buy` | music.ts | requireAuth |  |
| POST | `/api/music/:id/buy/wallet` | music.ts | requireAuth |  |
| GET | `/api/music/diagnose` | music.ts | none |  |
| POST | `/api/music/upload-signature` | music.ts | requireAuth |  |
| POST | `/api/music/register` | music.ts | requireAuth |  |
| POST | `/api/music/upload` | music.ts | requireAuth |  |
| POST | `/api/admin/music` | music.ts | requireAdmin |  |
| PUT | `/api/music/:id` | music.ts | requireAuth |  |
| DELETE | `/api/music/:id` | music.ts | requireAuth |  |
| PUT | `/api/admin/music/:id` | music.ts | requireAdmin |  |
| DELETE | `/api/admin/music/:id` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/storage-stats` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/bulk-action` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/providers` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/providers/connect` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/providers/disconnect` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/providers/test` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/pixabay/search` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/jamendo/search` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/jamendo/bulk` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/import` | music.ts | requireAdmin |  |
| PUT | `/api/admin/music/:id/monetization` | music.ts | requireAdmin |  |
| PUT | `/api/admin/music/:id/copyright` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/playlists` | music.ts | requireAdmin |  |
| POST | `/api/admin/music/playlists` | music.ts | requireAdmin |  |
| PUT | `/api/admin/music/playlists/:id` | music.ts | requireAdmin |  |
| DELETE | `/api/admin/music/playlists/:id` | music.ts | requireAdmin |  |
| GET | `/api/admin/music/artists` | music.ts | requireAdmin |  |
| PUT | `/api/admin/music/artists/verify` | music.ts | requireAdmin |  |
| GET | `/api/music/stream/*key` | music.ts | none |  |
| GET | `/api/music/stream-url/:trackId` | music.ts | none |  |
| GET | `/api/music/activity` | music.ts | requireAuth |  |
| GET | `/api/music/:id/likes` | music.ts | optionalAuth |  |
| POST | `/api/music/:id/like` | music.ts | requireAuth |  |
| GET | `/api/music/:id/comments` | music.ts | none |  |
| POST | `/api/music/:id/comments` | music.ts | requireAuth |  |
| DELETE | `/api/music/comments/:commentId` | music.ts | requireAuth |  |
| POST | `/api/music/cleanup-orphan` | music.ts | requireAuth |  |
| GET | `/api/music/:id` | music.ts | none |  |

### notifications.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/notifications` | notifications.ts | requireAuth |  |
| GET | `/api/notifications/unread-count` | notifications.ts | requireAuth |  |
| POST | `/api/notifications/read-all` | notifications.ts | requireAuth |  |
| POST | `/api/notifications/:id/read` | notifications.ts | requireAuth |  |
| GET | `/api/notifications/:id` | notifications.ts | requireAuth |  |
| POST | `/api/notifications/video-ready` | notifications.ts | requireAuth |  |

### offers.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/offers/stream` | offers.ts | none |  |
| GET | `/api/offers` | offers.ts | requireAuth |  |
| POST | `/api/offers` | offers.ts | requireAuth |  |
| POST | `/api/offers/:id/accept` | offers.ts | requireAuth |  |
| POST | `/api/offers/:id/reject` | offers.ts | requireAuth |  |
| POST | `/api/offers/:id/counter` | offers.ts | requireAuth |  |
| POST | `/api/offers/:id/accept-counter` | offers.ts | requireAuth |  |

### og.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/og/:id` | og.ts | none |  |
| GET | `/api/og/music/:id` | og.ts | none |  |

### payment-providers.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/payment-providers` | payment-providers.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/admin/payment-providers/:provider` | payment-providers.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/usdt-wallet` | payment-providers.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/admin/usdt-wallet` | payment-providers.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/payment-providers/enabled` | payment-providers.ts | none |  |
| GET | `/api/payment-providers/usdt-wallet` | payment-providers.ts | none |  |
| GET | `/api/payment-providers/numbers` | payment-providers.ts | none |  |

### phone-otp.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/otp/send` | phone-otp.ts | optionalAuth |  |
| POST | `/api/otp/verify` | phone-otp.ts | optionalAuth |  |

### presence.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/users/:id/presence` | presence.ts | requireAuth |  |
| POST | `/api/presence/ping` | presence.ts | requireAuth |  |

### promo.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/promo/campaign` | promo.ts | none |  |
| GET | `/api/promo/progress` | promo.ts | requireAuth |  |
| POST | `/api/promo/validate` | promo.ts | requireAuth |  |
| GET | `/api/admin/promo/codes` | promo.ts | requireAuth, requireAdmin |  |
| POST | `/api/admin/promo/codes` | promo.ts | requireAuth, requireAdmin |  |
| PATCH | `/api/admin/promo/codes/:id` | promo.ts | requireAuth, requireAdmin |  |
| GET | `/api/admin/promo/campaign` | promo.ts | requireAuth, requireAdmin |  |
| PUT | `/api/admin/promo/campaign` | promo.ts | requireAuth, requireAdmin |  |

### promoPurchaseCommissions.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/promo-purchase-commissions/my` | promoPurchaseCommissions.ts | requireAuth |  |
| POST | `/api/promo-purchase-commissions/regenerate-code` | promoPurchaseCommissions.ts | requireAuth |  |
| POST | `/api/promo-purchase-commissions/withdraw` | promoPurchaseCommissions.ts | requireAuth |  |

### push.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/push/vapid-public-key` | push.ts | requireAuth |  |
| POST | `/api/push/subscribe` | push.ts | requireAuth |  |
| POST | `/api/push/unsubscribe` | push.ts | requireAuth |  |
| POST | `/api/push/apns-token` | push.ts | requireAuth |  |
| POST | `/api/push/expo-token` | push.ts | requireAuth |  |
| DELETE | `/api/push/expo-token` | push.ts | requireAuth |  |
| POST | `/api/push/test-apns` | push.ts | requireAdmin |  |
| GET | `/api/push/tokens` | push.ts | requireAdmin |  |
| GET | `/api/push/tokens/detail` | push.ts | requireAdmin |  |
| GET | `/api/push/manual-recipients` | push.ts | requireRole("superadmin") |  |
| POST | `/api/push/manual-send` | push.ts | requireRole("superadmin") |  |
| POST | `/api/push/test-expo` | push.ts | requireAdmin |  |
| GET | `/api/push/apns-status` | push.ts | none |  |
| GET | `/api/push/test-ios-latest` | push.ts | none |  |
| POST | `/api/push/apns-debug` | push.ts | none |  |
| GET | `/api/push/apns-debug` | push.ts | none |  |

### ratings.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/delivery/:id/rate-driver` | ratings.ts | requireAuth |  |
| GET | `/api/delivery/:id/rating-status` | ratings.ts | requireAuth |  |
| GET | `/api/driver/my-reviews` | ratings.ts | requireAuth |  |
| GET | `/api/admin/driver-reviews` | ratings.ts | requireAdmin |  |
| PATCH | `/api/admin/driver-reviews/:id/flag` | ratings.ts | requireAdmin |  |
| PATCH | `/api/admin/drivers/:id/unflag` | ratings.ts | requireAdmin |  |
| PATCH | `/api/delivery/:id/photos` | ratings.ts | requireAuth |  |

### recovery.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/recovery/start` | recovery.ts | none |  |
| POST | `/api/recovery/verify-otp` | recovery.ts | none |  |
| POST | `/api/recovery/resend-otp` | recovery.ts | none |  |
| POST | `/api/recovery/get-questions` | recovery.ts | none |  |
| POST | `/api/recovery/verify-security` | recovery.ts | none |  |
| POST | `/api/recovery/reset-password` | recovery.ts | none |  |
| POST | `/api/recovery/setup-questions` | recovery.ts | requireAuth |  |
| GET | `/api/recovery/has-questions` | recovery.ts | requireAuth |  |
| GET | `/api/recovery/questions-list` | recovery.ts | requireAuth |  |
| GET | `/api/recovery/my-questions` | recovery.ts | requireAuth |  |

### referrals.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/referrals/my-stats` | referrals.ts | requireAuth |  |
| GET | `/api/referrals/leaderboard` | referrals.ts | none |  |
| GET | `/api/admin/referrals` | referrals.ts | requireAdmin |  |
| PUT | `/api/admin/referrals/:id/adjust` | referrals.ts | requireAdmin |  |
| PUT | `/api/admin/referrals/:id/flag` | referrals.ts | requireAdmin |  |
| GET | `/api/admin/referrals/stats` | referrals.ts | requireAdmin |  |

### reports.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/reports` | reports.ts | requireAuth |  |
| GET | `/api/admin/reports` | reports.ts | requireRole("moderator") |  |

### restaurants.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/restaurants/launch` | restaurants.ts | none |  |
| GET | `/api/restaurants/food-safety/quiz` | restaurants.ts | requireAuth, requireRestaurantAuthAccess, requireRestaurantAccess |  |
| GET | `/api/restaurants/identity/privacy-notice` | restaurants.ts | requireAuth, requireRestaurantAccess |  |
| GET | `/api/restaurants/identity/document` | restaurants.ts | requireAuth, requireRestaurantAccess |  |
| GET | `/api/restaurants` | restaurants.ts | requireRestaurantAccess |  |
| GET | `/api/restaurants/mine` | restaurants.ts | requireRestaurantAuthAccess |  |
| GET | `/api/restaurants/me/orders` | restaurants.ts | requireRestaurantAuthAccess |  |
| PATCH | `/api/restaurants/me/orders/:orderId` | restaurants.ts | requireRestaurantAuthAccess |  |
| GET | `/api/restaurants/me/reservations` | restaurants.ts | requireAuth |  |
| PATCH | `/api/restaurants/me/reservations/:reservationId` | restaurants.ts | requireAuth |  |
| GET | `/api/restaurants/me/notifications` | restaurants.ts | requireAuth, requireRestaurantAccess |  |
| GET | `/api/restaurants/:id` | restaurants.ts | requireRestaurantAccess |  |
| POST | `/api/restaurants/:id/conversations` | restaurants.ts | requireAuth, requireNotRestricted |  |
| GET | `/api/restaurants/:id/daily-menu` | restaurants.ts | requireRestaurantAccess |  |
| POST | `/api/restaurants` | restaurants.ts | requireRestaurantAuthAccess |  |
| PATCH | `/api/restaurants/:id` | restaurants.ts | requireRestaurantAuthAccess |  |
| PUT | `/api/restaurants/:id/hours` | restaurants.ts | requireRestaurantAuthAccess |  |
| PATCH | `/api/restaurants/:id/operating-location` | restaurants.ts | requireAuth |  |
| GET | `/api/restaurants/:id/owner-stats` | restaurants.ts | requireAuth |  |
| PUT | `/api/restaurants/:id/delivery` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/:id/delivery-quote` | restaurants.ts | requireRestaurantAccess |  |
| GET | `/api/restaurants/:id/delivery-staff` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/:id/delivery-staff` | restaurants.ts | requireRestaurantAuthAccess |  |
| PATCH | `/api/restaurants/:id/delivery-staff/:staffId` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/me/orders/:orderId/assign-staff` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/me/orders/:orderId/failed-delivery` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/:id/identity` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/food-safety` | restaurants.ts | requireAuth |  |
| GET | `/api/restaurants/:id/dish-models` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/dish-models` | restaurants.ts | requireRestaurantAuthAccess |  |
| PATCH | `/api/restaurants/:id/dish-models/:dishId` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/daily-menu/items` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/orders` | restaurants.ts | requireRestaurantAuthAccess | country: assertCountryAllowsPublicOps |
| GET | `/api/restaurants/:id/orders` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/me/orders/:orderId/confirm-pin` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/me/orders/:orderId/refund` | restaurants.ts | requireRestaurantAuthAccess |  |
| GET | `/api/restaurants/:id/dish-models/:dishId/options` | restaurants.ts | requireRestaurantAccess |  |
| POST | `/api/restaurants/:id/dish-models/:dishId/option-groups` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/:id/option-groups/:groupId/options` | restaurants.ts | requireRestaurantAuthAccess |  |
| POST | `/api/restaurants/:id/reservations` | restaurants.ts | requireRestaurantAuthAccess |  |
| GET | `/api/restaurants/:id/reservations` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/ratings` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/dish-comments` | restaurants.ts | requireAuth |  |
| GET | `/api/restaurants/:id/dish-comments` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/dish-comments/:commentId/reply` | restaurants.ts | requireAuth |  |
| POST | `/api/restaurants/:id/reports` | restaurants.ts | requireAuth |  |
| GET | `/api/admin/restaurants/countries` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/admin/restaurants/countries/:countryCode` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/restaurants/countries/:countryCode/jurisdictions` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/admin/restaurants/countries/:countryCode/jurisdictions` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/restaurants/countries/:countryCode/requirements` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/admin/restaurants/countries/:countryCode/requirements` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/restaurants/regulatory-audit` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/restaurants` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/admin/restaurants/identity/pending` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| PATCH | `/api/admin/restaurants/identity/:idvId/decide` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| PATCH | `/api/admin/restaurants/:id/application` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| PATCH | `/api/admin/restaurants/:id/suspend` | restaurants.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/restaurants/:id/stats` | restaurants.ts | requireAuth |  |

### returns.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/orders/:id/return` | returns.ts | requireAuth |  |
| GET | `/api/orders/:id/return` | returns.ts | requireAuth |  |
| POST | `/api/returns/:returnId/seller-respond` | returns.ts | requireAuth |  |
| POST | `/api/returns/:returnId/buyer-ship` | returns.ts | requireAuth |  |
| POST | `/api/admin/returns/:returnId/decide` | returns.ts | requireAuth, requireAdmin |  |
| GET | `/api/admin/returns` | returns.ts | requireAuth, requireAdmin |  |

### reviews.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/reviews` | reviews.ts | requireAuth |  |

### s3-upload.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/upload` | s3-upload.ts | requireAuth |  |
| POST | `/api/storage/uploads/image-fallback` | s3-upload.ts | requireAuth |  |

### seller-payouts.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/seller/payout-account` | seller-payouts.ts | requireAuth |  |
| PUT | `/api/seller/payout-account/moncash` | seller-payouts.ts | requireAuth |  |
| PATCH | `/api/seller/payout-account/card-method` | seller-payouts.ts | requireAuth |  |
| PUT | `/api/seller/payout-account` | seller-payouts.ts | requireAuth |  |
| PUT | `/api/seller/payout-account/bank` | seller-payouts.ts | requireAuth |  |
| GET | `/api/admin/seller-payout-accounts` | seller-payouts.ts | requireFinanceAdmin |  |
| POST | `/api/admin/seller-payout-accounts/:id/verify` | seller-payouts.ts | requireFinanceAdmin |  |
| POST | `/api/admin/seller-payout-accounts/:id/reject` | seller-payouts.ts | requireFinanceAdmin |  |
| POST | `/api/admin/seller-payout-accounts/:id/verify-bank` | seller-payouts.ts | requireFinanceAdmin |  |
| POST | `/api/admin/seller-payout-accounts/:id/reject-bank` | seller-payouts.ts | requireFinanceAdmin |  |
| GET | `/api/admin/seller-payouts` | seller-payouts.ts | requireFinanceAdmin |  |
| POST | `/api/admin/seller-payouts/:id/mark-paid` | seller-payouts.ts | requireFinanceAdmin |  |
| GET | `/api/admin/seller-payouts/stats` | seller-payouts.ts | requireFinanceAdmin |  |

### sellerAnalytics.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/seller/analytics` | sellerAnalytics.ts | requireAuth |  |

### seo.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/seo/listings/:id` | seo.ts | none |  |
| GET | `/api/seo/categories/:slug` | seo.ts | none |  |

### services.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/services/launch` | services.ts | none |  |
| GET | `/api/services/categories` | services.ts | requireServicesAccess |  |
| GET | `/api/services/countries` | services.ts | requireServicesAccess |  |
| GET | `/api/services/businesses` | services.ts | requireServicesAccess |  |
| GET | `/api/services/businesses/:id` | services.ts | requireServicesAccess |  |
| GET | `/api/services/businesses/:id/portfolio` | services.ts | requireServicesAccess |  |
| GET | `/api/services/businesses/:id/reviews` | services.ts | requireServicesAccess |  |
| GET | `/api/services/staff/:id` | services.ts | requireServicesAccess |  |
| GET | `/api/services/professionals/:id` | services.ts | requireServicesAccess |  |
| GET | `/api/services/offerings/:id` | services.ts | requireServicesAccess |  |
| GET | `/api/services/services/:id` | services.ts | requireServicesAccess |  |
| GET | `/api/services/availability` | services.ts | requireServicesAccess |  |
| POST | `/api/services/businesses` | services.ts | requireNotRestricted, requireServicesAuthAccess |  |
| GET | `/api/services/my-businesses` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/my-businesses/:id` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id` | services.ts | requireServicesAuthAccess |  |
| PUT | `/api/services/my-businesses/:id/hours` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/offerings` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id/offerings/:offeringId` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/staff` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id/staff/:staffId` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/services` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id/services/:serviceId` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/professionals` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id/professionals/:proId` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/portfolio` | services.ts | requireServicesAuthAccess |  |
| DELETE | `/api/services/my-businesses/:id/portfolio/:itemId` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings` | services.ts | requireNotRestricted, requireServicesAuthAccess |  |
| GET | `/api/services/my-bookings` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/bookings/:id` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/bookings/:id/status` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/reschedule` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/cancel` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/pay` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/center/:businessId/overview` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/center/:businessId/bookings` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/center/:businessId/revenue` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/center/:businessId/calendar` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/center/:businessId/bookings/manual` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/center/:businessId/blocks` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/favorites/businesses/:id` | services.ts | requireServicesAuthAccess |  |
| DELETE | `/api/services/favorites/businesses/:id` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/favorites` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/recently-viewed/:businessId` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/recently-viewed` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/review` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/reviews/:id/reply` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/conversations` | services.ts | requireNotRestricted, requireServicesAuthAccess |  |
| POST | `/api/services/reports` | services.ts | requireNotRestricted, requireServicesAuthAccess |  |
| GET | `/api/services/admin/overview` | services.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/services/admin/businesses` | services.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/services/admin/businesses/:id/decide` | services.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/services/admin/categories` | services.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/services/admin/categories` | services.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/services/admin/countries` | services.ts | requireAuth, requireSuperAdmin |  |
| PUT | `/api/services/admin/countries` | services.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/services/admin/reports` | services.ts | requireAuth, requireSuperAdmin |  |
| GET | `/api/services/admin/audit` | services.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/services/quotes` | services.ts | requireNotRestricted, requireServicesAuthAccess |  |
| GET | `/api/services/my-quotes` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/center/:businessId/quotes` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/quotes/:id/respond` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/quotes/:id/accept` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/quotes/:id/convert-to-booking` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/quotes/:id/reject` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/my-businesses/:id/licenses` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/licenses` | services.ts | requireServicesAuthAccess |  |
| PATCH | `/api/services/my-businesses/:id/licenses/:licenseId` | services.ts | requireServicesAuthAccess |  |
| GET | `/api/services/my-businesses/:id/identity` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/my-businesses/:id/identity` | services.ts | requireServicesAuthAccess |  |
| POST | `/api/services/admin/identity/:id/decide` | services.ts | requireAuth, requireSuperAdmin |  |

### servicesSafety.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/services/safety/eligibility` | servicesSafety.ts | requireServicesAuthAccess |  |
| GET | `/api/services/admin/control-center-module` | servicesSafety.ts | requireAdmin, requireAdminOrModerator |  |
| POST | `/api/services/bookings/:id/verify-start-pin` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/verify-end-pin` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/pin-recovery` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| POST | `/api/services/incidents` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| POST | `/api/services/safety/emergency` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| GET | `/api/services/safety/trusted-contacts` | servicesSafety.ts | requireServicesAuthAccess |  |
| POST | `/api/services/safety/trusted-contacts` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| PATCH | `/api/services/safety/trusted-contacts/:id` | servicesSafety.ts | requireServicesAuthAccess |  |
| DELETE | `/api/services/safety/trusted-contacts/:id` | servicesSafety.ts | requireServicesAuthAccess |  |
| POST | `/api/services/bookings/:id/live-location` | servicesSafety.ts | requireNotRestricted, requireServicesAuthAccess |  |
| DELETE | `/api/services/bookings/:id/live-location` | servicesSafety.ts | requireServicesAuthAccess |  |
| GET | `/api/services/admin/live-monitoring` | servicesSafety.ts | requireAdmin, requireAdminOrModerator |  |
| GET | `/api/services/admin/live-monitoring/:bookingId` | servicesSafety.ts | requireAdmin, requireAdminOrModerator |  |
| PATCH | `/api/services/admin/safety-alerts/:id` | servicesSafety.ts | requireAdmin, requireAdminOrModerator |  |
| POST | `/api/services/admin/bookings/:id/pin-recovery-issue` | servicesSafety.ts | requireAuth |  |

### shipping.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/shipping/countries` | shipping.ts | none |  |
| GET | `/api/shipping/carriers` | shipping.ts | none |  |
| POST | `/api/shipping/quote` | shipping.ts | none |  |
| GET | `/api/shipping/return-policy` | shipping.ts | none |  |
| PATCH | `/api/orders/:id/tracking` | shipping.ts | requireAuth |  |
| GET | `/api/orders/:id/tracking` | shipping.ts | requireAuth |  |
| POST | `/api/delivery/local-quote` | shipping.ts | none |  |
| GET | `/api/delivery/countries` | shipping.ts | none |  |

### sitemap.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/sitemap-listings.xml` | sitemap.ts | none |  |
| GET | `/api/sitemap-categories.xml` | sitemap.ts | none |  |

### smartScan.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/smart-scan/barcode` | smartScan.ts | optionalAuth, requireSmartScanAccess | country: resolveScanCountry |
| POST | `/api/smart-scan/qr` | smartScan.ts | optionalAuth, requireSmartScanAccess | country: resolveScanCountry |
| POST | `/api/smart-scan/photo` | smartScan.ts | requireSmartScanAuth | country: resolveScanCountry |
| POST | `/api/smart-scan/manual` | smartScan.ts | optionalAuth, requireSmartScanAccess |  |
| GET | `/api/smart-scan/history` | smartScan.ts | requireSmartScanAuth |  |
| POST | `/api/smart-scan/qr/generate` | smartScan.ts | requireSmartScanAuth |  |

### stats.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/stats/home` | stats.ts | optionalAuth |  |

### storage.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/storage/wasabi-image` | storage.ts | optionalAuth |  |
| POST | `/api/storage/uploads/request-url` | storage.ts | requireAuth |  |
| PUT | `/api/storage/uploads/put-proxy/:token` | storage.ts | optionalAuth |  |
| POST | `/api/storage/uploads/chunk-init` | storage.ts | requireAuth |  |
| PUT | `/api/storage/uploads/chunk/:uploadId/:index` | storage.ts | requireAuth |  |
| POST | `/api/storage/uploads/chunk-finalize/:uploadId` | storage.ts | requireAuth |  |
| GET | `/api/storage/uploads/chunk-status/:uploadId` | storage.ts | requireAuth |  |
| GET | `/api/storage/video-stream` | storage.ts | optionalAuth |  |

### storeManager.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/seller/manager/invite` | storeManager.ts | requireAuth |  |
| DELETE | `/api/seller/manager` | storeManager.ts | requireAuth |  |
| GET | `/api/seller/manager` | storeManager.ts | requireAuth |  |
| GET | `/api/manager/me` | storeManager.ts | requireAuth |  |
| GET | `/api/manager/orders` | storeManager.ts | requireAuth |  |
| POST | `/api/manager/orders/:id/ready` | storeManager.ts | requireAuth |  |

### stripeCheckout.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/stripe/config` | stripeCheckout.ts | optionalAuth |  |
| GET | `/api/stripe/payment-methods` | stripeCheckout.ts | requireAuth |  |
| DELETE | `/api/stripe/payment-methods/:id` | stripeCheckout.ts | requireAuth |  |
| POST | `/api/stripe/checkout` | stripeCheckout.ts | requireAuth |  |
| GET | `/api/stripe/checkout/session` | stripeCheckout.ts | requireAuth |  |
| GET | `/api/stripe/checkout/complete-redirect` | stripeCheckout.ts | none |  |
| GET | `/api/stripe/checkout/activate` | stripeCheckout.ts | none |  |
| GET | `/api/admin/stripe/transactions` | stripeCheckout.ts | requireFinanceAdmin |  |
| GET | `/api/admin/stripe/commission` | stripeCheckout.ts | requireSuperAdmin |  |
| POST | `/api/admin/stripe/commission` | stripeCheckout.ts | requireSuperAdmin |  |

### stripeConnect.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/stripe/connect/status` | stripeConnect.ts | requireAuth |  |
| POST | `/api/stripe/connect/onboard` | stripeConnect.ts | requireAuth, requireSupportedStripeSellerCountry(user.country) |  |
| POST | `/api/stripe/connect/refresh` | stripeConnect.ts | requireAuth |  |
| POST | `/api/stripe/connect/dashboard` | stripeConnect.ts | requireAuth |  |
| GET | `/api/admin/stripe/vendors` | stripeConnect.ts | requireFinanceAdmin |  |

### subscription.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/subscription/plans` | subscription.ts | requireAuth |  |
| GET | `/api/subscription/android/status` | subscription.ts | requireAuth |  |
| GET | `/api/subscription/android/purchase-status` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/revenuecat/webhook` | subscription.ts | none |  |
| POST | `/api/subscription/revenuecat/android/webhook` | subscription.ts | none |  |
| GET | `/api/subscription/my` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/checkout` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/wallet-pay` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/portal` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/cancel` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/uncancel` | subscription.ts | requireAuth |  |
| GET | `/api/subscription/hidden-listings` | subscription.ts | requireAuth |  |
| POST | `/api/subscription/wallet-retry` | subscription.ts | requireAuth |  |
| GET | `/api/admin/subscriptions` | subscription.ts | requireSuperAdmin |  |
| POST | `/api/admin/subscriptions/grant` | subscription.ts | requireSuperAdmin |  |
| POST | `/api/admin/subscriptions/revoke` | subscription.ts | requireSuperAdmin |  |
| POST | `/api/subscription/checkout/verify` | subscription.ts | none |  |
| POST | `/api/admin/subscriptions/activate` | subscription.ts | requireSuperAdmin |  |

### support.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/support/unread-count` | support.ts | requireAuth |  |
| GET | `/api/support/threads` | support.ts | requireAuth |  |
| POST | `/api/support/threads` | support.ts | requireAuth |  |
| GET | `/api/support/threads/:id` | support.ts | requireAuth |  |
| POST | `/api/support/threads/:id/messages` | support.ts | requireAuth |  |
| POST | `/api/support/threads/:id/close` | support.ts | requireRole("support") |  |
| POST | `/api/support/threads/:id/reopen` | support.ts | requireAuth |  |
| POST | `/api/support/threads/:id/assign` | support.ts | requireRole("admin") |  |
| POST | `/api/support/threads/:id/claim` | support.ts | requireRole("support") |  |
| POST | `/api/support/threads/:id/release` | support.ts | requireRole("support") |  |
| POST | `/api/support/threads/:id/priority` | support.ts | requireRole("support") |  |
| POST | `/api/support/threads/:id/rate` | support.ts | requireAuth |  |
| GET | `/api/support/availability` | support.ts | requireAuth |  |
| POST | `/api/support/availability` | support.ts | requireAuth, requireRole("support") |  |
| GET | `/api/support/tickets/by-ref/:ref` | support.ts | requireAuth |  |
| GET | `/api/support/threads/:id/customer` | support.ts | requireRole("support") |  |
| GET | `/api/support/orders/:orderId` | support.ts | requireRole("support") |  |
| POST | `/api/support/copilot` | support.ts | requireRole("support") |  |
| GET | `/api/support/knowledge` | support.ts | requireAuth |  |
| POST | `/api/support/knowledge` | support.ts | requireRole("admin") |  |
| GET | `/api/admin/support/analytics` | support.ts | requireRole("support") |  |
| GET | `/api/admin/support/threads/:id/export` | support.ts | requireAdmin |  |
| GET | `/api/admin/chat/unread-count` | support.ts | requireAdmin |  |
| GET | `/api/admin/chat/admins` | support.ts | requireAdmin |  |
| GET | `/api/admin/chat/messages/:adminId` | support.ts | requireAdmin |  |
| POST | `/api/admin/chat/messages/:adminId` | support.ts | requireAdmin |  |

### tips.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/delivery/:id/tip` | tips.ts | requireAuth, requireCardNotBlocked |  |
| GET | `/api/delivery/:id/tip-status` | tips.ts | requireAuth |  |
| GET | `/api/driver/tip-stats` | tips.ts | requireAuth |  |
| GET | `/api/admin/driver-tips` | tips.ts | requireAdmin |  |

### trackingCenter.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/orders/:id/tracking` | trackingCenter.ts | requireAuth |  |
| PATCH | `/api/orders/:id/tracking` | trackingCenter.ts | requireAuth |  |
| GET | `/api/orders/:id/tracking` | trackingCenter.ts | requireAuth |  |
| GET | `/api/shipments/:trackingId` | trackingCenter.ts | requireAuth |  |

### transactions.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/commission/quote` | transactions.ts | requireAuth |  |
| GET | `/api/sales/dashboard` | transactions.ts | requireAuth |  |
| GET | `/api/sales/summary` | transactions.ts | requireAuth |  |
| GET | `/api/transactions/me` | transactions.ts | requireAuth |  |
| GET | `/api/orders/carriers` | transactions.ts | requireAuth |  |
| GET | `/api/orders/purchases` | transactions.ts | requireAuth |  |
| GET | `/api/orders/sales` | transactions.ts | requireAuth |  |
| GET | `/api/orders/:id` | transactions.ts | requireAuth |  |
| PATCH | `/api/orders/:id/shipping-address` | transactions.ts | requireAuth |  |
| GET | `/api/orders/:id/label` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/ship` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/seller-confirm-bus-code` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/confirm-delivery` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/pickup-update` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/simulate-tracking` | transactions.ts | requireAuth, requireSuperAdmin |  |
| POST | `/api/orders/:id/deliver` | transactions.ts | requireAuth |  |
| GET | `/api/admin/commission/settings` | transactions.ts | requireSuperAdmin |  |
| PUT | `/api/admin/commission/settings` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/commission/method-rates` | transactions.ts | requireSuperAdmin |  |
| PUT | `/api/admin/commission/method-rates` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/commission/summary` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/exchange-rate` | transactions.ts | requireAdmin |  |
| PUT | `/api/admin/exchange-rate` | transactions.ts | requireAdmin |  |
| GET | `/api/admin/exchange-rate` | transactions.ts | requireAdmin |  |
| GET | `/api/admin/commission/buyer-fee` | transactions.ts | requireSuperAdmin |  |
| PUT | `/api/admin/commission/buyer-fee` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/platform-revenue` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/platform-revenue/monthly` | transactions.ts | requireSuperAdmin |  |
| GET | `/api/admin/transactions` | transactions.ts | requireFinanceAdmin |  |
| POST | `/api/transactions/:id/cancel` | transactions.ts | requireAuth |  |
| POST | `/api/orders/:id/seller-reject` | transactions.ts | requireAuth |  |
| POST | `/api/cart/checkout` | transactions.ts | requireAuth, requireCardNotBlocked |  |

### transfers.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/wallet/p2p/search` | transfers.ts | requireAuth |  |
| POST | `/api/wallet/p2p/preview` | transfers.ts | requireAuth |  |
| POST | `/api/wallet/p2p` | transfers.ts | requireAuth, requireCardNotBlocked |  |
| POST | `/api/wallet/cross-app/search` | transfers.ts | requireAuth |  |
| POST | `/api/wallet/cross-app/preview` | transfers.ts | requireAuth |  |
| POST | `/api/wallet/cross-app` | transfers.ts | requireAuth, requireCardNotBlocked |  |
| POST | `/api/admin/cross-app/reconcile` | transfers.ts | requireAdmin |  |
| GET | `/api/wallet/p2p/history` | transfers.ts | requireAuth |  |
| GET | `/api/admin/transfers` | transfers.ts | requireAdmin |  |
| POST | `/api/friend-pay-request` | transfers.ts | requireAuth |  |

### translation.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/messages/:id/translate` | translation.ts | requireAuth |  |
| PATCH | `/api/auth/translate-preference` | translation.ts | requireAuth |  |
| GET | `/api/admin/translation-settings` | translation.ts | requireAuth |  |
| PATCH | `/api/admin/translation-settings` | translation.ts | requireAuth |  |

### tv.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/tv/broadcast` | tv.ts | none |  |
| POST | `/api/tv/broadcast/heartbeat` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/broadcast/play` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/broadcast/pause` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/broadcast/stop` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/broadcast/viewers` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/upload-video` | tv.ts | requireAdmin |  |
| GET | `/api/tv/now-playing` | tv.ts | none |  |
| GET | `/api/tv/schedule` | tv.ts | none |  |
| GET | `/api/tv/programs` | tv.ts | none |  |
| GET | `/api/tv/series` | tv.ts | none |  |
| POST | `/api/tv/programs/:id/view` | tv.ts | none |  |
| GET | `/api/admin/tv/programs` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/series` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/programs` | tv.ts | requireAdmin |  |
| PUT | `/api/admin/tv/programs/:id` | tv.ts | requireAdmin |  |
| DELETE | `/api/admin/tv/programs/:id` | tv.ts | requireAdmin |  |
| POST | `/api/admin/tv/series` | tv.ts | requireAdmin |  |
| PUT | `/api/admin/tv/series/:id` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/archive` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/tvmaze` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/dailymotion` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/seriesepisodes` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/cinemafr` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/archivefr` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/seriesfr` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/anime` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/seriesen` | tv.ts | requireAdmin |  |
| GET | `/api/admin/tv/import/tvarchi` | tv.ts | requireAdmin |  |
| GET | `/api/tv/movies` | tv.ts | none |  |
| GET | `/api/admin/tv/import/yts` | tv.ts | requireAdmin |  |
| DELETE | `/api/admin/tv/series/:id` | tv.ts | requireAdmin |  |

### userAddresses.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/me/addresses` | userAddresses.ts | requireAuth |  |
| POST | `/api/me/addresses` | userAddresses.ts | requireAuth |  |
| PATCH | `/api/me/addresses/:id` | userAddresses.ts | requireAuth |  |
| POST | `/api/me/addresses/:id/default` | userAddresses.ts | requireAuth |  |
| DELETE | `/api/me/addresses/:id` | userAddresses.ts | requireAuth |  |

### users.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/users/:id` | users.ts | optionalAuth |  |
| GET | `/api/users/me/preferences` | users.ts | requireAuth |  |
| PUT | `/api/users/me/preferences` | users.ts | requireAuth |  |
| DELETE | `/api/users/me` | users.ts | requireAuth |  |
| PATCH | `/api/users/me/pickup-schedule` | users.ts | requireAuth |  |
| PATCH | `/api/me/country` | users.ts | requireAuth |  |
| PATCH | `/api/me/location` | users.ts | requireAuth |  |
| POST | `/api/me/phone-change-request` | users.ts | requireAuth |  |
| POST | `/api/me/phone-change-confirm` | users.ts | requireAuth |  |
| PUT | `/api/users/:id` | users.ts | requireAuth |  |
| GET | `/api/users/:id/listings` | users.ts | optionalAuth |  |
| GET | `/api/users/:id/reviews` | users.ts | none |  |
| POST | `/api/users/:id/follow` | users.ts | requireAuth |  |
| DELETE | `/api/users/:id/follow` | users.ts | requireAuth |  |

### vehicle-images.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/vehicle-images` | vehicle-images.ts | none |  |
| GET | `/api/admin/vehicle-images` | vehicle-images.ts | requireAdmin |  |
| POST | `/api/admin/vehicle-images` | vehicle-images.ts | requireAdmin |  |
| PUT | `/api/admin/vehicle-images/:id` | vehicle-images.ts | requireAdmin |  |
| DELETE | `/api/admin/vehicle-images/:id` | vehicle-images.ts | requireAdmin |  |

### vehicle-verify.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/driver/verify-vehicle-photo` | vehicle-verify.ts | requireAuth |  |

### videoProfile.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/videos/profile/:userId` | videoProfile.ts | optionalAuth |  |
| PUT | `/api/videos/profile/me` | videoProfile.ts | requireAuth |  |
| GET | `/api/videos/profile/:userId/videos` | videoProfile.ts | optionalAuth |  |
| GET | `/api/videos/profile/:userId/liked` | videoProfile.ts | optionalAuth |  |
| GET | `/api/videos/profile/:userId/saved` | videoProfile.ts | requireAuth |  |

### videos.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/videos/feed` | videos.ts | optionalAuth |  |
| POST | `/api/videos/:id/impression` | videos.ts | optionalAuth |  |
| POST | `/api/videos/:id/buy-click` | videos.ts | optionalAuth |  |

### videoSaves.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/video-saves` | videoSaves.ts | requireAuth |  |
| GET | `/api/video-saves/ids` | videoSaves.ts | requireAuth |  |
| POST | `/api/video-saves/:listingId` | videoSaves.ts | requireAuth |  |
| DELETE | `/api/video-saves/:listingId` | videoSaves.ts | requireAuth |  |

### visual-search.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/listings/visual-search` | visual-search.ts | optionalAuth |  |

### wallet.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/wallet/balance` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/promo/status` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/promo/unlock` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/promo/convert` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/transfer` | wallet.ts | requireAuth, requireCardNotBlocked |  |
| GET | `/api/wallet/history` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/settings` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/topup/initiate` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/topup/confirm` | wallet.ts | requireFinanceAdmin |  |
| POST | `/api/wallet/topup/submit-proof` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/admin/all` | wallet.ts | requireFinanceAdmin |  |
| GET | `/api/wallet/admin/transactions` | wallet.ts | requireFinanceAdmin |  |
| GET | `/api/wallet/lookup/:accountNumber` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/topup/card/session` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/stripe/auto-retry` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/admin/settings` | wallet.ts | requireSuperAdmin |  |
| POST | `/api/wallet/admin/settings` | wallet.ts | requireSuperAdmin |  |
| GET | `/api/wallet/referral` | wallet.ts | requireAuth |  |
| POST | `/api/wallet/admin/credit` | wallet.ts | requireFinanceAdmin |  |
| POST | `/api/wallet/admin/stripe-retry` | wallet.ts | requireFinanceAdmin |  |
| POST | `/api/admin/recharge-cards/generate` | wallet.ts | requireAdmin |  |
| GET | `/api/admin/recharge-cards` | wallet.ts | requireAdmin |  |
| POST | `/api/wallet/redeem-card` | wallet.ts | requireAuth |  |
| GET | `/api/wallet/admin/user/:id` | wallet.ts | requireFinanceAdmin |  |

### walletMonitor.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/admin/wallet-monitor` | walletMonitor.ts | requireAdmin |  |
| GET | `/api/admin/wallet-monitor/:userId/transactions` | walletMonitor.ts | requireAdmin |  |
| POST | `/api/admin/wallet-monitor/:userId/analyze` | walletMonitor.ts | requireSuperAdmin |  |

### wholesale.ts

| Method | Full Path | File | Auth | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/wholesale/seller/settings` | wholesale.ts | requireWholesaleAuthAccess |  |
| PUT | `/api/wholesale/seller/settings` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/launch` | wholesale.ts | none |  |
| GET | `/api/wholesale/warehouses` | wholesale.ts | requireWholesaleAccess |  |
| POST | `/api/wholesale/warehouses` | wholesale.ts | requireWholesaleAuthAccess |  |
| PATCH | `/api/wholesale/warehouses/:id` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/products` | wholesale.ts | requireWholesaleAccess |  |
| GET | `/api/wholesale/products/:id` | wholesale.ts | requireWholesaleAccess |  |
| POST | `/api/wholesale/products` | wholesale.ts | requireWholesaleAuthAccess |  |
| PATCH | `/api/wholesale/products/:id` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/inventory` | wholesale.ts | requireWholesaleAuthAccess |  |
| PATCH | `/api/wholesale/inventory/:id` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/favorites` | wholesale.ts | requireWholesaleAuthAccess |  |
| POST | `/api/wholesale/favorites` | wholesale.ts | requireWholesaleAuthAccess |  |
| DELETE | `/api/wholesale/favorites/:productId` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/inquiries` | wholesale.ts | requireWholesaleAuthAccess |  |
| POST | `/api/wholesale/inquiries` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/seller/stats` | wholesale.ts | requireWholesaleAuthAccess |  |
| POST | `/api/wholesale/conversations` | wholesale.ts | requireWholesaleAuthAccess |  |
| GET | `/api/wholesale/admin/overview` | wholesale.ts | requireWholesaleAuthAccess |  |

