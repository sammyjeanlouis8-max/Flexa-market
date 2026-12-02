# Flexa Market — Global System Audit (publication, messaging, search, geo)

**Baseline:** `main@9e481071`  
**Branch:** `cursor/global-system-audit-18d9`  
**Date:** 2026-12-02  
**Scope:** Read-only audit — no fixes in this branch  
**Related open PR:** [#336](https://github.com/sammyjeanlouis8-max/Flexa-market/pull/336) wholesale follow-ups (avoid duplicate recommendations)

---

## Executive summary

Main is strong on market listing photo gates, wholesale product photo gates (server), list/browse country fail-closed for several modules, inbox source labels, conversation participant checks, native global search wiring, admin unique-user KPI, and home promo strip cap of 2. Remaining high-severity gaps cluster around **geo bypass via direct IDs**, **autoparts publish without photos**, **push source labels incomplete**, **beauty/services web image UX**, **booking race windows**, and **missing video-boost frequency caps**. Wholesale web mock Search/Favorites/Admin KPIs remain on main but are already addressed in open PR #336.

---

## Confirmed defects (P0–P3)

### P0 — Geographic restriction bypass via direct resource IDs

Direct GET-by-id (and related public detail) endpoints return cross-country records when list/browse endpoints are country-gated.

| Path | File | Notes |
|------|------|-------|
| `GET /beauty/businesses/:id` (+ portfolio/reviews) | `artifacts/api-server/src/routes/beauty.ts` (~831+) | List browse blocks foreign country; detail does not compare viewer country |
| `GET /services/businesses/:id` (+ portfolio/reviews) | `artifacts/api-server/src/routes/services.ts` (~861+) | Same pattern |
| `GET /restaurants/:id` | `artifacts/api-server/src/routes/restaurants.ts` (~727+) | Same pattern |
| `GET /autoparts/listings/:id` | `artifacts/api-server/src/routes/autoparts.ts` (~665+) | No country gate for non-owner viewers |
| `GET /services/digital/listings/:id` | `artifacts/api-server/src/routes/digitalServices.ts` (~263+) | Published listing returned without country match |
| `GET /listings/:id` (guests) | `artifacts/api-server/src/routes/listings.ts` (~1506) | Country check only when `req.userId && req.user.country`; guests / no-country auth can open any public listing by ID while list endpoints fail closed |

**Impact:** Favorites deep-links, shared URLs, search hits, and notifications that carry an ID can expose out-of-country inventory.

---

### P0 — Autoparts publish does not require ≥1 photo (server)

`canPublishListing` accepts `photos` but never validates them.

- `artifacts/api-server/src/lib/autoparts.ts` (`canPublishListing`, ~62–87)
- Called from `POST /autoparts/listings/:id/publish` in `artifacts/api-server/src/routes/autoparts.ts` (~636)

Empty / placeholder photo arrays still publish.

---

### P1 — Beauty / Services web merchants still enter Image URL for portfolio; web service create has no photo upload

Ordinary web users (not admin):

- `artifacts/marketplace/src/pages/beauty/center/Portfolio.tsx` — `placeholder="Image URL"` text field
- `artifacts/marketplace/src/pages/services/center/Portfolio.tsx` — same
- `artifacts/marketplace/src/pages/beauty/center/Services.tsx` — create/activate with no image UI; server requires `isValidPublicImageUrl` for `active` (`beauty.ts` ~1406, `services.ts` ~1536)
- `artifacts/marketplace/src/pages/services/center/Services.tsx` — same gap

Native center screens use photo picker (`artifacts/mobile/app/beauty/center-portfolio.tsx`, `center-services.tsx`, services equivalents) — web lag only for ordinary merchants. Admin vehicle panel URL fields are admin-only (out of “ordinary user” scope).

---

### P1 — Beauty (and Services) double-booking race

Conflict checks are SELECT-then-INSERT inside a transaction **without** row locks / `FOR UPDATE` / DB exclusion constraints. Concurrent requests can both pass overlap checks.

- `artifacts/api-server/src/routes/beauty.ts` (~1787–1810)
- `artifacts/api-server/src/routes/services.ts` (~2067–2090)
- Schema comment explicitly skips EXCLUDE: `artifacts/api-server/src/lib/migrations.ts` (~4463–4465); services bookings similarly index-only (~5005–5006)

---

### P1 — Video boost frequency caps (3 / 24h, 30 min gap) not enforced

`POST /boost/video-only` and related boost create paths in `artifacts/api-server/src/routes/boost.ts` have **no** per-user count of 3/24h and **no** 30-minute inter-boost gap. Sellers can create successive video-only boosts as fast as wallet allows.

**Already correct (related):** Home strip shows only 2 latest live promos — `HOME_PROMO_VIDEO_CARD_LIMIT = 2` in `artifacts/marketplace/src/lib/boostAdControls.ts`; used by `artifacts/marketplace/src/pages/Home.tsx`. Covered by `boostAdControls.test.ts`.

---

### P1 — Push notification source labels incomplete for modules

Inbox `sourceLabel` via `artifacts/api-server/src/lib/conversationSourceLabels.ts` covers wholesale, autoparts, services, beauty, restaurant, digital-services.

Push titles in `artifacts/api-server/src/routes/messages.ts` (~515–525) only special-case **beauty** and **autoparts**. Missing on main:

- Restaurant → `From Flexa Restaurant`
- Services → `From Flexa Services`
- Digital services → `From Digital Services`
- Wholesale → `From Flexa Wholesale` (**fixed in open PR #336** — do not re-implement)

---

### P1 — Favorites / promo-video saves fail-open when account has no country

- `artifacts/api-server/src/routes/favorites.ts` — GET skips country filter if `!userCountry` (~30–32); POST allows save without country (~96–114)
- `artifacts/api-server/src/routes/videoSaves.ts` — same pattern (~70–72, ~171–175)

List/browse for market otherwise fail-closed (`listings.ts` ~397–402). Inconsistent.

---

### P2 — Wholesale mock/demo defaults still on main (covered by PR #336)

Do **not** open a duplicate fix if #336 merges:

| File | Issue |
|------|--------|
| `artifacts/marketplace/src/pages/wholesale/WholesaleSearch.tsx` | Hardcoded `ALL` product list |
| `artifacts/marketplace/src/pages/wholesale/WholesaleFavorites.tsx` | Hardcoded `SAVED` |
| `artifacts/marketplace/src/pages/wholesale/WholesaleAdmin.tsx` | Fake KPIs `186/42/57/23` |
| `artifacts/marketplace/src/pages/wholesale/WholesaleStore.tsx` | Chat via `/messages?userId=` |

PR #336 also: non-active product chat reject, warehouse active check on PATCH, card dedupe ILIKE fix, wholesale push label.

Restaurant / beauty / services / admin dashboards: no equivalent fabricated inventory arrays found on main (beyond intentional empty-shell copy).

---

### P2 — Web beauty/services “Activate” without image UX dead-end

Server correctly rejects active without image; web UI still offers Activate / create without upload → persistent 400s for ordinary web merchants (same files as Image URL finding).

---

### P3 — Services PIN attempt counter not concurrency-safe

Successful PIN consume is atomic (`usedAt IS NULL` in transaction) — **correct**.

Failed-attempt increments in `artifacts/api-server/src/routes/servicesSafety.ts` (~211–216, ~321–326) read-modify-write outside a conditional update; concurrent wrong guesses can under-count attempts (bypass maxAttempts slightly). Narrow race.

---

### P3 — Notifications API does not strip cross-country listing metadata

`artifacts/api-server/src/routes/notifications.ts` returns `listingId` / title / image without joining country. Authenticated users with a country still get 404 on listing detail for foreign IDs, but notification payloads leak titles/images. Low severity metadata leak.

---

## Already correct on `main@9e481071`

| Check | Evidence |
|-------|----------|
| Market listings ≥1 usable image on create/update/publish | `listings.ts` (~1083, ~1580, ~1792); `listingMedia` / tests |
| Wholesale ≥1 image to publish active | `wholesale.ts` (~664, ~826) |
| Restaurant dishes ≥1 food image when available | `restaurants.ts` (~1700–1774); dish UI uploads via `DishModels.tsx` |
| Beauty/services offering image required when active | `beauty.ts` / `services.ts` `isValidPublicImageUrl` |
| Beauty/services portfolio photo requires valid `mediaUrl` (API) | create portfolio handlers |
| Market list/browse country fail-closed | `listings.ts` guest/auth without country → `sql false` |
| Wholesale catalog/detail/favorites/chat country + verified warehouse | `wholesale.ts` |
| Global search country fail-closed + autoparts tables | `global-search.ts` |
| Native tab search wired to global search | `artifacts/mobile/app/(tabs)/search.tsx` + `lib/globalSearchApi.ts` |
| Inbox module source labels | `conversationSourceLabels.ts` + `messages.ts` inbox mapping |
| Conversation IDOR (messages) | Participant checks on GET/POST message routes (~339, ~382, ~592, ~617) |
| sellerId ownership | Market validates listing owner; wholesale/autoparts validate claim; beauty/services/restaurant set `sellerId` from `ownerId` server-side |
| Admin Total Registered Users = unique accounts | `admin.ts` `globalTotalRegisteredUsers` + `LIVE_USER_EMAIL` exclude anonymized; UI hero in `AdminControlCenterDashboard.tsx` |
| Home promo videos = 2 latest live | `boostAdControls.ts` + `Home.tsx` |

---

## Priority matrix (actionable, excluding #336 duplicates)

| ID | Pri | Defect |
|----|-----|--------|
| G1 | P0 | Country gate on beauty/services/restaurant/autoparts/digital/listing detail (and guest listing) |
| G2 | P0 | Autoparts `canPublishListing` require ≥1 real photo |
| G3 | P1 | Replace web beauty/services Image URL + add service photo upload parity with native |
| G4 | P1 | Beauty/services booking overlap locking or exclusion constraint |
| G5 | P1 | Enforce video-boost 3/24h + 30 min gap server-side |
| G6 | P1 | Push titles for restaurant, services, digital (wholesale → #336) |
| G7 | P1 | Favorites + video-saves fail-closed without account country |
| G8 | P3 | Atomic PIN attempt increments; optional notification country scrub |

---

## PR #336 awareness (do not duplicate)

Already in flight on `cursor/wholesale-audit-followups-8496`:

- Live wholesale Search / Favorites / Admin overview
- Depot chat via `startWholesaleChat`
- Wholesale push “From Flexa Wholesale”
- Active product + verified/active warehouse publish/chat rules
- Card dedupe without productId substring ILIKE

---

## Method notes

- Audited clean tree at `9e481071` (working tree reset before final verification).
- No production code changes in this audit deliverable.
- Do not merge/deploy without explicit authorization.
