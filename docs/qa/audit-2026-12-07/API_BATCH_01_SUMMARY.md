# API Live Batch #1 — 2026-12-07T18:17:34.004367+00:00

Target: `https://flexamarket.com/api`  
Role: superadmin (`[TEST_SUPERADMIN_EMAIL]`)  
Token: `eyJhbG…IBrI (len=143)`

## Counts

| Verdict | Count |
|---------|------:|
| PASS | 74 |
| FAIL | 1 |
| BLOCKED | 0 |
| **Total** | **75** |

## Priority coverage

1. **Listing / sell / upload / storage** — request-url, put-proxy, wasabi-image, chunk-status, `/upload` validation, listing feeds, create listing **#170** then DELETE cleanup, engagement/comments/ratings/view/share/boosts/seo
2. **Auth / profile / admin reads** — login, me, refresh, detect-country, profile aliases, admin action-queue/audit/boosts/appeals/analytics/commission/chat/ai
3. **Categories / search / home** — categories, global search GET+POST, music/home, sitemaps
4. **Safe module GETs** — restaurants, beauty, services, autoparts, wholesale seller stats, music
5. **Negatives** — invalid bearer on `/auth/me`, invalid login body, invalid upload size

Smoke-covered GETs were mostly skipped; login/`/auth/me`/`/categories` retained as batch prerequisites (~73 non-smoke / adjacent cases).

## Top failures

- `GET /users/me` → **500** — GET /users/me returns 500 Internal server error for authenticated superadmin

## Blocked

_None_

## Context

- categoryId: `76`
- listingId (created then deleted): `170`
- wasabiKey: `uploads/images/2b9897ae-117a-4daf-b116-bf557f715756.png`

## Evidence

- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-01/API_BATCH_01.json`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-01/SUMMARY.md`
- `/opt/cursor/artifacts/prod-audit-2026-12-07/api-batch-01/run.log`

## Safety

- No Stripe charges, payouts, bans, or bulk deletes.
- One temporary audit listing (#170) created and deleted.
- Passwords and full bearer tokens redacted from all artifacts.
