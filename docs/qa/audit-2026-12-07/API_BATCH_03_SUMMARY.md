# API Live Batch #3 — 2026-12-07T18:57:25.614559+00:00

Target: `https://flexamarket.com/api`  
Role: superadmin (`[TEST_SUPERADMIN_EMAIL]`)  
Token: `eyJhb…9ZQ8 (len=143)`

## Counts

| Verdict | Count |
|---------|------:|
| PASS | 47 |
| FAIL | 5 |
| BLOCKED | 0 |
| **Total** | **52** |

## Priority coverage

1. **Remaining admin GETs** — agents, AI guardian/control, analytics traffic, chargebacks, commission, delivery apps, emergency, flex-card, fraud events/rules, free-boost-quota, MFA, music, payment providers, platform fees/revenue, referrals, restaurants, seller payouts, support, transfers, wallet-monitor user tx
2. **Stripe Connect / account READ-ONLY** — connect status, checkout session probe, admin stripe commission/transactions/vendors, wallet auto-retry (no charges/refunds/payouts)
3. **Boost pricing/config** — methods, my-active, random-video, analytics, booster meta/audiences/campaigns, estimate + native-video quote (no purchase)
4. **Engagement/comments** — listing comments/engagement/ratings, music comments/likes, user reviews, beauty/services recently-viewed
5. **Country isolation** — restaurants, services, autoparts, wholesale, music with `Atlantis`/`XX`
6. **POST /messages/:id/translate** — real message + invalid id (document 504 if still failing)
7. **Authz negatives** — wallet-monitor + admin stripe/payouts/boost/platform-fees without/invalid bearer → 401

## Top failures

- `GET /admin/wallet-monitor/1/transactions?limit=5` → **500** — unexpected status: {"error": "Server error"}
- `GET /restaurants?limit=5&country=Atlantis` → **403** — unexpected: {"error": "Flexa Restaurant is not available in ATLANTIS. Regulatory approval has not been granted.", "code": "COUNTRY_DISABLED", "countryPolicy": {"countryCode": "ATLANTIS", "countryName": "ATLANTIS", "status": "not_reviewed", "enabled": false, "restaurantsEnabled": false, "food
- `GET /music/tracks?limit=5&country=Atlantis` → **200** — Atlantis/XX returned 5 items (leak?)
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
- listingId (temp): `None`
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
- One temporary audit listing created and deleted when possible.
- Passwords and full bearer tokens redacted from all artifacts.
