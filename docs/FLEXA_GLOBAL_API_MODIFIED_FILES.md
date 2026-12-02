# Modified file inventory

**BASE_SHA:** `aed2a6e5aff036775c484cac55afdda2b645ad0d`
**FINAL_SHA:** `cd7e2ac628a0d601ca50272428f9f7c700c1938f`

## Source corrections

| File | Change |
|---|---|
| `artifacts/api-server/src/routes/smartScan.ts` | Country required; QR country match; Gemini photo; market+autoparts modules; Wasabi secure fetch |
| `artifacts/api-server/src/lib/smartScanWasabi.ts` | **New** — sanitize + fetch Wasabi Smart Scan images |
| `artifacts/api-server/src/lib/boostAnalytics.ts` | Max 3/24h + 30m automatic impression gate |
| `artifacts/api-server/src/routes/videos.ts` | Impression dedupe slot + blocked response |
| `artifacts/api-server/src/middlewares/androidDigitalPurchaseGuard.ts` | Block wallet/FM Card/transfers/cashout on native |
| `artifacts/api-server/src/routes/listings.ts` | Direct ID country isolation |
| `artifacts/api-server/src/routes/autoparts.ts` | Listing detail country isolation |
| `artifacts/api-server/src/routes/beauty.ts` | Detail + list profile-country precedence |
| `artifacts/api-server/src/routes/services.ts` | Detail + list profile-country precedence |
| `artifacts/api-server/src/routes/restaurants.ts` | Detail + list profile-country precedence |

## Tests

| File | Change |
|---|---|
| `artifacts/api-server/src/tests/smartScan.smoke.test.ts` | Extended assertions |
| `artifacts/api-server/src/tests/smartScanCountrySecurity.test.ts` | **New** |
| `artifacts/api-server/src/tests/boostImpressionLimits.test.ts` | **New** |
| `artifacts/api-server/src/tests/listingCountryIsolation.test.ts` | **New** |
| `artifacts/api-server/src/tests/androidDigitalPurchaseGuard.test.ts` | Expanded protected matrix |

## Docs / deliverables

| File | Change |
|---|---|
| `docs/FLEXA_GLOBAL_API_SECURITY_AUDIT.md` | **New** |
| `docs/FLEXA_GLOBAL_API_ENDPOINT_INVENTORY.md` | **New** |
| `docs/FLEXA_GLOBAL_API_STORE_COMPLIANCE.md` | **New** |
| `docs/FLEXA_GLOBAL_API_DEPLOYMENT.md` | **New** |
| `docs/FLEXA_GLOBAL_API_MODIFIED_FILES.md` | **New** |
| `docs/validation/FLEXA_GLOBAL_API_TEST_LOG.txt` | **New** |
| `docs/validation/FLEXA_GLOBAL_API_SANITIZED_EVIDENCE.md` | **New** |
| `Flexa-Market-Global-API-Fix.patch` | Generated binary full-index patch |

## Database migrations

**None added** in this commit. Impression limits reuse `boost_analytics_events`. Non-destructive only.
