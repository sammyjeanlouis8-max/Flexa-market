# API Live Batch #3 — 2026-12-07T18:58:17.029964+00:00

Target: `https://flexamarket.com/api`  
Role: superadmin (`[TEST_SUPERADMIN_EMAIL]`)  
Token: `eyJhb…d2Xg (len=143)`

## Counts

| Verdict | Count |
|---------|------:|
| PASS | 48 |
| FAIL | 4 |
| BLOCKED | 0 |
| **Total** | **52** |

## Priority coverage

1. **Remaining admin GETs** — admins, AI guardian/control, analytics traffic, commission, delivery applications, flex-card, free-boost-quota, MFA, payment providers, platform revenue monthly, restaurants, seller-payouts stats, wallet-monitor user transactions
2. **Stripe Connect / account READ-ONLY** — checkout session probe, admin stripe commission/transactions/vendors, wallet auto-retry (no charges/refunds/payouts; connect status covered in batch #2)
3. **Boost pricing/config** — methods, my-active, analytics, booster meta/audiences/campaigns, estimate (`7day`) + native-video quote (no purchase)
4. **Engagement/comments** — listing 102 comments/engagement/ratings, music 6 comments/likes, beauty recently-viewed
5. **Country isolation** — restaurants (regulatory 403), services/autoparts/wholesale empty for Atlantis; music tracks ignore country (FAIL)
6. **POST /messages/:id/translate** — message `662` + invalid id → **504** (documented)
7. **Authz negatives** — wallet-monitor (+ analyze), admin stripe/payouts/platform-fees without/invalid bearer → 401

## Top failures

- `GET /admin/wallet-monitor/1/transactions?limit=5` → **500** — unexpected status: {"error": "Server error"}
- `GET /music/tracks?limit=5&country=Atlantis` → **200** — Atlantis returned 5 tracks with country=null (music catalog appears global; country query not isolating)
- `POST /messages/662/translate` → **504** — 504 Gateway Timeout (document known failure)
- `POST /messages/999999999/translate` → **504** — 504 on invalid id (timeout before 404?)

## Code fix needed?

**Yes — see table:**

| Endpoint | Status | Notes |
|----------|-------:|-------|
| `/admin/wallet-monitor/1/transactions` | 500 | unexpected status: {"error": "Server error"} |
| `/messages/662/translate` | 504 | 504 Gateway Timeout (document known failure) |
| `/messages/999999999/translate` | 504 | 504 on invalid id (timeout before 404?) |

## Blocked

_None_

## Context

- userId: `1`
- conversationId: `79`
- messageId: `662`
- probeListingId: `102`
- listingId (temp): `171`
- categoryId: `76`
- musicTrackId: `6`

## Evidence

- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-03/API_BATCH_03.json`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-03/SUMMARY.md`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-03/run.log`
- `docs/qa/audit-2026-12-07/API_BATCH_03.json`
- `docs/qa/audit-2026-12-07/API_BATCH_03_SUMMARY.md`

## Safety

- No Stripe charges, payouts, refunds, or bans.
- Boost estimate/quote only — no purchase.
- One temporary audit listing (#171) created and deleted.
- Passwords and full bearer tokens redacted from all artifacts.
