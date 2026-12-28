# P0 Post-Merge Global Integrity Validation (#444–#453)

**Validation date:** 2026-12-05 (America/New_York)  
**Main tip validated:** `87b2e4e4` (`feat(music): final Ultra Pro Max corrections + native Now Playing prep (#452)`)  
**Correction branch:** `cursor/post-merge-integrity-9bb2`

## 1. Merge status (#444–#453)

| PR | Title | Status | Merge SHA |
|----|-------|--------|-----------|
| #444 | Ultra Pro Max modules audit docs | **MERGED** | `a59d0457` |
| #445 | Wholesale P0 FM Card / Stripe RN | **MERGED** | `389e3022` |
| #446 | Ultra Pro Max module corrections | **MERGED** | `cb19b813` |
| #447 | Global TypeScript zero | **OPEN** (superseded in practice by #452 merge; remaining diff not required for `tsc` green on main) | — |
| #448 | Music Ultra Pro Max audit docs | **MERGED** | `aa111994` |
| #449 | PDP likes / listing_reactions | **MERGED** | `15ed5e02` |
| #450 | OTA compat audit docs | **MERGED** | `842e480d` |
| #451 | Music Ultra Pro Max P0/P1 | **MERGED** | `258c30ef` |
| #452 | Music native Now Playing prep | **MERGED** | `87b2e4e4` |
| #453 | PDP country mismatch / VPN | **MERGED** | `945b02ed` |

## 2. Overall verdict

| Gate | Result |
|------|--------|
| Monorepo TypeScript (`api-server`, `marketplace`, `mobile`) | **PASS** (0 unresolved errors on `87b2e4e4` + this branch) |
| Mobile release preflight + expo-doctor | **PASS** on main after #452 (17/17 expo-doctor) |
| API vitest (non-DB) | **PASS** integrity suites; **FAIL** pre-existing Mexico Stripe payout policy tests; **BLOCKED** DB-integration suites (no local Postgres) |
| Production PDP / country isolation | **PASS** for full names; **FAIL→FIXED** ISO `HT` vs `Haiti` mismatch on this branch |
| Music Now Playing / EventEmitter | **PASS** (module on main; runtime-safe `require`; Lock Screen still needs next native binary) |
| DigitalOcean auto-deploy on merge | **PASS** (workflow succeeded for #449/#453/#452 merges) |
| Neon / native Wallet / FM Card | **PASS** (not introduced; native Wallet/FM Card remain blocked) |
| Production readiness declaration | **BLOCKED** — do not declare prod-ready from static checks alone; device Lock Screen + DO DB migrate smoke still needed |

**Aggregate:** **FAIL** on main at validation start (ISO country + Beauty regressions). **Corrections landed on `cursor/post-merge-integrity-9bb2`.** Merge + deploy of this branch requires owner approval.

## 3. Confirmed regressions (fixed here)

1. **Country ISO mismatch after #453** — `GET /api/listings/70?country=HT` returned `LISTING_COUNTRY_MISMATCH` while `?country=Haiti` returned 200. Fixed via `canonicalizeMarketplaceCountry` + `listingCountryMatchesViewer` on listing detail and list/trending/foryou/featured filters.
2. **Beauty native onboarding / hub** — Haiti/`HT` defaults and missing GPS/AsyncStorage/payment verify after earlier mobile simplification. Restored GPS+draft onboarding, removed `HT` hub default, restored `verifyBeautyAppointmentPayment` + payment retry UI.
3. **Admin global users contract** — `admin.tsx` removed; dashboard lacked hero registered-users card / 30s online poll. Wired into `CommandCenterDashboard` and updated the contract test.
4. **Notification follow parity** — mobile `notificationNativeHref` missing `follow` case.

## 4. Evidence

### TypeScript
- `@workspace/api-server` typecheck: **0 errors**
- `@workspace/marketplace` typecheck: **0 errors**
- `@workspace/mobile` typecheck: **0 errors**

### Automated tests (this agent)
- Mobile `release:check`: **36 files PASS**
- Focused integrity vitest: **31/31 PASS** (`marketplaceCountryCanonicalize`, `listingCountryIsolation`, `pdpListingNotFoundFix`, `adminGlobalUsers`, `beautyProduction.hardening`, `notificationNavigationContract`)
- Broader API vitest (excluding DB suites): **169 files PASS**, **2 FAIL** — `usSellerPayoutPolicy` / `usSellerPayoutRoute` (Mexico Stripe onboarding expectations vs Haiti-only policy). Treat as policy drift, not introduced by this correction branch.

### Production probes (`https://flexamarket.com` / DO app `lionfish-app-feohg.ondigitalocean.app`)
| Request | Result |
|---------|--------|
| `/api/listings/70?country=Haiti` | **200** listing payload |
| `/api/listings/70?country=US` | **403** `LISTING_COUNTRY_MISMATCH` |
| `/api/listings/70?country=HT` | **403** on current prod (pre-fix); expected **200** after this branch deploys |
| `/api/listings/70` (no country) | **400** `COUNTRY_REQUIRED` |

### DigitalOcean deploy history (GitHub Actions `Deploy to DigitalOcean`)
Merges to `main` **do** trigger automatic production deploy (`push` → `force_build: true`). Recent successful runs include:
- #452 merge → run `47591909540` (success, `87b2e4e4`)
- #444 merge → run `47589503592` (success)
- #453 merge → run `47589479707` (success)
- #449 merge → run `47589429296` (success)

Agent has **no** `DO_API_TOKEN` locally; deploy *history* confirmed via GitHub Actions only (not `doctl` App Platform API).

### Music Now Playing
- Local Expo module under `artifacts/mobile/modules/flexa-music-now-playing`
- JS resolved via Metro/tsconfig (no `file:` duplicate)
- `expo-doctor@1.18.0`: **17/17 PASS** on main
- Physical Control Center / MediaSession: **BLOCKED** until next approved EAS native binary (OTA alone cannot link new native modules)

### Preserve constraints
- Runtime DB: `pg` Pool (DigitalOcean Postgres) — `@neondatabase/serverless` remains an unused optional drizzle peer in lockfile only
- Wasabi / Stripe / existing auth / free-launch policy preserved
- No Neon cutover, no subscriptions product, no native Wallet / FM Card, no OTA/EAS/prod deploy initiated by this validation

## 5. Corrected files (this branch)

- `artifacts/api-server/src/lib/marketplaceCountryEligibility.ts`
- `artifacts/api-server/src/routes/listings.ts`
- `artifacts/api-server/src/tests/marketplaceCountryCanonicalize.test.ts`
- `artifacts/api-server/src/tests/listingCountryIsolation.test.ts`
- `artifacts/api-server/src/tests/adminGlobalUsers.test.ts`
- `artifacts/mobile/app/beauty/onboarding.tsx`
- `artifacts/mobile/app/beauty/index.tsx`
- `artifacts/mobile/app/beauty/my-appointments.tsx`
- `artifacts/mobile/lib/beautyApi.ts`
- `artifacts/mobile/lib/notificationsApi.ts`
- `artifacts/mobile/components/admin/CommandCenterDashboard.tsx`
- `docs/audits/POST_MERGE_INTEGRITY_444_453.md`

## 6. Explicit non-actions

- No additional production deploy, OTA publish, or EAS build initiated
- No destructive database operations
- #447 left open for human close/supersede decision
