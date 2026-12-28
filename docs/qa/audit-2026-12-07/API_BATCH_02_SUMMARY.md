# API Live Batch #2 — 2026-12-07T18:40:21.255176+00:00

Target: `https://flexamarket.com/api`  
Role: superadmin (`[TEST_SUPERADMIN_EMAIL]`)  
Token: `eyJhbG…Kes8 (len=143)`

## Counts

| Verdict | Count |
|---------|------:|
| PASS | 99 |
| FAIL | 1 |
| BLOCKED | 0 |
| **Total** | **100** |

## Priority coverage

1. **Authz negatives** — admin/wallet/orders without token + invalid bearer → 401 (all PASS)
2. **Country isolation** — listings/stats/beauty/jobs/delivery with missing/wrong country; `Atlantis` returns empty set
3. **Admin read GETs** — me, system-health, moderation, orders, transactions, payments, fraud, music, delivery, jobs, kyc, reports, banners, etc.
4. **Orders / wallet / stripe / referrals** — read-only balance/history/purchases/sales/config (no charges)
5. **Messaging / notifications** — unread counts, messages for convo `79`, mark-read notification `2882`
6. **Music / delivery / jobs / wholesale** — remaining safe GETs
7. **Invalid-body POSTs** — `/listings`, `/conversations`, `/wallet/p2p` → 400 (no mutation)

## Top failures

- `GET /admin/wallet-monitor` → **500** — authenticated admin gets 500 Server error (likely SQL/schema mismatch in walletMonitor.ts)

## Code fix needed?

**Yes — 1 defect should get a fix PR:**

| Endpoint | Status | Notes |
|----------|-------:|-------|
| `GET /admin/wallet-monitor` | 500 | Authenticated admin gets generic Server error; SQL in `artifacts/api-server/src/routes/walletMonitor.ts` likely mismatches live schema (`promo_wallets` / `wallet_transactions` / `users` columns) |

`GET /delivery/available` → 403 (`Not an approved driver`) is **expected role gating**, not a defect (PASS after harness correction).

## Blocked

_None_

## Context

- userId: `1`
- conversationId: `79`
- notificationId: `2882`
- musicTrackId: `6`
- orderId: `None`

## Evidence

- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-02/API_BATCH_02.json`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-02/SUMMARY.md`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-02/run.log`

## Safety

- No Stripe charges, payouts, bans, or bulk deletes.
- No production data wipe; invalid POSTs rejected with 400.
- Notifications mark-read is a safe non-destructive op.
- Passwords and full bearer tokens redacted from all artifacts.
