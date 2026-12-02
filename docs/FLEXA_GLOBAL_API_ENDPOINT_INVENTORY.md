# Flexa Global — API Endpoint Inventory

Static code review of `artifacts/api-server` (auth + country isolation). **Not runtime-tested.**

**BASE assumptions (preserved):** DigitalOcean Postgres · Wasabi object storage · Stripe (Checkout/Connect/webhooks) · Gemini (visual search / Smart Scan photo).

**Mount:** `app.use("/api", androidDigitalPurchaseGuard, router)` — paths below are under `/api`.  
**Global gates:** `profileCompletionGuard` (403 `PROFILE_INCOMPLETE`); rate limits on auth/OTP/recovery; Android digital-purchase guard on money paths.

**Status legend (code review only)**

| Status | Meaning |
| --- | --- |
| **PASS** | Auth middleware present; country isolation fail-closed / profile-wins where required |
| **FAIL** | Clear auth or country-isolation gap in source |
| **BLOCKED** | Intentionally rejected / disabled by design |
| **UNVERIFIED** | Auth OK but country rules weak, optional, or inconsistent with marketplace fail-closed pattern |

---

## Auth (`src/routes/auth.ts` + `phone-otp.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | Public + register limiter | PASS | Creates account; country via registration flow |
| POST | `/auth/login` | Public + auth limiter | PASS | Email/password |
| POST | `/auth/login-phone` | Public | PASS | Phone login |
| POST | `/auth/login-temp` | Public | PASS | Admin temp-password login |
| POST | `/auth/logout` | Public | PASS | Client-side token drop |
| GET | `/auth/me` | `requireAuth` | PASS | |
| POST | `/auth/refresh` | `requireAuth` | PASS | |
| POST | `/auth/setup` | Public (setup token) | PASS | Post-register setup |
| POST | `/auth/change-country` | `requireAuth` + phone token | PASS | 30-day lock for non-admins |
| POST | `/auth/change-password` · `/auth/forgot-password` · `/auth/set-new-password` · `/auth/change-email` | Mix public/auth + password limiter | PASS | |
| PATCH | `/auth/theme` · `/auth/language` | `requireAuth` | PASS | |
| GET | `/auth/detect-country` | Public | PASS | Hint only; not marketplace gate |
| POST | `/otp/send` · `/otp/verify` | `optionalAuth` | PASS | Phone OTP (separate router) |

---

## Listings (`listings.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/listings` · `/listings/trending` · `/listings/foryou` · `/listings/featured` · `/listings/boosted-feed` · `/listings/personalized` | `optionalAuth` / `requireAuth` | PASS | Profile country wins; guests need `?country=`; fail-closed empty |
| GET | `/listings/:id` | `optionalAuth` | PASS | Country required for view; blocks cross-country |
| POST | `/listings` | `requireAuth` + publication access | PASS | Country from seller profile |
| PUT/DELETE | `/listings/:id` · video · boost · purchase · mark-sold · restock · appeal · resubmit | `requireAuth` (+ gates) | PASS | Owner/auth checked |
| POST | `/listings/:id/view|share|impression` | `optionalAuth` | PASS | Analytics |
| GET/POST | `/listings/search-history` · `/listings/my-count` | `requireAuth` | PASS | |

---

## Smart Scan (`smartScan.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | `/smart-scan/barcode` · `/smart-scan/qr` · `/smart-scan/manual` | `optionalAuth` + module access | PASS | `resolveBuyerCountry`; no Haiti default |
| POST | `/smart-scan/photo` | Auth + upload | PASS | Gemini preferred; matches marked `ai_unverified` |
| GET | `/smart-scan/history` | Auth | PASS | |
| POST | `/smart-scan/qr/generate` | Auth | PASS | Flexa QR only |

`AUTOPARTS_PUBLIC_LAUNCH=true` → public scan access open.

---

## Visual search (`visual-search.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | `/listings/visual-search` | `optionalAuth` + rate limit + multipart | PASS | Country fail-closed; Gemini keywords → DB text match (not embeddings) |

Requires Flexa AI master + `visual_search` capability; 503 if disabled.

---

## Global search (`global-search.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET/POST | `/search/global` | `optionalAuth` + search limiter | PASS | Profile country wins; guests must select; SA can all-countries |

Modules: market, wholesale, auto-parts, restaurants, beauty, services (as enabled).

---

## Wallet (`wallet.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/wallet/balance` · `/wallet/history` · `/wallet/referral` · `/wallet/lookup/:accountNumber` | `requireAuth` | PASS | Self-scoped |
| POST | `/wallet/transfer` | Auth + `requireCardNotBlocked` | PASS | FM-XXXXXX |
| POST | `/wallet/topup/initiate` | Auth | PASS | **Haiti/MonCash only** |
| POST | `/wallet/topup/card/session` · redeem · promo · proof | Auth | PASS | Stripe topup for non-HT |
| GET | `/wallet/settings` | Public | UNVERIFIED | Public fee/config dump — intentional but unauthenticated |
| Admin credit/settings/transactions/stripe-retry | Finance/SuperAdmin | PASS | |

---

## Flex Card (`flex-card.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/flex-card/me` | Auth | PASS | Debt/block status |
| POST | `/flex-card/repay` | Auth | PASS | Only money-out while blocked |
| Admin block/adjust/unblock/list/record-repayment | `requireFinanceAdmin` | PASS | |

Country N/A (per-user debt). Card gate (`requireCardNotBlocked`) applied on money-out elsewhere.

---

## Stripe (`stripeCheckout.ts` · `stripeConnect.ts` + app webhooks)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/stripe/config` | `optionalAuth` | PASS | Publishable config |
| GET/DELETE | `/stripe/payment-methods` | Auth | PASS | |
| POST | `/stripe/checkout` | Auth | PASS | |
| GET | `/stripe/checkout/session` | Auth | PASS | |
| GET | `/stripe/checkout/activate` · `/complete-redirect` | Public | PASS | Unguessable `cs_*`; idempotent Stripe verify |
| POST | `/api/stripe/webhook` | Stripe signature (app-level) | PASS | Before JSON parser |
| Connect status/onboard/refresh/dashboard | Auth | PASS | Seller Connect |
| Admin stripe txs/commission/vendors | Finance/SA | PASS | |

---

## Autoparts (`autoparts.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/autoparts/launch` · categories · stores · products/search · listings/:id | Module access | PASS | Buyer country via `resolveBuyerCountry` |
| Stores/listings/garage/part-requests CRUD | Auth + not-restricted | PASS | Store country from profile |
| POST | `/autoparts/conversations` | Auth | PASS | Blocks cross-country chat |
| Admin metrics/stores/catalog/moderate | Admin/moderator | PASS | |
| POST | `/autoparts/admin/seed-categories` | SuperAdmin | PASS | |

---

## Wholesale (`wholesale.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/wholesale/launch` | Public | PASS | Feature flag |
| GET | `/wholesale/warehouses` · `/wholesale/products` | Module access | PASS | Active verified warehouse + account country |
| GET | `/wholesale/products/:id` | Module access | PASS | Visibility gate |
| Seller warehouses/products/inventory/settings/stats | Auth | PASS | Owner-scoped |
| Favorites / inquiries / conversations | Auth | PASS | Country + verified warehouse required |
| GET | `/wholesale/admin/overview` | Auth + SuperAdmin check | PASS | |

---

## Restaurants (`restaurants.ts`) — representative

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/restaurants` · `/:id` · daily-menu · launch | Module access | PASS | Profile country wins; guests need country; US/CA hard-blocked for public ops |
| Owner CRUD · hours · delivery · dish-models · orders · reservations | Auth | PASS | Country policy on publish/orders |
| POST | `/restaurants/:id/orders` | Auth | PASS | Orders blocked if country not publicly active (HT pending exception for SA testing) |
| GET | `/restaurants/:id/dish-comments` | **None** | UNVERIFIED | Public comments list without module access middleware |
| Admin countries/jurisdictions/requirements/identity/application | SuperAdmin | PASS | Regulatory control plane |

~59 handlers; table lists capability groups only.

---

## Beauty (`beauty.ts`) — representative

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/beauty/businesses` · detail · portfolio · reviews · availability · launch | Module access | PASS | Country availability table + profile lock |
| Business/services/pros/portfolio CRUD · appointments · pay · center | Auth | PASS | Owner/customer scoped |
| Favorites · reviews · conversations · reports | Auth | PASS | |
| Admin overview/businesses/categories/countries/reports/audit | SuperAdmin | PASS | |

---

## Services (`services.ts`) — representative

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/services/businesses` · detail · offerings · availability · launch | Module access | PASS | Same country pattern as beauty |
| Bookings/quotes/licenses/identity · center · favorites | Auth | PASS | |
| Admin overview/businesses/categories/countries/identity decide | SuperAdmin | PASS | |

---

## Music (`music.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/music` · `/music/:id` · playlists · stream | Public | **FAIL** | **No country filter** on catalog (global tracks) |
| GET | `/music/diagnose` | Public | **FAIL** | Exposes Wasabi env presence / preflight (redacts secrets but ops leak) |
| Buy / wallet-buy / artist subscribe | Auth (+ card gate) | PASS | Money paths gated |
| Upload / register / library / likes / comments | Auth | PASS | |
| Admin music/playlists/artists/providers/import | `requireAdmin` | PASS | |

---

## Videos / Boost (`videos.ts` · `boost.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/videos/feed` | `optionalAuth` | UNVERIFIED | Country via profile → CF-IPCountry → Accept-Language → **default Haiti** (not fail-closed) |
| POST | `/videos/:id/impression` · `/buy-click` | `optionalAuth` | PASS | Boost analytics |
| POST | `/listings/:id/boost/initiate|confirm|stripe-checkout` | Auth + gates | PASS | Audience locked to account country (admin override) |
| POST | `/boost/video-only` | Auth + card | PASS | SA may target ALL; ghost listing country fallback Haiti for SA |
| GET | `/boost/methods` · estimate · my-active · listing boosts | Auth | PASS | Methods by country |
| PATCH/POST | `/boost/:id/video` · cancel · verify-stripe | Auth | PASS | |

---

## Delivery / Driver (`delivery.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| Application apply/draft/document · driver my-application | Auth | PASS | Country from profile (draft falls back Haiti) |
| GET | `/delivery/browse` · available · my · driver-view | Auth | PASS | Non-admin locked to account country; admin scope respected |
| Accept / status / verify-code / failed / return / tip | Auth | PASS | Role checks in handlers |
| POST | `/delivery` · calculate-price · cities · zones · location · stats | Auth | PASS | |
| GET | `/track/:trackingNumber` | Public | PASS | Safe public fields only |
| Admin applications/deliveries/drivers live | `requireAdmin` | PASS | |

---

## Messages (`messages.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/conversations` · unread-count · `/:id/messages` | Auth | PASS | Participant-scoped |
| POST | `/conversations` | Auth + not-restricted | **FAIL** | Validates seller owns listing but **no listing-country vs buyer-country check** (unlike wholesale/autoparts chat) |
| POST | `/conversations/:id/messages` | Auth + not-restricted | PASS | Participant check |
| PATCH/DELETE | message listened / delete | Auth | PASS | |

---

## Notifications (`notifications.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/notifications` · unread-count · `/:id` | Auth | PASS | Self-scoped |
| POST | `/notifications/read-all` · `/:id/read` · `video-ready` | Auth | PASS | `video-ready` = in-app bell only |

Country N/A.

---

## Users / account deletion (`users.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| DELETE | `/users/me` | Auth + password confirm | PASS | Anonymize + ban + invalidate tokens (FK-safe) |
| GET | `/users/:id` | `optionalAuth` | PASS | Public profile subset |
| PATCH | `/me/country` · `/me/location` · preferences · pickup · phone-change | Auth | PASS | |
| PUT | `/users/:id` | Auth (self) | PASS | |
| Follow / listings / reviews | Mix | PASS | User listings filtered by viewer country when authed |

---

## Admin (`admin.ts`) — summary (not every subroute)

| Area | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| Stats / users / devices / ban / restrict / verify | Admin / moderator ladder | PASS | `assertUserInScope` on mutations |
| POST `/admin/users/:id/set-country` · `reset-country-lock` | Admin/SA | **BLOCKED** | Intentionally `rejectAdminCountryMutation` |
| Listings moderation / feature / boost approve | Moderator/Admin | PASS | Admin country scope |
| Payments / refunds / chargebacks / platform-fees | Finance / SA | PASS | MFA on sensitive paths where enrolled |
| Broadcast SMS/email · MFA enroll · product-verification-policy | SA / moderator | PASS | |
| DELETE `/admin/users/:id` | SuperAdmin + confirm + MFA | PASS | Hard admin delete |

Full surface ~78 handlers in `admin.ts` plus `adminOperations`, `adminVideos`, `adminStripeTransactions`, `adminAiControl`.

---

## Known remaining blockers / gaps (from code comments & review)

1. **Marketplace chat country gap:** `POST /conversations` does not enforce buyer/listing country match (wholesale & autoparts already do).
2. **Music catalog is global:** `GET /music` (and stream/playlist browse) has no marketplace country isolation; `/music/diagnose` is unauthenticated ops telemetry.
3. **Videos feed soft country:** defaults via CF / Accept-Language / Haiti instead of fail-closed empty like listings/search.
4. **Admin country mutation:** set-country / reset-country-lock permanently rejected — support must use user self-service `/auth/change-country` (phone-verified, 30-day lock).
5. **Restaurant US/CA:** hard-blocked for public ops until Super Admin country availability flips; HT is authorized launch market.
6. **AI dependency:** visual search & Smart Scan photo return 503 if Flexa AI / Gemini capability disabled or quota exceeded; photo matches always `ai_unverified`.
7. **Android/iOS digital purchases:** global `androidDigitalPurchaseGuard` blocks native UA from initiating digital-goods charges (`ANDROID_DIGITAL_PURCHASE_UNAVAILABLE`) — web/Stripe paths remain.
8. **Runtime / env not verified here:** DigitalOcean Postgres connectivity, Wasabi credentials, live Stripe webhook signing, Gemini keys — assumed present per BASE; this inventory is static only.
9. **Public launch flags:** `AUTOPARTS_PUBLIC_LAUNCH`, `RESTAURANT_PUBLIC_LAUNCH`, `BEAUTY_PUBLIC_LAUNCH`, `SERVICES_PUBLIC_LAUNCH` (and wholesale equivalent) currently `true` in source — confirm intentional for production.
10. **Delivery draft country** falls back to `"Haiti"` when profile country missing — inconsistent with “never default Haiti” Smart Scan rule.

---

*Source: `artifacts/api-server/src/routes/index.ts` + focus modules listed above. Companion exhaustive count: `docs/API_ENDPOINT_INVENTORY.md` (~1059 endpoints).*
