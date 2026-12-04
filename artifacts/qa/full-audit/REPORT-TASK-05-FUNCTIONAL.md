# Task 5 — Functional testing / website parity

## Website (real Chrome headless screenshots)
Evidence under `artifacts/qa/full-audit/screenshots/web/` and `/opt/cursor/artifacts/web-parity/`:
1. Home — OK
2. Search (USA listings visible) — OK
3. Cart empty state — OK
4. Login — OK
5. Restaurant module web — OK (empty near-you)
6. Wallet URL — redirected to Sign In (auth wall)
7. Wholesale — **403 Forbidden** (nginx) in this pass
8. Autoparts/beauty/services — captured; review individually

## Native app
- No iOS Simulator / Android emulator on this Linux agent for install-time screenshots of the new APK yet
- Metro export validates JS graph compiles for all integrated screens
- Prior Android gallery exists under `artifacts/qa/parity84/` and `/opt/cursor/artifacts/` from earlier builds — **not** claimed as proof of `f48403df0141777bead90ad0cbd6e8e92e90cb05`

## API smoke (unauthenticated)
- `/listings?country=HT` → 200 empty
- `/listings/152` → 400 COUNTRY_REQUIRED (expected without country)
- `/listings/152?country=HT` → 404 (id absent)
- `/restaurants`, `/beauty/businesses`, `/autoparts/stores` → 200 with COUNTRY_REQUIRED payload
- `/wholesale/products` → 400
