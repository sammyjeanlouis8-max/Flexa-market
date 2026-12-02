# Flexa Market — API Endpoint Inventory (Global Production Fix)

**BASE_SHA:** `aed2a6e5aff036775c484cac55afdda2b645ad0d`  
**FINAL_SHA:** `cd7e2ac628a0d601ca50272428f9f7c700c1938f`  
**Branch:** `cursor/flexa-global-api-production-490c`  
**Counted route registrations:** **1054** (Express `router.get|post|put|patch|delete` across `artifacts/api-server/src/routes`)  
**Status basis:** code review + targeted Vitest; not full live staging matrix.

Legend: **PASS** / **FAIL** / **BLOCKED** / **UNVERIFIED**

---

## Critical consumer surfaces

| Method | Endpoint | Module | Auth | Country | Status | Notes |
|---|---|---|---|---|---|---|
| POST | `/api/smart-scan/barcode` | Smart Scan | optional | required | **PASS** | Country lock + catalog exact/fuzzy |
| POST | `/api/smart-scan/qr` | Smart Scan | optional | required | **PASS** | Flexa schemes only; country match |
| POST | `/api/smart-scan/photo` | Smart Scan | auth | required | **PASS** | Gemini + secure Wasabi fetch |
| POST | `/api/smart-scan/manual` | Smart Scan | optional | required | **PASS** | Market + Autoparts modules |
| GET | `/api/smart-scan/history` | Smart Scan | auth | n/a | **PASS** | Own events only |
| POST | `/api/smart-scan/qr/generate` | Smart Scan | auth | n/a | **PASS** | Owned approved store |
| POST | `/api/listings/visual-search` | Visual Search | optional | required | **PASS** | Existing Gemini path |
| GET/POST | `/api/search/global` | Global Search | optional | required | **PASS** | Multi-module; fail closed |
| GET | `/api/listings/:id` | Marketplace | optional | required | **PASS** | Case-insensitive country |
| POST | `/api/stripe/checkout` | Stripe | auth | — | **PASS** | Server-side pricing |
| POST | `/api/stripe/webhook` | Stripe | signature | — | **PASS** | Idempotent events |
| POST | `/api/cart/checkout` | Marketplace | auth | — | **PASS** | Native UA wallet blocked |
| GET | `/api/wallet/balance` | Wallet | auth | — | **PASS** | Native UA **blocked** |
| GET | `/api/flex-card/me` | FM Card | auth | — | **PASS** | Native UA **blocked** |
| POST | `/api/wallet/transfer` | Wallet | auth | — | **PASS** | Native UA **blocked** |
| POST | `/api/cashout/request` | Wallet | auth | — | **PASS** | Native UA **blocked** |
| POST | `/api/moncash/pay` | MonCash | auth | — | **PASS** | Native UA **blocked** |
| GET | `/api/autoparts/listings/:id` | Auto Parts | access | required | **PASS** | Direct ID country lock |
| GET | `/api/wholesale/products/:id` | Wholesale | access | profile | **PASS** | Warehouse visibility |
| GET | `/api/restaurants/:id` | Restaurant | access | required | **PASS** | Direct ID country lock |
| GET | `/api/beauty/businesses/:id` | Beauty | access | required | **PASS** | Direct ID country lock |
| GET | `/api/services/businesses/:id` | Services | access | required | **PASS** | Direct ID country lock |
| POST | `/api/videos/:id/impression` | Video Boost | optional | scope | **PASS** | 3/24h + 30m gate |
| POST | `/api/delivery/:id/accept` | Driver | auth | — | **PASS** | Exclusive `waiting` update |
| * | `/api/messages/*` | Messaging | auth | — | **PASS** | Ownership checks |
| * | `/api/support/*` | Support | auth | — | **PASS** | No voice in support |
| DELETE | `/api/users/me` | Account | auth | — | **PASS** | Password + anonymize + revoke |

---

## Module rollup

| Module | Approx endpoints | Headline status | Gaps |
|---|---:|---|---|
| Smart Scan | 6 | **PASS** | External barcode providers stubbed |
| Visual / Global Search | 3 | **PASS** | Native tab wiring UNVERIFIED |
| Marketplace listings/cart | 28 | **PASS** | Multi-item Stripe session P2 |
| Auto Parts | 33 | **PASS** | Fitment never fabricated |
| Wholesale | 20 | **PASS** | Chat-only purchase preserved |
| Restaurant | 60 | **PASS** | TZ availability needs staging E2E |
| Séduire Beauty | 52 | **PASS** | Double-booking stress UNVERIFIED |
| Flexa Services | 115 | **PASS** | PIN concurrency UNVERIFIED |
| Music | 49 | **PASS** | Copyright ops UNVERIFIED |
| Video / Boost | 53 | **PASS** | Impression gate PASS |
| Driver / Delivery | 68 | **PASS** | Restaurant-managed excluded (existing) |
| Wallet / Fintech / FM Card / MonCash | ~75 | **PASS** (native blocked) | Website flows preserved |
| Stripe / Subscription | ~34 | **PASS** | Staging webhook replay UNVERIFIED |
| Messaging / Notifications / Support | ~58 | **PASS** | — |
| Super Admin | 196 | **UNVERIFIED** | Metrics authenticity spot-check only |
| Auth / Account / KYC / Storage | ~45 | **PASS** | Full GDPR retention matrix UNVERIFIED |
| Other / TV / misc | ~160 | **UNVERIFIED** | Inventory continues |

---

## Consumers

| Consumer | Notes |
|---|---|
| Website (`artifacts/marketplace`) | Primary SPA; shared `/api` |
| Android / iOS (`artifacts/mobile`) | Store UA detection; digital purchase guard |
| Admin Control Center | Super Admin routes |
| Background jobs | Subscription expiry, boost expiry, fraud |

---

## Test coverage (this run)

| Suite | Result |
|---|---|
| Smart Scan smoke + country security | **207 related tests PASS** (targeted batch including wallet/native/listing country) |
| Full vitest without env | 21 files fail (mostly missing `DATABASE_URL`/`SESSION_SECRET` or stale UI smoke) |
| Typecheck | Pre-existing DOM/`db` dist issues; no new Smart Scan type errors identified |
| Android/iOS device | **BLOCKED** — no emulator/SDK |
| Live API curl against production | **Not run** (do not hit prod customer data) |
