# Flexa Auto Parts — Full Production Audit & Messaging Integration Report

**Branch:** `cursor/autoparts-messaging-audit-ab8d`  
**Date:** 2026-12-01 (America/New_York)  
**Scope:** Auto Parts audit, messaging integration, global search, Smart Scan AI posture

---

## 1. Technical audit summary

Auto Parts already had stores, listings, garage, part requests, Smart Scan, admin moderation, and web/mobile shells on `main`. **Messaging was not wired** — no Message Seller CTA, no `conversationType: "autoparts"`, no durable product card, no inbox source label, and no Autoparts conversation columns.

This correction branch integrates Auto Parts into the **existing** Flexa Market chat stack (same conversations/messages tables, sockets, and push), following the Wholesale product-chat pattern — **not** a separate chat system. Infrastructure remains DigitalOcean API + PostgreSQL (`flexa-market-db`) + Wasabi. No Neon/Firebase/Supabase.

---

## 2. Confirmed defects (pre-fix)

| # | Defect |
|---|---|
| 1 | No Message Seller on web or mobile Autoparts product detail |
| 2 | No `POST /autoparts/conversations`; marketplace `POST /conversations` only accepts marketplace `listingId` |
| 3 | `conversations` lacked `autoparts_listing_id` / `autoparts_store_id` |
| 4 | Inbox/chat did not show **From Auto Parts** |
| 5 | No `autoparts_card` product reference message |
| 6 | Chat back navigation had no Autoparts return path (Wholesale only) |
| 7 | `fetchAutopartsListing` dropped `store` / `ownerId`, so seller could not be resolved client-side |
| 8 | Listing shape omitted `imageUrls` / `oemNumber` mapped from `photos` / `oem` |
| 9 | Global Search ignored Autoparts (siloed under `/autoparts/products/search`) |
| 10 | Product search lacked brand / vehicle make-model-year / approved-store join |
| 11 | No Gemini in repo — Smart Scan uses Anthropic Haiku via server env (already rate-limited) |

---

## 3. Implemented corrections

### Database / API
- Added nullable `autoparts_listing_id`, `autoparts_store_id` + indexes + uniqueness `(buyer_id, seller_id, autoparts_listing_id)` where `conversation_type = 'autoparts'`
- Drizzle schema updated in `lib/db/src/schema/messages.ts`
- Migration `conversations.autoparts_refs.v1` in startup migrations
- `POST /autoparts/conversations` — auth, seller resolved from store owner, self-chat blocked, suspended/unpublished/country checks, concurrency-safe create, durable `autoparts_card` with idempotent `clientMessageId`
- `GET /conversations` returns `listingTitle: "From Auto Parts"`, Autoparts image, `autopartsListingId` / `autopartsStoreId`
- Push title prefixes localized Autoparts source label
- Listing shape exposes `imageUrl` / `imageUrls` / `oemNumber` / `stockQuantity`
- Product search: brand, fitment (make/model/year), approved stores only, store join

### Web
- Message Seller on Autoparts product detail → Market chat
- `autopartsNavContext` restores Autoparts screen on back
- Inbox + thread header show **From Auto Parts**
- Product card renderer with View Product → `/autoparts/product/:id`
- Global Search Autoparts results section

### Mobile (Android / iOS shared Expo)
- Message Seller on product detail + nav return
- Inbox badge + **From Auto Parts** subtitle
- Chat product card + View Product
- Global search tab Autoparts section

### AI / Gemini
- **No Gemini integration present.** Existing Smart Scan (Anthropic) retained with rate limits; keys stay server-side (`AI_INTEGRATIONS_ANTHROPIC_*`). Do not ship `GEMINI_API_KEY` to clients. If Gemini is required later, add server-only provider behind the same Smart Scan routes.

### Payments / security
- No FM Card / wallet / transfer added to Autoparts or native apps
- Cart/checkout not enabled for Autoparts in this pass (chat-first, same as Wholesale)
- Private store docs remain stripped from public store shaping

---

## 4. Changed files (high level)

- `lib/db/src/schema/messages.ts`
- `artifacts/api-server/src/lib/migrations.ts`
- `artifacts/api-server/src/lib/autopartsChatCard.ts` (+ tests)
- `artifacts/api-server/src/routes/autoparts.ts`
- `artifacts/api-server/src/routes/messages.ts`
- `artifacts/api-server/src/tests/autoparts.smoke.test.ts`
- Marketplace: autoparts API/nav/chat card, ProductDetail, MessageThread, Messages, Search, locales
- Mobile: autoparts API/nav/chat card, product detail, inbox, chat, search tab, LanguageContext
- `FLEXA_AUTOPARTS_MESSAGING_AUDIT_REPORT.md` (this file)

---

## 5. Database migrations

| Name | Purpose |
|------|---------|
| `conversations.autoparts_refs.v1` | Add Autoparts FK columns, indexes, unique conversation constraint |

Applied via existing `runStartupMigrations()` — additive, never deletes conversations/messages.

---

## 6. API changes

| Method | Path | Notes |
|--------|------|-------|
| POST | `/api/autoparts/conversations` | Body `{ listingId, sellerId? }` → conversation + optional card |
| GET | `/api/conversations` | Autoparts source title + image + IDs |
| GET | `/api/autoparts/products/search` | brand / vehicle / approved-store filters |

---

## 7. Test results (executed)

| Suite | Result |
|-------|--------|
| `autopartsChatCard.test.ts` | **Passed** (2 tests) |
| `autoparts.smoke.test.ts` | **Passed** (8 tests) |
| `wholesaleChatCard.test.ts` + `smartScan.smoke.test.ts` | **Passed** (with Autoparts suite batch) |
| `api-server` production build (`pnpm run build`) | **Passed** |
| Full `api-server` vitest suite | Not claimed green — pre-existing failures outside Autoparts |
| Marketplace `tsc` | Pre-existing project errors; Autoparts `country` param typing fixed |
| End-to-end live Message Seller against production DB | **Not executed** in this environment (no live DO DB credentials / device farm) |
| Android / iOS screenshots | **Not available** — no emulator/device session in this run |
| Website screenshots | **Not captured** — no published preview app session |

---

## 8. Remaining blockers

1. **Live E2E** against DigitalOcean Postgres + push devices still required before production auth.
2. **Gemini** not present — confirm product accepts Anthropic Smart Scan or authorize a server-only Gemini provider.
3. Autoparts **Stripe checkout / cart adapters** intentionally not enabled (chat-first).
4. Favorites, fraud reporting UI polish, and some merchant inventory UX remain thin relative to full marketplace parity (existing modules; not broken by this PR).
5. Beauty/Services inbox joins still incomplete historically — not changed here beyond Autoparts.

---

## 9. Explicit non-actions

- No merge to `main`
- No production deploy
- No deletion of existing messages/conversations
- No separate Autoparts chat service
