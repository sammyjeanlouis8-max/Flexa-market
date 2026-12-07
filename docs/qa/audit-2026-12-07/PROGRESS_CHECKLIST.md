# Persistent audit progress checklist

**Baseline commit:** inventory freeze `05dd795`  
**Previous verified readiness:** ≈ **42%**  
**Current verified readiness:** ≈ **48%**  
**Remaining:** ≈ **52%**

Say **NEXT** for post-deploy retests of #533/#534/#536/#537 + Stripe test-mode reads + multi-role secrets + device E2E.

## PR validation (recommend merge — do NOT merge without Sammy authorization)

| PR | Topic | Mergeable | Local/CI validate | Recommend |
|----|-------|-----------|-------------------|-----------|
| #538 | PR validation CI | YES | hard gates: unit/regression + wallet quarantine + read-only API integration PASS; full tsc soft (baseline debt) | merge first |
| #533 | Admin i18n | YES (rebased) | keys PASS locally; prod still raw keys | merge + deploy |
| #534 | `/users/me` 500 | YES | vitest PASS; prod still 500 | merge + deploy |
| #536 | wallet-monitor 500 | YES | vitest PASS; list OK in #536, tx still 500 on prod until deploy | merge + deploy |
| #537 | translate 504 timeout | YES | vitest PASS; prod still 504 | merge + deploy |
| #535 | audit docs | YES | docs | merge anytime |

## Wallet monitor / native
- Admin-only API routes — PASS (401/403 without auth)
- Zero native `wallet-monitor` references — PASS
- `walletApiQuarantine` + `walletRemovalNative` — PASS (2/2)
- Web admin may mention MonCash/FM Card as **admin/web ops**; native store binaries keep consumer Wallet/Balance/Recharge/Transfer/MonCash/FM Card quarantined

## Multi-role secrets — BLOCKED
Only `FLEXA_TEST_SUPERADMIN_*` injected. Missing seller/buyer/driver/support/moderator/provider/restaurant/admin test pairs.

## Completed
| Batch | Result |
|-------|--------|
| Listing publish | PASS |
| Web shell 01 | PASS |
| Web interactive 02 | PASS w/ admin i18n FAIL on prod |
| Web interactive 03 | **15 PASS / 5 FAIL / 1 BLOCKED** (admin i18n undeployed; modules load; music play PASS; native E2E credit 0) |
| API batch 01 | 74/75 |
| API batch 02 | 99/100 |
| API batch 03 | **48 PASS / 4 FAIL** (wallet tx 500, translate×2 504, music country ignore) |
| API batch 04 | **71 PASS / 2 FAIL / 2 BLOCKED** (users/me 500; autoparts search public 200 empty; buyer/driver roles blocked) |
| PR validation workflow | #538 (expanded) |
| Translate timeout fix | #537 (not deployed) |

## Native device E2E
**0 / 263** — see `NATIVE_E2E_PREP.md` (static ≠ device credit)
