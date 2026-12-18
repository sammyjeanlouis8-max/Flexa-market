# Flexa Wholesale — Production Audit Report

**Branch:** `cursor/flexa-wholesale-audit-42d7`  
**Base:** `main` @ `8d319ee4d`  
**Date:** 2026-12-18 (America/New_York)  
**Scope:** Flexa Wholesale API, Postgres schema, marketplace web, native mobile  
**Infrastructure:** DigitalOcean App Platform + PostgreSQL `flexa-market-db` + Wasabi (no Neon)  
**Public launch:** `WHOLESALE_PUBLIC_LAUNCH = true`

## Executive summary

Completed a fresh production audit of Flexa Wholesale across API, schema, web, and native. Prior mock-data P0s (Hotel Karibe / `$4,280` ledgers) remain fixed. This pass found **real AuthZ / privacy / parity defects** and shipped corrections for the highest-severity ones.

**Product model (current):** B2B browse → chat / quote → pay after accept (Stripe / FM Card Haiti web). Not retail Buy Now. Help copy updated to match.

**Do not merge or deploy without explicit authorization.**

## Confirmed defects (pre-fix)

| ID | Sev | Defect | Status |
|----|-----|--------|--------|
| W1 | P0 | Inquiry qty validated against real stock when `showStock=false` → stock oracle via 400 vs success | **Fixed** |
| W2 | P0 | `?city=` sent by native/web but ignored by products API → city pages showed country-wide catalog | **Fixed** |
| W3 | P1 | `serializePublicWarehouse` leaked seller `email` + `phone` to public buyers | **Fixed** |
| W4 | P1 | Team invite granted inventory write immediately (no accept); no verified-seller gate | **Fixed** |
| W5 | P1 | Moderators treated as full commerce admins (edit quotes, payment-request, ship, refund) | **Fixed** |
| W6 | P1 | Earnings always returned `payoutsClaimed: true` | **Fixed** |
| W7 | P1 | Store profile always `verificationStatus: "unverified"` | **Fixed** |
| W8 | P1 | Admin countries always `products: 0` | **Fixed** |
| W9 | P1 | Seller analytics `featured` was global platform count | **Fixed** |
| W10 | P1 | Web city / notifications / blocked / disputes / team were empty shells while native was live | **Fixed** |
| W11 | P1 | Camera CTA implied visual/CV search; used filename only with `visual=1` | **Fixed** |
| W12 | P1 | Help still said “chat, no buy button” while quote→Stripe checkout is live | **Fixed** |
| W13 | P2 | Product detail `showStock` bypass only for Super Admin; list used staff browse | **Fixed** |
| W14 | P2 | Web seller media / hours / boost / availability still shells | **Fixed** — live APIs + hours persistence |
| W15 | P2 | Seller dashboards partly hardcoded English | **Fixed** — `t()` keys on hub chrome |
| W16 | P2 | Compare + seller documents endpoints are intentional stubs | Open (documented) |

## Corrections implemented

### Security / privacy
- Inquiry create mirrors chat: when `showStock=false`, validate MOQ/increment only (no stock ceiling).
- Public warehouse serializer forces `email` / `phone` to `null`.
- Team invites start `pending` (`isRead=false`); managed catalog access only after `POST /wholesale/seller/team/accept` or `users.managedSellerId`.
- Verified depot required before inviting (unless staff).
- `isCommerceAdmin` (admin/superadmin) for quote edit, payment-request, ship, refund, review reply; moderators keep read via `isAdmin`.

### Honesty / data integrity
- Earnings uses `getWholesaleSellerSettlementStatus()` for `payoutsClaimed` + note.
- Store profile verification derived from active verified warehouses.
- Admin countries returns live product counts per country.
- Seller stats `featured` scoped to that seller’s products.
- Help + camera search copy aligned with real behavior.

### Web ↔ native parity
- `GET /wholesale/products?city=` filter (city / warehouseCity / warehouse.city).
- Web City, Notifications, Blocked, Disputes, Team pages call live APIs.
- Marketplace `wholesaleApi` helpers added for notifications, blocks, disputes, team.

## Tests

| Suite | Result |
|-------|--------|
| `wholesaleAudit2026Corrections.test.ts` | **PASS** |
| `wholesaleWarehouseVerificationPatch.test.ts` | **PASS** (email/phone null asserts) |
| `wholesaleMockData.smoke.test.ts` | **PASS** |
| DB-backed showStock / Stripe / FM Card live | **BLOCKED** (no `DATABASE_URL` / Stripe test keys in agent) |
| Device screenshots / EAS builds | **BLOCKED** — not fabricated |

## What looks solid
- Country scoping + verified-depot buyer visibility
- showStock redaction on list / detail / favorites / chat cards (aside from pre-fix inquiry oracle)
- Chat product cards + inbox “From Flexa Wholesale”
- Quote → payment → order transactional paths (code-level; live blocked)
- No Hotel Karibe / SuperMax / fabricated earnings in source

## Follow-up pass (same PR)
- Persist depot hours on `wholesale_seller_settings.hours` (migration + GET/PUT).
- Web Media / Hours / Boost / Availability pages load live data (parity with native).
- Seller dashboard chrome localized via existing wholesale locale keys.

## Remaining blockers / follow-ups
1. Live Postgres + Stripe Connect settlement verification on staging.
2. Optional: escape `ILIKE` wildcards in search `q`.
3. Optional: owner warehouse detail with `{ confidential: true }`.

## Changed files (primary)
- `artifacts/api-server/src/routes/wholesale.ts`
- `artifacts/api-server/src/routes/wholesaleQuotes.ts`
- `artifacts/api-server/src/lib/wholesaleWarehouseVerification.ts`
- `artifacts/api-server/src/tests/wholesaleAudit2026Corrections.test.ts`
- `artifacts/api-server/src/tests/wholesaleWarehouseVerificationPatch.test.ts`
- `artifacts/marketplace/src/lib/wholesaleApi.ts`
- `artifacts/marketplace/src/pages/wholesale/WholesaleCity.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleNotifications.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleBlocked.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleDisputes.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleSellerTeam.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleHelp.tsx`
- `artifacts/marketplace/src/pages/wholesale/WholesaleLiveProducts.tsx`
- `artifacts/marketplace/src/components/wholesale/alibaba/AlibabaChrome.tsx`
- `docs/FLEXA_WHOLESALE_AUDIT_REPORT_2026-12-18.md`
