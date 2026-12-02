# Flexa Market — Global System Audit Report

**Baseline commit:** `9e481071fc6b56c1c653456626b673458794efbf` (main)
**Branch:** `cursor/global-system-audit-18d9`
**Audit date:** 2026-12-01 (America/New_York)
**Infrastructure:** DigitalOcean App Platform + PostgreSQL flexa-market-db + Wasabi + Stripe + server-side Gemini. No Neon.

## Executive summary

Recent merges through `9e481071fc6b56c1c653456626b673458794efbf` already corrected native wallet checkout, country fail-closed search, Super Admin unique-user KPIs, messaging source labels, Services PIN consume atomicity, and wholesale mock stock redaction. This audit confirmed remaining P0 geo IDOR on detail endpoints, autoparts publish without photos, incomplete push source labels, Beauty/Services web Image URL portfolio UX, booking race windows, and missing viewer-side Video Boost frequency caps (3/24h + 30 min same-video). Corrections are implemented on `cursor/global-system-audit-18d9` (see Correction Report). The ecosystem is **not** production-ready until device E2E, store signing builds, and remaining P1 items are closed under explicit authorization.

## Inventory (Phase 1)

| Area | Notes |
|------|-------|
| API route modules | 100+ under artifacts/api-server/src/routes |
| DB schema modules | 50+ under lib/db/src/schema |
| Migrations | Additive startup SQL via artifacts/api-server/src/lib/migrations.ts |
| Clients | marketplace (web), mobile (Expo), ios-native |
| Automated tests discovered | 222+ files |
| Open PRs at start | 50; cherry-picked unmerged #336 wholesale follow-ups |
| Prior audits on main | MASTER_PRODUCTION_AUDIT_REPORT, Super Admin / Beauty / Services / Wholesale / Autoparts |

## Prioritized findings

### P0 corrected on this branch

| ID | Finding | Status |
|----|---------|--------|
| P0-GEO | Direct GET-by-id bypassed country list gates (beauty/services/restaurants/autoparts/digital/listings) | Fixed |
| P0-AP-PHOTO | canPublishListing ignored photos | Fixed |
| P0-FAV | Favorites fail-open without account country | Fixed |
| P0-WALLET | Native wallet checkout | Fixed earlier on main |

### P1 corrected or remaining

| ID | Finding | Status |
|----|---------|--------|
| P1-PORT | Beauty/Services web portfolio required manual Image URL | Fixed (picker + Wasabi) |
| P1-BOOK | Beauty/Services booking race | Fixed (advisory xact lock) |
| P1-PIN | Services PIN attempt increments non-atomic | Fixed |
| P1-PUSH | Push titles missing module labels | Fixed via conversationSourceLabelEn |
| P1-BOOST | Viewer auto-ad 3/24h + 30 min same-video caps missing | Fixed (hardExclude) |
| P1-SVC-IMG | Beauty/Services web service-create photo UX still weak | Remaining |
| P1-PAY-SHEET | Native Stripe PaymentSheet absent | Remaining (hosted Checkout interim) |

### P2 / P3 remaining

- Full EN/FR/HT/ES localization
- Store APK/AAB/iOS artifacts (credentials unavailable)
- Broader mock-data sweep
- Server-persisted boost impression ledger
- Exhaustive BOLA red-team

## Infrastructure preservation

No Neon/Firebase DB/Supabase introduced. NEON_DATABASE_URL retained only as obsolete local fallback; validate-deploy prefers DATABASE_URL. google-services.json remains for FCM only.

## Release verdict

**Not production-ready.** Hold merge/deploy without explicit authorization.
**Final commit SHA:** `0635882201e4f42150395675235f18a5e344868b`
