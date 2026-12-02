# Flexa Wholesale — Production Audit (8496)

**Branch:** `cursor/flexa-wholesale-production-audit-8496`  
**Infrastructure:** DigitalOcean App Platform + PostgreSQL `flexa-market-db` + Wasabi (no Neon)  
**Public launch:** preserved (`WHOLESALE_PUBLIC_LAUNCH = true`)  
**Business model:** chat-only B2B — no Buy Now, cart, checkout, or $10 subscription activation

## Confirmed defects (pre-fix) and severity

| ID | Severity | Defect | Status |
|----|----------|--------|--------|
| D1 | P0 | Native/web earnings showed fabricated `$4,280` / Hotel Karibe / SuperMax / Event Pro ledgers | Fixed — untracked empty state |
| D2 | P0 | `wholesaleDemo` inquiries used as production UI data | Fixed — live `/wholesale/inquiries` or empty |
| D3 | P0 | Seller dashboard / customers / deals / notifications / reviews / quotes / admin chats used demo names & numbers | Fixed — live APIs or professional empty states |
| D4 | P0 | `showStock=false` only persisted; stock still returned in product/favorites APIs | Fixed — server redacts `stockQuantity` for non-owners |
| D5 | P1 | `chatAuto` switch implied working auto-reply with no implementation | Fixed — switch removed; always stores `false` with unavailable copy |
| D6 | P1 | Product reference cards lacked supplier + warehouse city/country | Fixed — card payload + chat UI |
| D7 | P2 | Categories page used fake listing counts from demo | Fixed — live product counts / browse without invented totals |
| D8 | P2 | Multiple seller/admin shell pages showed placeholder stats (410 chats, 18 images, etc.) | Fixed — empty / unavailable states |

## Corrections implemented

### Mock data removal
- Stripped fabricated financials and Hotel Karibe / SuperMax / Event Pro records from native + web Wholesale screens.
- Replaced `wholesaleDemo` production fixtures with `wholesaleCategories` taxonomy only (no fake warehouses/inquiries).
- Earnings explicitly states **Revenue tracking unavailable** (chat ≠ payment).

### Financial reporting
- No revenue derived from closed chats, inquiries, or stock changes.
- No payment system invented to fill earnings.

### Messaging / cards / labels
- Preserved `conversationType=wholesale`, durable product cards, dedupe via `clientMessageId`.
- Inbox/API already labels **From Flexa Wholesale** (kept alongside Beauty/Autoparts/Restaurant).
- Cards now include supplier name, warehouse city/country; stock only when `showStock` allows.

### Settings / security
- `showStock=false` hides stock in list, detail, and favorites API responses for non-owners.
- `chatAuto` no longer presented as a functional feature.
- Plans remain free-launch copy; `$10` subscription not activated.

### Tests
- `wholesaleMockData.smoke.test.ts` — pass (source scan for banned demo strings + earnings untracked).
- DB-backed `wholesaleShowStockRedaction.test.ts` added; **not executed here** (no local Postgres on this agent). Documented as remaining blocker for CI/env with `DATABASE_URL`.

## Changed areas (high level)
- Marketplace wholesale pages (earnings, dashboard, inquiries, customers, categories, admin shells, verification, …)
- Mobile wholesale seller/admin shells + earnings/customers/deals/notifications/quotes
- `artifacts/api-server/src/routes/wholesale.ts` (`showStock` redaction, richer chat cards)
- `wholesaleChatCard` (api / web / mobile)
- `wholesaleApi` helpers (web inquiries + seller stats)
- Audit + smoke tests under `artifacts/api-server/src/tests/`

## Follow-up corrections (post-#335)
Addressed findings from messaging/security audits that remained after the first deploy:
- Card dedupe no longer substring-matches `productId` (false positives across 1 vs 12).
- Conversation create rejects non-`active` products (SA exception).
- Web depot Chat uses `startWholesaleChat` + nav capture (not `/messages?userId=`).
- Web Search / Favorites / Admin hub wired to live APIs.
- Product PATCH cannot keep an active listing on an unverified/inactive warehouse.
- Push notifications for wholesale chats include **From Flexa Wholesale**.

## Remaining blockers
- Live Stripe/payment N/A for Wholesale (by design).
- DB integration tests need reachable Postgres (`DATABASE_URL`).
- Screenshots / Android APK / EAS device runs not fabricated — require credentials & devices.
- Some seller-center modules (team, media library, disputes, map) are empty shells pending real APIs — intentionally empty rather than fake.
- Unique DB constraint for wholesale buyer↔seller threads still recommended (race window remains).
- Web “New product” create form still needs full parity with native warehouse picker (separate task).

## Do not merge/deploy without explicit authorization
Follow-up PRs must not be merged to `main` until Sammy authorizes deploy.
