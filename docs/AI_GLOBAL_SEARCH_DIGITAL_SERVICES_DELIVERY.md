# Flexa Market — AI Scanner, Global Search & Digital Services

**Branch:** `feature/ai-global-search-digital-services`  
**Base:** `main`  
**Status:** Implementation complete for merge review. Digital checkout remains feature-flagged OFF. Do not merge/deploy until product approval.

## Pull request

https://github.com/sammyjeanlouis8-max/Flexa-market/pull/328

## Commit SHA

`0198ff43bc4fff1477d445978f0dd3a26b55eb8e`

## Phase summary

| Phase | Status | Notes |
|-------|--------|-------|
| 1 Apply patch | Done | MIME allowlist, locale, sanitization |
| 2 AI Image Scanner | Done | Validation, cache, rate limit, product_suggest, barcode/QR passthrough, en/fr/ht/es |
| 3 Global Search | Done | `GET /api/search/global` across market, auto_parts, wholesale, restaurant, beauty, services, digital_services |
| 4 Search Analytics | Done | Admin Search Intelligence dashboard + SQL aggregates |
| 5 Services audit | Done | Local Services retained; Digital nested under same Services menu |
| 6 Local Services | Existing + preserved | Already production-grade; hub labeled Local |
| 7–9 Digital marketplace | Done (foundation) | Categories, freelancers, listings, packages, order state machine |
| 10 Payment compliance | Done (gated) | `DIGITAL_SERVICES_CHECKOUT_ENABLED=false`; Stripe physical/services unchanged; no FM Card/wallet into digital native IAP |
| 11 Admin Control | Done | Search Intelligence + Digital Services admin overview (AI cost) |
| 12 DB / infra | Done | Non-destructive startup migrations; Drizzle schemas; Wasabi/auth reused |
| 13 Testing | Partial | New unit/smoke tests pass; full E2E/APK blocked without prod DB + store credentials |
| 14 Delivery | This document + PR | |

## Key API surfaces

### Visual / AI scan
- `POST /api/listings/visual-search` (auth)
  - multipart `image` OR body `barcode` / `qr`
  - fields: `language` (`en|fr|ht|es`), `mode` (`search|product_suggest`)
  - Validates magic bytes, MIME, size, dimensions
  - Rate limit: 20/hour/user
  - Credentials: server-only Anthropic env vars

### Global search
- `GET /api/search/global?q=&country=&modules=&type=`
- `POST /api/search/events/convert` (auth)

### Search intelligence (admin)
- `GET /api/admin/search-intelligence`

### Digital services
- `GET /api/digital-services/launch|categories|listings|listings/:id`
- Freelancer register / me / listings CRUD / packages
- Orders + strict transitions; create returns `403 DIGITAL_CHECKOUT_DISABLED` while flag is false
- `GET /api/digital-services/admin/overview`

## Database migrations (startup, non-destructive)

Added via `artifacts/api-server/src/lib/migrations.ts`:
- `ai_scan_events` (+ indexes)
- `search_events`, `search_analytics` (+ indexes)
- Digital services tables: categories, freelancers, listings, packages, orders, events, reviews, disputes
- Seed of 12 digital categories

Uses existing DigitalOcean Postgres (`DATABASE_URL` / `ondigitalocean.com` SSL path). Neon is not reconnected.

## Frontend / mobile

**Web**
- Search: visual language + cross-module sections
- Sell: optional Flexa AI scan (`product_suggest`) — Apply / Skip / Continue Manually
- Services hub: Local vs Digital
- Admin: `/admin/search-intelligence`, `/admin/digital-services`

**Mobile**
- Home / Search / Sell / Wholesale search: visual + global search
- Digital services browse/detail under `/digital-services`
- Manual barcode entry (no new native barcode SDK dependency)

## Feature flags

```
DIGITAL_SERVICES_CHECKOUT_ENABLED = false
  api: artifacts/api-server/src/lib/digitalServicesAccess.ts
  web: artifacts/marketplace/src/lib/digitalServicesAccess.ts
  mobile: artifacts/mobile/lib/digitalServicesAccess.ts
```

Enable only after Apple/Google digital goods policy review and Stripe Connect payouts verification per country.

## Test results (this environment)

| Suite | Result |
|-------|--------|
| `imageValidation.test.ts` | Pass |
| `globalSearch.smoke.test.ts` | Pass |
| `digitalServices.smoke.test.ts` | Pass |
| `searchIntelligence.smoke.test.ts` | Pass |
| Combined new suites | **32/32 Pass** |
| Mobile `tsc` | Pass |
| API/marketplace full `tsc` | Pre-existing generated/dist errors remain (not introduced uniquely by this work) |
| Live E2E vs DigitalOcean DB | **Not run** — `DATABASE_URL` / AI keys unavailable in this agent |
| Android APK / iOS archive | **Not produced** — requires EAS/store credentials + native toolchains |

## Patches

- `Flexa-AI-Scanner-Phase1.patch` — original Phase 1 diff
- `Flexa-AI-Global-Search-Digital-Services-FULL.patch` — full branch vs `main`

## Deployment instructions

1. Review and approve PR (do not auto-merge).
2. Ensure DigitalOcean `DATABASE_URL` points at production DO Postgres.
3. Deploy via existing `.github/workflows/deploy.yml` after merge.
4. Confirm startup migrations apply (`ai_scan_events`, `search_events`, digital_* tables).
5. Keep `DIGITAL_SERVICES_CHECKOUT_ENABLED=false` until compliance sign-off.
6. Smoke: visual search, sell suggest skip path, global search sections, admin dashboards, services Local/Digital.

## Rollback

1. Revert the merge commit or redeploy previous release tag.
2. Optionally leave new tables in place (additive) or disable via feature flags / route unmount in a hotfix.
3. Digital checkout already disabled; no payment side effects if flag stays false.

## Remaining limitations

1. Native camera barcode/QR SDK not added (manual code entry + image scan).
2. Digital checkout, Stripe payment intents for digital orders, and native IAP intentionally disabled.
3. Malware scanning of private digital deliverables is not a full AV pipeline — rely on auth + signed URLs + type/size validation; extend before enabling paid file delivery at scale.
4. Full production screenshot / APK verification requires DO credentials and EAS.
5. Some secondary i18n locales beyond en/fr/ht/es may fall back to English for new strings.
6. Global search uses `ILIKE` + per-module limits (not Postgres FTS); acceptable for v1, index/tuning recommended under load.

## API documentation (quick reference)

See route files:
- `artifacts/api-server/src/routes/visual-search.ts`
- `artifacts/api-server/src/routes/global-search.ts`
- `artifacts/api-server/src/routes/search-analytics.ts`
- `artifacts/api-server/src/routes/digital-services.ts`
