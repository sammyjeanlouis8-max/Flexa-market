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
| Music | 5+ | 10+ | **200** | **79** | ↑ (#466–#474); commerce off; device LA unproven |
| Admin / Control | 52 | 8 | gated | **80** | ↑ (#479); MFA still soft |
| Chat / Messaging | 2 | 8 | n/a | **77** | ↑ (#487); no restaurant/market cards |
| Store / OTA | — | fingerprint policy | — | **74** | new binary required post Stripe RN + #474 |
| Flexa TV | CMS + viewer | thin list | n/a | **58** | native opens external URL only |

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

### C8. Music — Prod **79** (was ~54)
- **Shipped (#466–#474):** stream auth for sale tracks (when commerce on), Now Playing Pro Max, Live Activity target, interrupt resume, share OG/deeplink, premium chrome, listener playlists, impressions/earnings, `MusicAdBreakHost` mounted in `_layout`.
- **Still off by design:** `MUSIC_COMMERCE_ENABLED = false` → free listen/upload window; store UAs cannot buy digital music without IAP architecture.
- **Gaps:** Physical lock-screen / Dynamic Island / Android media notification **NOT TESTED**; Live Activity **requires new EAS binary** (fingerprint changed vs older TF); progressive Wasabi/Cloudinary only (no HLS/ABR); OG crawler/WhatsApp cache **NOT TESTED**.
- **P0-release:** Device Now Playing + Live Activity on a fingerprint-matched binary.
- **P1:** Staging playlist/impression proof · paid digital IAP plan before commerce ON.
- **P2:** Albums / collab playlists · duration backfill for older tracks.

### C9. Admin / Control — Prod **80**
- **Shipped (#479):** emergency, finance, Music/TV CMS ops; finance payment mark-verified hardened historically.
- **Gaps:** Staff-authenticated full module E2E BLOCKED; native is command-center depth vs web enterprise suite; MFA enrollment still soft (not org-mandatory).
- **P1:** Mandatory MFA for privileged accounts · native depth for highest-risk ops · RBAC Super Admin vs Moderator spot-check.

### C10. Chat — Prod **77**
- **Shipped:** Premium native chat, voice, Android keyboard pad, module product cards (wholesale/quote/payment/autoparts/beauty/services), #487 full-bleed product image, music soft-interrupt on voice (#473).
- **Gaps:** **No restaurant or core market listing product cards** in `chatProductCard`; two-account sync E2E BLOCKED; support no-voice needs E2E; mic/camera/gallery/safe-area device proof **NOT TESTED**.
- **P1:** Restaurant/market chat cards · support no-voice E2E · device media/keyboard QA.

### C11. Store / OTA — Prod **74**
- Fingerprint `runtimeVersion` policy + OTA gate (`ota-native-compat-gate.mjs`) + Play digital guard present.
- **Critical ops:** Stripe RN + Music Live Activity / FGS **invalidate fingerprint** vs older TF builds — OTAs of those features **will not** install until a **new iOS+Android binary**.
- **Gaps:** Public store release NO-GO without authorized EAS + permission/PaymentSheet proofs; client may still show dead digital CTAs while server 403s.
- **P0-release:** Authorize internal TestFlight/Play build from current main tip after freeze.

### C12. Flexa TV — Prod **58**
- **Present:** API `routes/tv.ts` (now-playing, schedule, programs, series, broadcast); web `FlexaTV.tsx` HTML5 player + admin CMS; native `app/tv.tsx` lists catalog then **`Linking.openURL(videoUrl)`** (no in-app player).
- **Gaps:** Native is not a real TV client; cast/device playback **NOT TESTED**; content licensing/import ops.
- **P1:** Native in-app player parity (or honest “opens externally” UX) · device playback proof.
- **P2:** Smart-TV / Cast polish · import provider ops.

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
| REL-BINARY | **P0-release** | Store/OTA | Fingerprint ≠ older TF after Stripe RN + #474 Live Activity | New iOS+Android binary before related OTAs |
| REL-STRIPE | **P0-release** | Market/Wholesale/… | PaymentSheet/Checkout Test Mode E2E absent | Buyer+seller test accounts |
| REL-STAFF | **P0-release** | Admin | Staff Control Center E2E absent | Staff session matrix |
| TV-NATIVE | P1 | Flexa TV | Native opens external URL only | In-app player or honest external UX |
| CHAT-CARDS | P1 | Chat | No restaurant/market listing product cards | Extend `chatProductCard` |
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

1. **New EAS binary (blocking):** main tip with Stripe RN + Music Live Activity fingerprint → internal TF/Play.
2. **Release lab:** PaymentSheet + mic/camera + Music LA/lock-screen + Livrezon accept on real devices.
3. **Restaurant map native** + chat restaurant/market product cards.
4. **Beauty booking integrity** (null pro + radius).
5. **Autoparts fitment write + RBAC confirm.**
6. **Services QA listing purge + legacy URL redirects.**
7. **Flexa TV native player** (or explicit external-open UX) if TV is in launch scope.
8. **Close stale open PRs** older than Pro Max wave.
9. Only then discuss SA subscription / music commerce toggles.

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
