# Flexa Market — Global Correction Report

**Baseline:** `9e481071fc6b56c1c653456626b673458794efbf`
**Branch:** `cursor/global-system-audit-18d9`
**Date:** 2026-12-01 (America/New_York)

## Corrections implemented

1. Cherry-pick PR #336 — wholesale chat gates, live search/favorites, publish rules.
2. Geo IDOR — country required/matched on public detail for listings, beauty, services, restaurants, autoparts, digital services; favorites fail-closed without country.
3. Autoparts publish — require at least one non-placeholder photo.
4. Publication UX — Beauty and Services portfolio file/camera picker via existing storage upload API; shared mediaUpload helper.
5. Booking concurrency — pg_advisory_xact_lock on beauty appointments and services bookings.
6. PIN attempts — atomic SQL increment with caps.
7. Messaging push — all modules use conversationSourceLabelEn.
8. Video Boost frequency — 30 min same-video cooldown + max 3 auto impressions per 24h; hardExclude on random-video API.
9. Deploy validation — prefer DATABASE_URL over obsolete Neon env name.

## Migrations

None. No destructive schema changes.

## Rollback

Do not merge until authorized. To abandon: delete remote branch `cursor/global-system-audit-18d9` or revert the merge commit on main. No DB migration reverse required for this branch.

## Follow-up P0 payment / inventory races (post-audit)

Baseline tip before this follow-up: `16e8c31be777fb6be6cde692b38cbebf086dc456`

### Confirmed defects (P0)

1. **Driver delivery PIN double-pay race** — `POST /delivery/:id/verify-code` credited the driver wallet after a non-atomic status check. Concurrent submits could double-credit.
2. **Stripe settle oversell** — checkout settlement marked listings sold without stock-aware CAS for multi-qty inventory.
3. **Cart wallet checkout oversell** — cart wallet path forced `status=sold` for any qty without decrementing `stockQuantity`.
4. **Client-trusted delivery fee** — Stripe checkout (and wallet purchase) accepted `deliveryFeeUsd` from the client when Dominican shipping did not override.
5. **Restaurant portion oversell** — soldCount updated with read-modify-write instead of conditional CAS.
6. **Native store fintech APIs** — digital-purchase guard blocked subscriptions/boost/wallet top-up but still allowed transfers, P2P, cross-app, cashout, BNPL, loans, Flex Card repay, and fintech orders from store UAs.

### Implemented corrections

| Area | Change | Files |
|------|--------|-------|
| Delivery PIN | Atomic `UPDATE … WHERE status='arrived' AND codeVerifiedAt IS NULL AND code match` before escrow/wallet credit; unique `paymentRef` `delivery-{id}` | `artifacts/api-server/src/routes/delivery.ts` |
| Stripe settle stock | `claimListingInventoryUnit` CAS for multi/null stock; flag `STOCK_UNAVAILABLE_AFTER_PAYMENT` | `artifacts/api-server/src/lib/listingCheckoutOrder.ts` |
| Cart wallet stock | Qty-aware stock decrement / single-unit sold claim | `artifacts/api-server/src/routes/transactions.ts` |
| Delivery fee | Ignore client fee; recompute via `resolveDominicanCheckout` / `calculateDeliveryPrice` | `artifacts/api-server/src/routes/stripeCheckout.ts`, `artifacts/api-server/src/routes/listings.ts` |
| Restaurant portions | Conditional soldCount / soldOut CAS inside order txn | `artifacts/api-server/src/routes/restaurants.ts` |
| Native fintech guard | Block transfer/p2p/cross-app/cashout/bnpl/loans/flex-card/fintech order initiation on store UAs | `artifacts/api-server/src/middlewares/androidDigitalPurchaseGuard.ts`, tests |

### Test evidence

- `pnpm exec vitest run src/tests/androidDigitalPurchaseGuard.test.ts` — **202 passed**

### Remaining release posture

Still **HOLD RELEASE** until remaining checklist items (staging E2E, signed store builds, production credential rotation verification) are explicitly authorized and completed. These payment races are closed in code on this branch.

Follow-up final commit SHA: `0635882201e4f42150395675235f18a5e344868b` (code `bc3d6d51`)
