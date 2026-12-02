# Flexa Global — API Endpoint Inventory

Static code review of `artifacts/api-server` (auth + country isolation). **Not runtime-tested.**

**BASE assumptions (preserved):** DigitalOcean Postgres · Wasabi · Stripe (Checkout/Connect/webhooks) · Gemini (visual search / Smart Scan photo).

**Mount:** `app.use("/api", androidDigitalPurchaseGuard, router)` — paths under `/api`.  
**Global gates:** `profileCompletionGuard` (403 `PROFILE_INCOMPLETE`); auth/OTP rate limits; Android digital-purchase guard on money paths.

| Status | Meaning |
| --- | --- |
| **PASS** | Auth present; country isolation fail-closed / profile-wins where required |
| **FAIL** | Clear auth or country-isolation gap in source |
| **BLOCKED** | Intentionally rejected / disabled by design |
| **UNVERIFIED** | Auth OK but country rules weak or inconsistent with marketplace fail-closed |

---

## Auth (`auth.ts` + `phone-otp.ts`)

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | Public + limiter | PASS | |
| POST | `/auth/login` · `/login-phone` · `/login-temp` | Public | PASS | |
| POST | `/auth/logout` | Public | PASS | Client token drop |
| GET | `/auth/me` | `requireAuth` | PASS | |
| POST | `/auth/refresh` · `/setup` · `/change-country` · password/email | Mix | PASS | Country change: phone token + 30-day lock |
| PATCH | `/auth/theme` · `/language` | Auth | PASS | |
| GET | `/auth/detect-country` | Public | PASS | Hint only |
| POST | `/otp/send` · `/otp/verify` | `optionalAuth` | PASS | |

---

## Listings

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/listings` (+ trending/foryou/featured/boosted-feed/personalized) | optional/auth | PASS | Profile country wins; guests need `?country=`; fail-closed |
| GET | `/listings/:id` | optionalAuth | PASS | Blocks cross-country |
| POST/PUT/DELETE | `/listings` · `/:id` · boost · purchase · sold · restock · appeal | Auth (+ publication) | PASS | Country from seller profile |
| POST | `/:id/view|share|impression` | optionalAuth | PASS | Analytics |

---

## Smart Scan / Visual / Global search

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| POST | `/smart-scan/barcode|qr|manual` | optional + access | PASS | `resolveBuyerCountry`; no Haiti default |
| POST | `/smart-scan/photo` | Auth + upload | PASS | Gemini; matches `ai_unverified` |
| GET/POST | `/smart-scan/history` · `/qr/generate` | Auth | PASS | |
| POST | `/listings/visual-search` | optional + AI quota | PASS | Country fail-closed; 503 if AI off |
| GET/POST | `/search/global` | optional + limiter | PASS | Profile wins; SA all-countries |

---

## Wallet / Flex Card / Stripe

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/wallet/balance|history|referral|lookup` | Auth | PASS | Self-scoped |
| POST | `/wallet/transfer` | Auth + card gate | PASS | |
| POST | `/wallet/topup/initiate` | Auth | PASS | Haiti/MonCash only |
| POST | `/wallet/topup/card/session` · redeem · promo | Auth | PASS | Stripe for non-HT |
| GET | `/wallet/settings` | Public | UNVERIFIED | Public fee/config |
| Admin wallet credit/settings/txs | Finance/SA | PASS | |
| GET/POST | `/flex-card/me` · `/repay` | Auth | PASS | Repay allowed while blocked |
| Admin flex-card block/adjust/unblock | Finance | PASS | |
| GET/POST | `/stripe/config|checkout|payment-methods` | optional/auth | PASS | |
| GET | `/stripe/checkout/activate` · `complete-redirect` | Public | PASS | Unguessable `cs_*`; idempotent |
| POST | `/api/stripe/webhook` | Stripe sig (app) | PASS | Before JSON parser |
| Connect onboard/status/dashboard | Auth | PASS | |
| Admin stripe txs/commission/vendors | Finance/SA | PASS | |

---

## Autoparts / Wholesale

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/autoparts/launch|stores|products/search|listings/:id` | Module access | PASS | Buyer country locked |
| Stores/listings/garage/part-requests | Auth | PASS | |
| POST | `/autoparts/conversations` | Auth | PASS | Blocks cross-country chat |
| Admin autoparts metrics/stores/catalog | Admin/mod | PASS | |
| GET | `/wholesale/warehouses|products` | Module access | PASS | Verified warehouse + account country |
| Seller CRUD / inventory / favorites / inquiries / chat | Auth | PASS | Country gate on inquire/chat |
| GET | `/wholesale/admin/overview` | SuperAdmin | PASS | |

---

## Restaurants / Beauty / Services (representative)

| Module | Public browse | Owner/order flows | Admin | Status |
| --- | --- | --- | --- | --- |
| Restaurants (~59) | Country + US/CA hard-block | Auth; orders need public country | SA countries/identity | PASS |
| Beauty (~52) | Country availability table | Auth appointments/pay/center | SA decide/countries | PASS |
| Services (~71) | Same pattern as beauty | Auth bookings/quotes/licenses | SA + identity decide | PASS |

Notes: guests without country get empty success (UI prompt). `GET /restaurants/:id/dish-comments` has **no** module-access middleware → **UNVERIFIED**.

---

## Music / Videos / Boost

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| GET | `/music` · playlists · stream · `/:id` | Public | **FAIL** | **No country filter** on catalog |
| GET | `/music/diagnose` | Public | **FAIL** | Wasabi/env preflight leak |
| Buy / subscribe / upload / library | Auth (+ card) | PASS | Money gated |
| Admin music/playlists/artists/providers | Admin | PASS | |
| GET | `/videos/feed` | optionalAuth | UNVERIFIED | Profile → CF-IP → lang → **default Haiti** |
| POST | `/videos/:id/impression|buy-click` | optional | PASS | |
| Boost initiate/confirm/stripe/video-only | Auth + card | PASS | Audience = account country (SA: ALL) |

---

## Delivery / Messages / Notifications / Users

| Method | Path | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| Apply / browse / accept / status / verify | Auth | PASS | Non-admin country-locked |
| GET | `/track/:trackingNumber` | Public | PASS | Safe fields only |
| Admin applications/deliveries/drivers | Admin | PASS | |
| GET | `/conversations` · messages | Auth | PASS | Participant-scoped |
| POST | `/conversations` | Auth | **FAIL** | Seller owns listing OK, **no buyer↔listing country check** |
| Notifications CRUD · `video-ready` | Auth | PASS | Self-scoped |
| DELETE | `/users/me` | Auth + password | PASS | Anonymize + ban + invalidate |
| PATCH | `/me/country|location` · preferences | Auth | PASS | |

---

## Admin (`admin.ts` summary)

| Area | Auth | Status | Notes |
| --- | --- | --- | --- | --- |
| Users/listings/moderation/boosts/logs | Admin/mod ladder | PASS | `assertUserInScope` |
| `POST .../set-country` · `reset-country-lock` | Admin/SA | **BLOCKED** | `rejectAdminCountryMutation` |
| Payments/refunds/chargebacks/fees | Finance/SA | PASS | MFA when enrolled |
| Broadcast / MFA / product-verification-policy | SA/mod | PASS | |
| DELETE `/admin/users/:id` | SA + confirm + MFA | PASS | |

---

## Known remaining blockers / gaps

1. **Marketplace chat:** `POST /conversations` lacks buyer/listing country match (wholesale/autoparts already enforce).
2. **Music global catalog** + public `/music/diagnose` ops telemetry.
3. **Videos feed** soft-defaults country (CF/lang/Haiti) vs listings fail-closed.
4. **Admin country mutation** permanently rejected — users use `/auth/change-country` only.
5. **Restaurant US/CA** hard-blocked until SA flips country availability; HT is launch market.
6. **AI:** visual search / Smart Scan photo 503 if Gemini/capability off; photo matches always unverified.
7. **Android digital-purchase guard** blocks native UA digital charges; web/Stripe remain.
8. **Runtime env not verified here** (DO Postgres, Wasabi, Stripe signing, Gemini keys) — BASE assumed.
9. **Public launch flags** (`AUTOPARTS|RESTAURANT|BEAUTY|SERVICES|WHOLESALE_PUBLIC_LAUNCH`) are `true` in source — confirm for prod.
10. **Delivery draft** falls back to `"Haiti"` when profile country missing.

*Companion exhaustive count: `docs/API_ENDPOINT_INVENTORY.md` (~1059 endpoints).*
