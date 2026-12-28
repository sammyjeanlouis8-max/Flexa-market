# Deployment & Rollback — Global API Fix

**Do not merge or deploy without explicit authorization.**

## Identifiers

| Item | Value |
|---|---|
| Base branch | `main` |
| BASE_SHA | `aed2a6e5aff036775c484cac55afdda2b645ad0d` |
**FINAL_SHA:** `cd7e2ac628a0d601ca50272428f9f7c700c1938f`
| Feature branch | `cursor/flexa-global-api-production-490c` |
| Patch file | `Flexa-Market-Global-API-Fix.patch` |

## Deploy (DigitalOcean App Platform)

1. Merge only after owner approval.
2. Deploy existing App Platform component pointing at the merged commit (no new DB product).
3. Confirm env still includes: `DATABASE_URL` (DO Postgres), Wasabi keys, `STRIPE_*`, `GEMINI_API_KEY`, `SESSION_SECRET`.
4. Smoke: `GET /api/health`, Smart Scan `COUNTRY_REQUIRED` without country, native UA blocked on `/api/wallet/balance`.
5. Watch Stripe webhook dashboard for signature failures after deploy.

## Migrations

This branch prefers **non-destructive** application of existing migration runner. No DROP TABLE / truncate of production data. Impression limit uses existing `boost_analytics_events`.

## Rollback

1. Redeploy previous known-good App Platform deployment (BASE_SHA or prior release tag).
2. Or `git revert` the merge commit on `main` and redeploy.
3. Financial historical rows require no rollback; native guard removal would re-expose wallet surfaces — only revert if intentionally restoring website+native wallet UX under legal review.

## Evidence locations

- Security audit: `docs/FLEXA_GLOBAL_API_SECURITY_AUDIT.md`
- Endpoint inventory: `docs/FLEXA_GLOBAL_API_ENDPOINT_INVENTORY.md`
- Store compliance: `docs/FLEXA_GLOBAL_API_STORE_COMPLIANCE.md`
- Test log: `docs/validation/FLEXA_GLOBAL_API_TEST_LOG.txt`
