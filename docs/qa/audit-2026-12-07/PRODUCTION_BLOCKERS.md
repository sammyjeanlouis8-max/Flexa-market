# Production Blockers — 2026-12-07

Commit: `05dd79525787386d3b58ce05d0bc0d6a03f636ae`

## P0 — blocks GO / store submit

| ID | Issue | Evidence | Owner |
|----|-------|----------|-------|
| B-P0-1 | ASC App Privacy + Play Data Safety questionnaires **UNVERIFIED** | `docs/compliance/NATIVE_STORE_COMPLIANCE_CHECKLIST.md` O1 | Sammy (console) |
| B-P0-2 | Device E2E evidence missing this session (permissions, PaymentSheet, Report/Block, OTA apply) | No device run logs in `/opt/cursor/artifacts/prod-audit-2026-12-07` | QA + Sammy |
| B-P0-3 | Multi-role authorization matrix not executed (only superadmin secret injected) | Env has `FLEXA_TEST_SUPERADMIN_*` only | Secrets + QA |
| B-P0-4 | ~~Full add-product → upload → publish → discovery~~ **CLOSED for market-core API path** | `listing-publish/LISTING_PUBLISH_FLOW.json` PASS (Wasabi PNG + media-review approve required before public images/feed) | Re-open if module verticals fail |

## P1 — high risk before broad GO

| ID | Issue | Evidence | Fix direction |
|----|-------|----------|---------------|
| B-P1-1 | &lt;2% of 1222 API endpoints live-tested | `API_LIVE_SMOKE.json` (21 cases) | Expand authenticated contract suite |
| B-P1-2 | Stripe test-mode checkout + webhook idempotency not run | Not in session logs | Stripe test cards + webhook fixture replay |
| B-P1-3 | Native iOS rebuild blocked earlier (Live Activity widget credentials interactive) | EAS credentials error in prior OTA turn | Interactive `eas credentials` for widget target |
| B-P1-4 | Module verticals (Restaurant/Beauty/Services/Autoparts/Delivery) mostly inventory-only | `MODULE_MAP.md` vs executed tests | Role-based E2E packs |

| B-P1-5 | `GET /users/me` returns **500** (matched `/users/:id` with NaN) | `API_BATCH_01.json` | Fix PR **#534** — deploy then re-probe |

| B-P1-6 | `GET /admin/wallet-monitor` returns **500** (SQL column mismatch) | `API_BATCH_02.json` | Fix PR **#536** — deploy then re-probe |
| B-P1-7 | ~~No GitHub PR unit CI~~ **MITIGATED by #538** (hard gates green; full tsc soft until typescript-zero) | PR #538 | Merge #538 first; keep soft tsc until baseline debt cleared |

| B-P1-8 | Message translate returns gateway **504** under load/slow AI | web-batch-02 | Fix PR **#537** (timeout) — deploy then re-probe |
| B-P1-9 | Multi-role test credentials not injected | env inventory | Sammy: add FLEXA_TEST_SELLER/BUYER/DRIVER/... secrets |

## P2 — quality / polish

| ID | Issue | Evidence | Fix |
|----|-------|----------|-----|
| B-P2-1 | Admin sidebar raw i18n keys (`admin.tabAppeals`, `adminNav.homeBanners`) | Web smoke `/admin`; fix in PR **#533** (OPEN, not deployed; web batch 02 reconfirmed FAIL) | Merge/deploy #533 then re-verify `/admin` |
| B-P2-2 | Marketplace node:test loader failures (3 files) | `AUTOMATED_GATES.json` | Align test runner (vitest vs node:test) |
| B-P2-3 | Prior page crawl false 404s on aliases | Historical `PAGE_CRAWL_SUMMARY.json` | Prefer corrected aliases (#530); keep crawl dictionary updated |

| B-P2-4 | `GET /music/tracks?country=` ignores invalid/unknown countries (returns catalog) | API_BATCH_03 | Decide: global music OK vs enforce country eligibility |
| B-P2-5 | Batch harness marked restaurant Atlantis **403 COUNTRY_DISABLED** as FAIL | API_BATCH_03 | Expected gate — treat as PASS |

| B-P2-6 | Autoparts product search returns **200 empty** without auth (may be intentional public catalog) | API_BATCH_04 | Confirm product intent; else require auth |
| B-P2-7 | Main branch TypeScript baseline debt (duplicate i18n keys, missing lib dist in CI without `typecheck:libs`, referral/autoparts types) | #538 soft-warn | Track via typescript-zero; not a merge blocker for fix PRs |

## P3 — process / observability

| ID | Issue | Fix |
|----|-------|-----|
| B-P3-1 | Audit progress needs persistent multi-session checklist | Keep `PRODUCTION_TEST_MATRIX.csv` as source of truth |
| B-P3-2 | Direct DO Postgres / Wasabi console not accessed | Add read-only ops checks in next session with approved secrets |

## Explicit non-blockers verified this session

- Personalized feed + search-history no longer 500 (live 200).  
- Native wallet balance **403** with real store UAs; web wallet **200**.  
- Web aliases `/favorites`, `/privacy` redirect correctly.  
- Unauthenticated admin/me correctly 401.
