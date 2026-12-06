# Flexa Market — Global Ultra Pro Max Audit

**Date:** 2026-12-06 (America/New_York)  
**Branch:** `cursor/global-ultra-pro-max-audit-9bb2`  
**Base:** `origin/main` @ `610c7e75` (includes #479–#487)  
**Mode:** AUDIT-FIRST — no OTA, no native builds, no subscription activation, no prod data mutation.

### Evidence rules
Scores use (a) route/API/schema inventory on main, (b) live guest HTTP on `flexamarket.com`, (c) static tests run this session, (d) prior Pro Max merges.  
**Physical iOS/Android device E2E = NOT TESTED / BLOCKED** (no device farm).  
**Authenticated Stripe Test Mode buyer/seller E2E = NOT TESTED.**

### Pro Max bar (Sammy)
Stripe web + native · orders · reviews · favorites · map · IDV/Connect · admin · i18n · RFQ/offers · Haiti Livrezon vs carrier+tracking elsewhere.

---

## A. Executive summary

| Module | Web routes (≈) | Native screens (≈) | Live hub | Prod ready /100 | Delta vs Dec 5 audit |
|--------|----------------|--------------------|----------|-----------------|----------------------|
| Market core | listings/cart/orders cluster | tabs + shop/orders | **200** | **88** | ↑ (#486) |
| Wholesale | 62 | 62 | **200** | **90** | ↑ (#484) |
| Autoparts | 25 | 21 | **200** (was 403) | **86** | ↑↑ (#483 + nginx) |
| Beauty | 24 | 21 | **200** | **88** | ↑ (#482 + IDV API) |
| Services | 31 | 31 | **200** | **87** | ↑ (#481 + IDV ACL) |
| Restaurant | 23 | 23 | **200** | **78** | ↑ PaymentSheet; map gap |
| Livrezon / Driver | 5+ | 4+ | n/a | **84** | ↑ (#480/#485) |
| Music | 5+ | 10+ | **200** | **76** | ↑ (#466–#474); commerce off |
| Admin / Control | 52 | 8 | gated | **82** | ↑ (#479) |
| Chat / Messaging | 2 | 8 | n/a | **85** | ↑ (#487 card image) |
| Store / OTA | — | fingerprint policy | — | **72** | binary still gates PaymentSheet proof |

**Headline**
1. Dec 5 **P0 Autoparts nginx 403** — **CLOSED** (`nginx.seo.conf` SPA locations + live HTTP 200).
2. Dec 5 **P0 Services IDV arbitrary keys** — **CLOSED** (`assertOwnedServicesIdvKey` + smoke tests).
3. Dec 5 **P1 Beauty IDV missing** — **CLOSED** (submit + Super Admin decide + document serve).
4. Pro Max verticals **Services / Beauty / Autoparts / Wholesale / Market / Livrezon / Admin** landed on main (#479–#486).
5. Native `@stripe/stripe-react-native@0.50.3` is **linked** with PaymentSheet helpers for Market, Wholesale, Autoparts, Beauty, Services, Restaurant — **device E2E still NOT TESTED**.
6. Four commerce modules remain **`PUBLIC_LAUNCH = true`** (free / zero commission) — intentional.
7. Music is much stronger (listener playlists, reports, Live Activity, ad-break host) but **`MUSIC_COMMERCE_ENABLED = false`** and physical playback QA still BLOCKED.
8. Stale open PRs (#260–#384 era) risk confusion — most predate Pro Max; do not merge without rebase audit.
9. Ecosystem is **code-near Pro Max** for primary verticals; **release GO still blocked** on real-device + staff + Stripe Test Mode proof.

**Totals (this run)**

| Metric | Count |
|--------|------:|
| Native Expo route files | **267** |
| Web `App.tsx` path refs | **~349** |
| Live guest hubs checked | 7/7 **HTTP 200** |
| Dec 5 P0 closed | **2/2** |
| New P0 this run | **0** (code) |
| Release-blocking (device/auth) | **yes** — see §K |

---

## B. Closed since Dec 5 Ultra Pro Max audit

| ID | Was | Now | Evidence |
|----|-----|-----|----------|
| AP-WEB-403 | nginx 403 on `/autoparts/` | **PASS** live 200 | `nginx.seo.conf` `location = /autoparts/` → `index.html`; `autopartsNginxSpa.routing.test.cjs` 3/3 PASS |
| SVC-IDV-KEY | Arbitrary Wasabi keys | **PASS** ownership ACL | `servicesDocAccess.ts` `assertOwnedServicesIdvKey`; `servicesIdentity.smoke.test.ts` |
| BEA-IDV-MISS | Schema only | **PASS** API | `beauty.ts` identity submit + admin decide; `beautyDocAccess.ts` |
| AP-FIT-API | Missing vehicles route | **PASS** | `GET /autoparts/fitment/vehicles` + mobile client |
| AP-STOCK-FIELD | `stockQty` ignored | **PASS** | PATCH accepts `quantity` \| `stockQuantity` \| `stockQty` |
| RST-NAT-RATE | No native ratings | **PASS** (code) | `restaurant/my-orders.tsx` rating UI |
| BEA-FAV-NAT | No favorites screen | **PASS** | `beauty/favorites.tsx` + `beauty/map.tsx` |
| MUSIC playlists/report/LA | P0 gaps | **Mostly PASS** | `/music/me/playlists*`, reports wiring, Live Activity target, `MusicAdBreakHost` in `_layout` |
| Chat product image | Thin strip | **PASS** | #487 merged — hero 4:3 card |
| PaymentSheet stack | Optional/absent | **Code PASS** | package linked + 6 `*StripePay.ts` helpers |

---

## C. Module scorecards

### C1. Market core — Prod **88**
- **Shipped (#486):** carrier ship, offers, PaymentSheet path, reviews, Connect, global search.
- **Gaps:** Authenticated multi-item checkout E2E NOT TESTED; web Haiti FM Card vs native Stripe-only policy must stay clear; mock/QA listing hygiene.
- **P1:** Device PaymentSheet proof · multi-cart Stripe session behavior under load.
- **P2:** Empty-state polish; residual hardcodes in locales.

### C2. Wholesale — Prod **90**
- **Shipped (#484):** Livrezon Haiti, carrier tracking elsewhere, reviews, revenue, admin, native depth (~62 screens).
- **Gaps:** Live warehouse publish + quote→pay E2E NOT TESTED; chat product cards fixed (#487).
- **P1:** Stripe Connect payout proof on device · RFQ→PaymentSheet golden path.
- **P2:** Seller onboarding empty-catalog UX.

### C3. Autoparts — Prod **86** (was 42)
- **Shipped (#483):** Stripe orders, Haiti Livrezon, carrier tracking; hub live again.
- **Gaps:** Fitment **write** CRUD for sellers still thin vs RockAuto; Smart Scan AI remains env-gated / non-guaranteed; barcode providers stub.
- **P1:** Seller structured fitment write UX · admin RBAC align to Super Admin if still weaker · smartScan smoke contract verify green on CI.
- **P2:** Global search tab still market-biased in places · AI claim copy honesty.

### C4. Séduire Beauty — Prod **88**
- **Shipped (#482):** reviews, reschedule, IDV, payouts, admin; favorites + map native present.
- **Gaps:** Null-`professional_id` booking exclusion; `service_radius_km` enforcement; Stripe Test Mode booking pay NOT TESTED.
- **P1:** Booking integrity for null pro · radius enforce.
- **P2:** Category photo consistency (partially addressed #465).

### C5. Flexa Services — Prod **87**
- **Shipped (#481):** Stripe pay, quotes, GPS, licenses; IDV ownership fixed.
- **Gaps:** Digital checkout intentionally `DIGITAL_CHECKOUT_DISABLED` (store compliance); legacy studio/barber URLs may still confuse vs Beauty; QA-ISO public listings risk.
- **P1:** Dual identity path consolidation if seller-verification still forks · purge QA listings.
- **P2:** Redirect legacy beauty categories to `/beauty`.

### C6. Restaurant — Prod **78**
- **Strengths:** Free launch, country gates, Stripe PaymentSheet helper, native ratings, favorites, owner suite.
- **Gaps:** **No native map screen** (web Discover has map UX); dish comments UI still API-heavy; favorites may still be weaker sync than Beauty/Services; Flexa Driver forbidden for food (by design).
- **P1:** Native map parity · order status history GET for customers.
- **P2:** Dish comments UI · compliance doc upload completeness.

### C7. Livrezon / Driver — Prod **84**
- **Shipped (#480/#485/#477):** Disponib list + swipe-accept, admin bypass, Haiti satellite.
- **Policy:** Livrezon for Haiti; other countries use carriers + tracking (Wholesale/Market/Autoparts).
- **Gaps:** Live driver accept→POD E2E NOT TESTED; zone coverage ops.
- **P1:** Physical Haiti driver path proof · admin cancel/refund messaging QA.

### C8. Music — Prod **76** (was ~54)
- **Shipped (#466–#474):** stream auth for sale tracks (when commerce on), Now Playing Pro Max, Live Activity, interrupt resume, share OG/deeplink, premium chrome, impressions/playlists/earnings gaps closed in code.
- **Still off by design:** `MUSIC_COMMERCE_ENABLED = false` → free listen/upload window.
- **Gaps:** Physical lock-screen / Dynamic Island **NOT TESTED**; web sponsored break host vs native (native mounted); admin music guest chrome if still leaky.
- **P1:** Device Now Playing + Live Activity proof · web ad-break mount parity.
- **P2:** Commerce activation plan (SA-gated) without store policy breach.

### C9. Admin / Control — Prod **82**
- **Shipped (#479):** emergency, finance, Music/TV CMS ops.
- **Gaps:** Staff-authenticated full module E2E BLOCKED; fewer native admin screens (8) vs web (52).
- **P1:** Native admin depth for highest-risk ops · RBAC matrix spot-check Super Admin vs Moderator.

### C10. Chat — Prod **85**
- **Shipped:** Premium native chat, voice, Android keyboard pad, product cards for modules, image bubble polish, #487 full-bleed product image.
- **Gaps:** Two-account sync E2E BLOCKED; support-chat voice prohibition needs E2E verify.
- **P1:** Support no-voice E2E · media upload failure retry UX.

### C11. Store / OTA — Prod **72**
- Fingerprint `runtimeVersion` policy + OTA gate present; Play/ASC compliance fixes landed historically.
- **Gaps:** Public store release NO-GO without authorized EAS binary + real permission proofs (mic/camera/location/PaymentSheet).
- **P0 release:** Authorize internal TestFlight/Play build from current main tip after freeze.

---

## D. Live guest web (2026-12-06 ~11:42 America/New_York)

| URL | HTTP |
|-----|------|
| `/` | 200 |
| `/wholesale/` | 200 |
| `/autoparts/` | **200** (was 403) |
| `/beauty/` | 200 |
| `/services/` | 200 |
| `/restaurant/` | 200 |
| `/music/` | 200 |
| `/api/autoparts/launch` | 200 `publicLaunch:true` |
| `/api/services/launch` | 200 `publicLaunch:true` |
| `/api/beauty/launch` | 200 `publicLaunch:true` |
| `/api/restaurants/launch` | 200 `publicLaunch:true` |

Authenticated deep flows: **NOT TESTED**.

---

## E. Payments & compliance

| Rule | Status |
|------|--------|
| Native Stripe PaymentSheet code paths | Present (6 modules) + package linked |
| Hosted Checkout fallback | Present in helpers when sheet unavailable |
| Wallet / FM Card on native store apps | Must remain blocked (`androidDigitalPurchaseGuard`) |
| Digital Services native checkout | Disabled — compliance-aware |
| Music commerce | Off (`MUSIC_COMMERCE_ENABLED=false`) |
| Free launch / zero commission (Rest/Beauty/Services/Autoparts) | On |
| Subscription enforcement | Schema flag exists; **not activated** |
| Live Stripe Test Mode | **BLOCKED / NOT TESTED** |

---

## F. Security snapshot

| Area | Status |
|------|--------|
| Services/Beauty IDV key ownership | Hardened |
| Country spoof on search/visual/modules | Prior mitigations retained (re-spot-check recommended) |
| Autoparts admin RBAC | Verify Super Admin alignment still |
| Rate limits | Uneven across discover/book |
| BOLA red-team | Not re-run this session |
| Secrets in mobile bundle | No new Gemini keys client-side observed |

---

## G. Parity (web ↔ native)

| Module | Notes |
|--------|-------|
| Wholesale | Strongest depth (~62 native) |
| Services | Strong |
| Beauty | Map + favorites present; some center pages thinner |
| Autoparts | Solid; fitment write + scan AI honesty |
| Restaurant | **Native map missing** |
| Music | Native player ahead on Live Activity; web admin/CMS richer |
| Admin | Web-heavy |

No WebView shells required for primary module trees (native-first).

---

## H. Stale PR hygiene (do not blindly merge)

Open PRs still include pre-Pro-Max work (#260–#384 era: AI search, old restaurant migrations, android parity batches, etc.).  
**Recommendation:** Close or rebase-audit each against current main before any merge; prefer new OTA/binary PRs from `main@610c7e75+`.

---

## I. Prioritized issue register (current)

| ID | Sev | Module | Finding | Fix direction |
|----|-----|--------|---------|---------------|
| REL-DEVICE | **P0-release** | All native | No physical iOS/Android proof for pay/mic/camera/LA | Authorized EAS internal + device lab |
| REL-STRIPE | **P0-release** | Market/Wholesale/… | PaymentSheet/Checkout Test Mode E2E absent | Buyer+seller test accounts |
| REL-STAFF | **P0-release** | Admin | Staff Control Center E2E absent | Staff session matrix |
| RST-MAP | P1 | Restaurant | No `app/restaurant/map.tsx` | Port web map or native MapView |
| BEA-BOOK-NULL | P1 | Beauty | Weaker exclusion when professional null | Require pro or extend constraint |
| BEA-RADIUS | P1 | Beauty | `service_radius_km` not enforced at book | Haversine gate |
| AP-FIT-WRITE | P1 | Autoparts | Seller structured fitment CRUD incomplete | Fitment write API + UI |
| AP-ADMIN-RBAC | P1 | Autoparts | Confirm review gate = Super Admin | Align with Beauty/Services |
| SVC-QA | P1 | Services | Public QA-ISO listings | Unpublish / suspend |
| MUS-DEVICE | P1 | Music | Live Activity / lock screen unproven | Device QA on TF binary |
| MUS-WEB-AD | P1 | Music | Web ad-break host parity vs native | Mount web host when ads on |
| CHAT-SUPPORT-VOICE | P1 | Chat | Support must not allow voice — E2E | Automated + manual |
| RATE-LIMIT | P2 | API | Discover/book mostly unlimited | Shared limiter |
| I18N-HARD | P2 | Multi | Residual hardcodes | Locale pass |
| DIGITAL-IAP | P2 | Services digital | Checkout disabled | Store-compliant IAP when product wants |
| STALE-PRS | P2 | Process | Dozens of obsolete open PRs | Close/rebase audit |
| A11Y | P3 | Web | Partial | Pass later |
| PERF-THUMBS | P3 | Media | Uneven optimization | Standardize Wasabi thumbs |

---

## J. GO / NO-GO

| Gate | Verdict |
|------|---------|
| Merge Pro Max code to main | **DONE** (#479–#487) |
| OTA JS polish to matching fingerprint builds | **GO** for JS-only fixes |
| Internal TestFlight / Play internal | **CONDITIONAL GO** after freeze + owner authorize EAS |
| Public production store release | **NO-GO** until device + Stripe + staff evidence |
| Activate subscriptions / music commerce | **NO-GO** without Sammy approval |
| Claim Autoparts AI identification guaranteed | **NO** |

---

## K. Recommended next sequences

1. **Release lab (blocking):** EAS internal from main → PaymentSheet + mic/camera + Music Live Activity + Livrezon accept on real devices.
2. **Restaurant map native** (highest remaining parity hole among Pro Max verticals).
3. **Beauty booking integrity** (null pro + radius).
4. **Autoparts fitment write + RBAC confirm.**
5. **Services QA listing purge + legacy URL redirects.**
6. **Close stale open PRs** older than Pro Max wave.
7. Only then discuss SA subscription / music commerce toggles.

---

## L. Tests this session

| Check | Result |
|-------|--------|
| `autopartsNginxSpa.routing.test.cjs` | **3/3 PASS** |
| Live hub HTTP | **7/7 200** |
| Launch APIs (autoparts/services/beauty/restaurants) | **200** |
| Physical devices / Stripe Test Mode / staff admin | **NOT TESTED** |

---

## M. Compliance with audit rules

| Rule | Status |
|------|--------|
| Audit-first / no unauthorized prod changes | PASS |
| No subscription / commerce activation | PASS |
| No OTA / no native release this PR | PASS |
| No Neon / alternate DB | PASS |
| Preserve DO Postgres + Wasabi + Stripe + Gemini + auth | PASS |
