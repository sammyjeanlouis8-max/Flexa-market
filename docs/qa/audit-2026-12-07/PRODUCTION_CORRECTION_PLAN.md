# Production Correction Plan — post audit `05dd795`

Ordered by blocker severity. **No business-logic changes applied during the audit.** Effort is engineering-hours bands (not calendar schedules).

## Immediate (P0) — before any GO claim

| # | Action | Effort | Depends on |
|---|--------|-------:|------------|
| 1 | Inject remaining `FLEXA_TEST_*` role secrets into Cloud Agent env | 1–2 h | Sammy / secrets |
| 2 | Complete ASC Privacy + Play Data Safety forms | 2–4 h human | Sammy console |
| 3 | Device E2E pack: OTA apply, wallet blocked UI, Stripe PaymentSheet physical SKU, chat Report/Block, camera/gallery | 8–16 h | Hardware + builds |
| 4 | Sell happy-path (market-core single-image): **EXECUTED PASS** — multi-image/video + seller-role still open | 2–4 h remaining | Seller secret for non-admin path |

## Next (P1)

| # | Action | Effort |
|---|--------|-------:|
| 5 | Expand live API contract suite to ≥200 of 1222 endpoints across authz roles | 16–24 h |
| 6 | Stripe test-mode checkout + webhook idempotency fixtures | 8–12 h |
| 7 | Fix iOS Live Activity widget EAS credentials (interactive) then preview-testflight binary | 2–4 h + build wait |
| 8 | Vertical module smoke packs (Wholesale, Restaurant, Beauty, Services, Autoparts, Delivery) | 20–30 h |

## Polish (P2)

| # | Action | Effort |
|---|--------|-------:|
| 9 | Fix admin i18n keys (`admin.tabAppeals`, `adminNav.homeBanners`) | 1 h |
| 10 | Align marketplace `node:test` vs vitest loaders | 2–3 h |
| 11 | Keep crawl dictionaries synced with alias redirects | 1–2 h |

## Resume protocol

1. Treat `PRODUCTION_TEST_MATRIX.csv` as the frozen checklist.  
2. Do not re-open PASSED rows without regression signal.  
3. Prefer appending evidence under `/opt/cursor/artifacts/prod-audit-YYYY-MM-DD/`.  
4. Recompute weighted score only after matrix updates; never inflate by dropping NOT_TESTED rows.

## GO criteria (minimum)

- P0 rows closed with evidence  
- API live coverage ≥15% of inventory **or** critical-path contract suite green for all modules  
- Stripe test checkout + refunds dry-run recorded  
- Multi-role authz spot-checks PASS  
- Store questionnaires filed + device screenshots attached  
- No open P0 security/financial defects
