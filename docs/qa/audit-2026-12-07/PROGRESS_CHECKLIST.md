# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Main tip:** `9f115dfe5`  
**Previous verified readiness:** ≈ **55%**  
**Current verified readiness:** ≈ **56%**  
**Remaining:** ≈ **44%**

> Credits only production-verified evidence. `#542` undeployed — not credited.

## P0 — Actions intake

Stuck forever-queued runs still block runners. `#542` renames concurrency groups to `*-v2-*`. **Sammy must cancel:** `47899663881`, `47899775977`, `47900145721`, `47900692534`. Agent cannot cancel (403). **Do not merge #542/#543 until required checks are green.**

## Translate 504 RCA (code fix in #542)

Anthropic-only 503 → App Platform HTML via_upstream. Fix: Gemini `completeChat` + **502 JSON**. See `TRANSLATE_504_RCA.md` (on #542 branch until merge).

## Live prod (unchanged until #542 deploys)

| Endpoint | Status |
|----------|-------:|
| `/users/me`, wallet-monitor, promo/codes, healthz | 200 PASS |
| `/admin/driver-reviews`, `/admin/driver-tips` | 500 |
| translate | HTML 504 |
| Stripe | `pk_live_*` |

## Batches
| Batch | Result |
|-------|--------|
| API 10–11 | 55+50 PASS |
| API 12 | **50 PASS / 0 FAIL** |
| API 13 | **50 PASS / 0 FAIL** |
| Web 05 | 32 PASS |
| Security/country regression | **10/10 PASS** |

## Coverage vs 1222
See `API_COVERAGE_CUMULATIVE.md` — ~408 unique paths probed; ~729 NOT TESTED; multi-role/Stripe-test/native E2E BLOCKED.

## Open PRs
| PR | Gate |
|----|------|
| #542 | MERGEABLE; waiting green CI |
| #543 | docs; waiting green CI |
