# Flexa Market — Ultra Pro Max Global Audit
## Restaurant · Séduire Beauty · Services · Auto Parts

**Branch:** `cursor/ultra-pro-max-modules-audit-9bb2`  
**Base commit:** `4a7e8b336f2c4d525c9282b3c5aa51bb12790479` (`origin/main` incl. merged #443)  
**Report time:** 2026-12-05 18:28 EST (America/New_York)  
**Mode:** AUDIT-FIRST — no OTA, no merge, no prod migrations, no native builds, no subscription activation, no Wholesale interference.

### Scoring methodology
Scores are /100 using evidence from: (a) route/API/schema inventory, (b) automated smoke/unit tests run this session, (c) live guest web spot-checks on flexamarket.com, (d) absence of physical iOS/Android devices.  
**Never mark PASS solely because source exists.** Live E2E without device/accounts = NOT TESTED or BLOCKED.

Deduction guide: −15 to −30 for P0 production blockers; −8 to −15 per major P1 gap cluster; −3 to −8 per P2 cluster; capped floors at 35 for modules with substantial code.

---

## A. Executive summary

| Module | Pages discovered (Web / Native) | Live web hubs | Functional /100 | UI/UX /100 | Backend /100 | Security /100 | Perf /100 | Parity /100 | Prod ready /100 |
|--------|----------------------------------|---------------|-----------------|------------|--------------|---------------|-----------|-------------|-----------------|
| Restaurant | 25 / 22 | PASS (empty near-you) | 72 | 74 | 78 | 80 | 70 | 68 | 65 |
| Séduire Beauty | 27 / 16 | PASS (empty list) | 76 | 78 | 82 | 62 | 72 | 64 | 68 |
| Services | 31 / 29 | PASS (+ QA listing) | 74 | 76 | 80 | 55 | 70 | 78 | 62 |
| Auto Parts | 21 / 15 | **FAIL 403** | 58 | 60 | 70 | 68 | 65 | 55 | **42** |

**Headline findings**
1. **P0 — Web Auto Parts hub returns nginx 403** at `/autoparts/` because `artifacts/marketplace/public/autoparts/` exists as a static directory and SPA `try_files` resolves to a directory index deny. API `/api/autoparts/launch` still **200**. Restaurant avoids this via special nginx locations; Autoparts does not.
2. **Four modules are free-launch in code** (`*PUBLIC_LAUNCH = true`, zero commission). Subscription trial **copy** exists for Services/Autoparts but **enforcement is off** — compliant with “remain free” policy for now.
3. **Native PaymentSheet** for Restaurant/Beauty still depends on optional `@stripe/stripe-react-native` (same binary risk as Wholesale).
4. **Physical iOS/Android:** NOT TESTED / BLOCKED (no device farm). Native inventory is code + static tests only.
5. **Services IDV** accepts client-supplied Wasabi keys without restaurant-style prefix ownership checks — **P0/P1 security**.
6. **Beauty identity** table exists with **no API** — identity workflow incomplete.
7. **Autoparts** is chat/RFQ commerce, not cart checkout; fitment write API missing; mobile calls missing `/autoparts/fitment/vehicles`.
8. **smartScan.smoke.test.ts** — **2 FAIL** locally (native search debounce/AbortController expectations).

**Totals (approximate)**

| Metric | Count |
|--------|------:|
| Pages discovered (Web) | **104** |
| Screens discovered (Native) | **82** |
| Pages/screens live-tested (guest web) | **8** |
| Pages not live-tested | **178** |
| Automated tests this session | **77 PASS / 2 FAIL** (API smoke subset) + **18/18 PASS** mobile module unit |
| P0 issues | **2** |
| P1 issues | **12** |
| P2 issues | **14** |
| P3 issues | **8** |

---

## B. Flexa Restaurant audit

### Page inventory
- **Web:** 25 routes (`App.tsx` 641–662, 739–740) — discover, map, 5 category URLs, detail, cart, checkout, favorites, orders, reservations, add, owner suite (8), admin countries.
- **Native:** 22 route files under `app/restaurant/` — no map route; bakery/catering via discover filters only.

### Live web (guest)
- `/restaurant/` **PASS** — free-launch banners, categories, empty Near You. Evidence: `evidence/01_restaurant.png`, `05_restaurant_discover.png`.

### Deep checks (code + tests)
| Area | Status |
|------|--------|
| Registration / KYC / food safety | Code PASS |
| Menu + hours + pickup/delivery (merchant) | Code PASS |
| Flexa Driver ban | Code PASS (API + delivery.ts 400) |
| Country gating (US/CA hard-disabled client; HT seeded) | Code PASS |
| Cart + Stripe Payment Element | Code PASS; native PaymentSheet optional |
| Ratings web | Code PASS; **native ratings UI MISSING** |
| Dish comments / reports UI | API exists; **customer UI MISSING** |
| Order status history | Write-only; no customer timeline API |
| Compliance docs upload | Table + permit gate; **upload API MISSING** |

### Scores
Functional 72 · UI/UX 74 · Backend 78 · Security 80 · Performance 70 · Parity 68 · Production readiness 65

### Gaps vs DoorDash/Uber Eats class
No live courier network (by design); thin native tracking; empty catalog in HT guest view; no dish comment UI.

---

## C. Séduire Beauty audit

### Page inventory
- **Web:** 27 beauty routes + AdminBeauty; category studio/barbershop; center (services/staff/calendar/portfolio/revenue/reviews/settings).
- **Native:** 14 screens + 2 redirects; **missing** map, favorites screen, pro/service detail, booking confirmation, center revenue/reviews routes.

### Live web
- `/beauty`, `/beauty/discover` **PASS** (empty businesses). Evidence: `02_beauty.png`, `06_beauty_discover.png`.

### Booking integrity
- Advisory locks + overlap query + btree_gist exclusion (when `professional_id` set) + 15‑min reservation holds — **strong**.
- Null-`professional_id` bookings lack DB exclusion — **P1**.
- `service_radius_km` stored but **not enforced** at book time — **P2**.

### Payments
- Stripe + pay_at_location; **no Wallet/FM Card** in beauty paths.

### Identity
- `beauty_identity_verifications` **schema only** — no upload/decide API — **P1**.

### Scores
Functional 76 · UI/UX 78 · Backend 82 · Security 62 · Performance 72 · Parity 64 · Production readiness 68

---

## D. Flexa Services audit

### Page inventory
- **Web:** 31 routes including digital home/detail/sell, safety, pins, center suite, admin + live.
- **Native:** 29 screens including digital, safety, verification, quote — strong parity.

### Live web
- `/services` **PASS**; `/services/discover` **PASS** but shows public **QA-ISO-…** test provider — **P2** data hygiene. Evidence: `03_services.png`, `07_services_discover.png`.

### Physical vs digital
- 20 local + 15 digital categories; digital checkout **403 DIGITIAL_CHECKOUT_DISABLED** by design; native digital pay blocked for store policy.

### Beauty separation
- API rejects beauty business types; legacy `/services/studio|barbershop` redirect to Services hub (not Beauty) — UX confusion **P2**.

### Security
- Services IDV accepts arbitrary storage keys — **P0**. No secure document serve endpoint like Restaurant.

### Scores
Functional 74 · UI/UX 76 · Backend 80 · Security 55 · Performance 70 · Parity 78 · Production readiness 62

---

## E. Flexa Auto Parts audit

### Page inventory
- **Web:** 21 routes (hub, categories, stores, PDP, garage, RFQ, scan, register, merchant, admin) + Smart Scan.
- **Native:** 15 screens; admin via generic module only.

### Live web — FAIL
- `/autoparts/` and `/autoparts/categories/` → **HTTP 403 nginx/1.27.5**.  
- Root cause: `public/autoparts/` static directory + `try_files $uri $uri/ /index.html` → directory 403.  
- Evidence: `04_autoparts.png`, `08_autoparts_categories.png`.  
- API launch **PASS**: `/api/autoparts/launch` returns free-trial policy JSON.

### Commerce model
- Chat + RFQ + offers — **not** RockAuto cart checkout. Shell cart links to generic Market cart.

### Fitment / AI
- NHTSA make/model/year APIs real; structured `autoparts_fitment` **read-only** (no seller write API).
- Mobile calls **missing** `GET /autoparts/fitment/vehicles` — **P1**.
- External barcode providers **stub**; photo AI env-gated / `ai_unverified` — **do not claim guaranteed identification**.
- Inventory mobile sends `stockQty` but API expects `quantity`/`stockQuantity` — **P1**.

### Scores
Functional 58 · UI/UX 60 · Backend 70 · Security 68 · Performance 65 · Parity 55 · Production readiness **42**

---

## F. Backend and database

- DO Postgres via Drizzle + `migrations.ts`; **no Neon** in module routes/schemas.
- Restaurant ~20 tables; Beauty 22; Services 30 (+ digital SQL tables); Autoparts 13 (+ smart scan).
- Webhooks: `stripeCheckout.ts` handles `flexaModule` restaurant / beauty / services.
- Persistence after refresh/restart/device switch: **NOT TESTED** live (no authenticated multi-device session). Favorites: Restaurant **local-only**; Beauty/Services **DB**.

---

## G. Security and privacy

| Finding | Sev |
|---------|-----|
| Services IDV arbitrary key acceptance | **P0** |
| Beauty IDV API absent | P1 |
| Autoparts admin decide = Admin/Moderator (weaker than Super Admin elsewhere) | P1 |
| Restaurant IDV document serve + Super Admin decide | stronger pattern |
| Rate limit only on digital services submodule (90/min) | P2 |
| Public QA Services listing | P2 |
| Identity docs: Restaurant keys gated; Beauty unused; Services decide without in-module view | mixed |

Unauthorized destructive tests not run. No credentials printed.

---

## H. Payment and subscription

| Rule | Status |
|------|--------|
| Native Stripe-only in these modules | Code PASS (no Wallet/FM Card in module trees) |
| Web Haiti FM Card for these 4 modules | **Not implemented** in module checkout (unlike Wholesale) |
| Free launch / no forced subscription | Code PASS |
| Trial copy Services/Autoparts without enforcement | PASS for free phase; future SA activation needs centralized billing |
| Live Stripe Test Mode E2E | **BLOCKED** (no module test buyer/seller secrets beyond SuperAdmin) |
| App Store digital IAP | Digital Services checkout disabled — compliance-aware |

**Centralized subscription recommendation (not activated):** Super Admin toggle per module reading `subscription_enforced` + Stripe Billing products; start trial on first publish; grace; restrict publish only when SA enables — do **not** auto-charge after 60 days without approval.

---

## I. Performance and infrastructure cost (estimates only)

**Assumptions (not measured on live DO metrics):** App Platform basic–professional mix; managed Postgres; Wasabi for media; Cloudflare in front; SMS/WhatsApp low during free phase; image uploads compressed client-side inconsistently.

| Active users | Est. monthly infra (USD) | Notes |
|--------------|--------------------------|-------|
| 1,000 | $80–180 | 1–2 App Platform containers + small DO Postgres + Wasabi tens of GB |
| 5,000 | $200–450 | Scale API replicas; watch DB connections |
| 10,000 | $400–900 | Connection pooling required; CDN for images |
| 20,000 | $800–1,800 | Dedicated DB tier; Wasabi + egress |
| 50,000 | $2,000–5,000 | Multi-instance API, read replicas, aggressive thumbnails |

Sources: DigitalOcean App Platform / Managed Postgres public list pricing (2025–2026 ballpark), Wasabi ~$6.99/TB storage. **Not verified invoices.**

**Cost optimizations:** nginx SPA fix (Autoparts); thumbnail pipeline; pagination already present on many list APIs; avoid polling (prefer websocket for chat only); purge QA listings; stub barcode providers should stay off until ROI clear.

---

## J. Web / iOS / Android parity

| Module | Major parity gaps |
|--------|-------------------|
| Restaurant | Native missing map, ratings UI, bakery/catering deep links |
| Beauty | Native missing map, favorites, several center pages |
| Services | Closest parity; native lacks booking confirmation page |
| Autoparts | Web hub **broken 403**; native missing fitment API; native tab search omits global auto-parts |
| WebView | **None** in the four native module trees |

Physical device keyboard/safe-area: **NOT TESTED**.

---

## K. Prioritized issue register

| ID | Module | Platform | Page | Sev | Expected | Actual | Root cause | Files / APIs | Effort | Fix recommendation |
|----|--------|----------|------|-----|----------|--------|------------|--------------|--------|--------------------|
| AP-WEB-403 | Autoparts | Web | `/autoparts/` | **P0** | SPA hub | nginx 403 | `public/autoparts/` dir + try_files | `public/autoparts/`, `nginx.seo.conf` | S | Mirror restaurant nginx `location ^~ /autoparts/` → `try_files $uri /index.html` **or** move assets under `/images/autoparts/` |
| SVC-IDV-KEY | Services | API | identity POST | **P0** | Owned keys only | Arbitrary keys accepted | Missing prefix validation | `routes/services.ts` ~4361 | M | Enforce `services-idv/{userId}/` + signed upload like Restaurant |
| BEA-IDV-MISS | Beauty | All | Identity | P1 | Full IDV | Schema only | No routes | `schema/beauty.ts` | L | Port Restaurant IDV pattern |
| AP-FIT-API | Autoparts | Native | Hub vehicle | P1 | Load makes | Missing endpoint | Client calls absent route | `mobile/lib/autopartsApi.ts` | S | Implement `/autoparts/fitment/vehicles` **or** switch client to NHTSA `/vehicles/makes` |
| AP-STOCK-FIELD | Autoparts | Native | Inventory | P1 | Stock updates | `stockQty` ignored | Field name mismatch | `inventory.tsx` vs `autoparts.ts` PATCH | S | Map `stockQty` → `quantity` |
| AP-FIT-WRITE | Autoparts | Seller | Add product | P1 | Structured fitment | Notes in description only | No INSERT API | `autoparts_fitment` | L | Seller fitment CRUD |
| RST-NAT-RATE | Restaurant | Native | My orders | P1 | Rate orders | No UI | Client gap | `my-orders.tsx` | S | Wire `POST .../ratings` |
| BEA-NULL-PRO | Beauty | API | Booking | P1 | No double book | Weaker for null pro | Exclusion WHERE pro NOT NULL | migrations exclusion | M | Always require pro or extend constraint |
| SVC-SUB-DRIFT | Services | Policy | Launch | P1 | Policy matches code | Restrict-after-grace advertised, not enforced | Copy-only | `services.ts` launch | S | Align copy with free phase **or** implement when SA enables |
| AP-ADMIN-RBAC | Autoparts | Admin | Store review | P1 | Super Admin | Admin/Moderator | Weaker gate | `autoparts.ts` review | S | Align with Beauty/Services |
| SVC-SELLER-SYNC | Services | Native | Verification | P1 | One identity source | Dual paths | seller-verification vs services identity | both routes | M | Single source of truth |
| BEA-SUBMIT-IDV | Beauty/Services | API | Submit | P1 | Verified before queue | Not required | Unlike Restaurant publish | beauty/services submit | M | Optional until free phase ends; document |
| SCAN-TEST | Autoparts | CI | smartScan smoke | P1 | Tests green | 2 FAIL | Mobile search missing debounce/Abort | `smartScan.smoke.test.ts` | S | Restore search contract or update test |
| RST-COMMENTS | Restaurant | Web/Native | Dish | P2 | UI for comments | API only | No pages | dish-comments routes | M | Add PDP comments |
| RST-FAV-LOCAL | Restaurant | Native | Favorites | P2 | Sync | AsyncStorage | Local only | `restaurantFavorites.ts` | M | Server favorites |
| BEA-FAV-NAT | Beauty | Native | Favorites | P2 | Screen | Tab→discover | Missing route | BeautyShell | S | Add favorites screen |
| BEA-RADIUS | Beauty | API | Home service | P2 | Enforce radius | Not checked | Missing haversine | beauty book | M | Enforce `service_radius_km` |
| SVC-QA-LISTING | Services | Web | Discover | P2 | Clean catalog | QA-ISO public | Test data | live discover | S | Unpublish/suspend QA |
| SVC-LEGACY-URL | Services | Web/Native | studio/barber | P2 | Redirect to Beauty | Redirect to Services hub | Asymmetric | CategoryDiscover | S | Redirect to `/beauty/...` |
| AP-NO-CHECKOUT | Autoparts | All | Commerce | P2 | Clear UX | Cart chrome misleading | Generic cart link | AutopartsShell | S | Remove cart or label “Market cart” |
| AP-SEARCH-TAB | Autoparts | Native | Search tab | P2 | Global hits | Market-only | Tab uses listings | `(tabs)/search.tsx` | M | Wire global search |
| MOD-RATELIMIT | All | API | Discover/book | P2 | Abuse protection | Mostly unlimited | Only digital limited | routers | M | Shared limiter |
| RST-HIST-API | Restaurant | API | Tracking | P2 | Timeline | Write-only history | No GET | order_status_history | S | Expose history |
| DOC-STALE | Restaurant | Docs | Parity report | P3 | Docs match flags | Stale LAUNCH=false | Docs drift | mobile docs | S | Refresh docs |
| UI-EMPTY-HT | Rest/Beauty | Web | Near you | P3 | Seeded demo? | Empty | No live merchants | — | — | Content ops |
| I18N-STALE | Services | i18n | Locales | P3 | Accurate copy | Barbershop strings | Leftover | locales | S | Clean |
| INV-PDF | Multi | — | Receipts | P3 | PDF | JSON/status | Scope | — | L | Future |
| PERF-THUMBS | Multi | All | Images | P3 | Optimized | Uneven | Upload paths | Wasabi | M | Standardize |
| A11Y | Multi | Web | Forms | P3 | WCAG | Partial | Not audited live | — | L | A11y pass |
| DARK-MODE | Multi | Native | Themes | P3 | Consistent | Module themes vary | Design | theme files | M | Align |

**Effort:** S ≤1 day · M 2–5 days · L >1 week (engineering intensity, not calendar promises).

Screenshots: see §M. Recordings: none (hub navigation only).

---

## L. Missing features and recommendations

### Essential before calling production-ready
1. Fix Autoparts web 403 (P0).
2. Harden Services IDV key validation (P0).
3. Beauty IDV API or remove dead table claims.
4. Autoparts fitment API + inventory field fix.
5. Purge public QA Services listings.
6. Native Restaurant ratings + Beauty favorites parity.
7. Physical device E2E for book/pay/order on Restaurant/Beauty/Services.
8. Stripe Test Mode end-to-end with separate buyer/seller accounts.

### Optional / later
- Autoparts cart commerce (if product decides to leave chat-only).
- Digital Services checkout (store-compliant IAP).
- Centralized SA-controlled subscriptions after free acquisition window.
- Dish comments UI; promotion tables; notification feeds.

### Do not
- Merge Beauty into Services or invent new modules.
- Activate subscriptions or auto-charge after ~60 days without approval.
- Claim AI fitment/identification as guaranteed.

---

## M. Screenshots and recordings

| File | Module | Platform | Page | Result |
|------|--------|----------|------|--------|
| `evidence/01_restaurant.png` | Restaurant | Web | Hub | PASS |
| `evidence/02_beauty.png` | Beauty | Web | Hub | PASS |
| `evidence/03_services.png` | Services | Web | Hub | PASS |
| `evidence/04_autoparts.png` | Autoparts | Web | Hub | **FAIL** 403 |
| `evidence/05_restaurant_discover.png` | Restaurant | Web | Discover | PASS (empty) |
| `evidence/06_beauty_discover.png` | Beauty | Web | Discover | PASS (empty) |
| `evidence/07_services_discover.png` | Services | Web | Discover | PASS (QA listing) |
| `evidence/08_autoparts_categories.png` | Autoparts | Web | Categories | **FAIL** 403 |

**iOS / Android screenshots:** NOT PRODUCED (no devices).  
**Screen recordings:** NOT PRODUCED.

---

## N. Correction roadmap

1. **Immediate (P0):** Autoparts nginx/SPA path; Services IDV key ACL.
2. **Sprint 1 (P1):** Fitment API, inventory field, Beauty IDV, Restaurant native ratings, smartScan test/search contract, QA listing purge, RBAC align.
3. **Sprint 2 (P2):** Parity screens (map/favorites), engagement UI, rate limits, cart chrome honesty.
4. **Device lab:** Authenticated buyer/seller/pro flows on physical iPhone + Android.
5. **Billing architecture doc only** until SA approval — no activation.

---

## O. OTA and native build requirements

| Change type | Delivery |
|-------------|----------|
| Autoparts nginx / static asset path | **Web/App Platform deploy** (not OTA) |
| Services IDV server validation | **API deploy** |
| JS-only native parity screens | OTA possible if fingerprint matches |
| Linking `@stripe/stripe-react-native` for true PaymentSheet | **New iOS + Android binary** |
| Camera/Smart Scan native already present | JS changes may OTA; new native camera APIs need binary |

**This audit published:** no OTA, no binary, no merge.

---

## Tests executed (this session)

| Suite | Result |
|-------|--------|
| API smoke: restaurants, beauty, services, autoparts, beautyConcurrent, restaurantStripe, servicesSafety | **77 PASS** |
| smartScan.smoke | **2 FAIL** |
| Mobile: restaurantCheckoutCart, seduireBeautyCategories, servicesOnboardingSeparation, autopartsPremiumSellerOnboardingOta | **18/18 PASS** |
| Live guest web hubs | 6 PASS / 2 FAIL |
| Authenticated role matrix / Stripe Test Mode / physical devices | **BLOCKED / NOT TESTED** |

Logs: `/opt/cursor/artifacts/ultra-pro-max-audit/test-logs/`

---

## Compliance with strict execution rules

| Rule | Status |
|------|--------|
| Audit-first / no unauthorized feature changes | PASS |
| No Wholesale / #443 interference | PASS (#443 already merged to main by owner) |
| No prod customer record mutation | PASS |
| No subscription activation | PASS |
| No OTA / no prod migration / no merge / no native release | PASS |
| Isolated non-destructive tests | PASS (guest web + local unit) |

**PR:** to be opened on `cursor/ultra-pro-max-modules-audit-9bb2` with this report committed under `docs/`.
