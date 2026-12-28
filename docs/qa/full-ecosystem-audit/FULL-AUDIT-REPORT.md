# Flexa Market — Complete Native + Web Functional Audit (Pre-Build)

**Date:** 2026-12-04 (America/New_York)  
**Audit branch:** `cursor/native-web-full-audit-9d45`  
**Parent tip:** `cursor/native-prebuild-hardening-9d45` (#378, CI green)  
**Integration base:** `cursor/signin-layout-inset-9d45` (includes #377)

## Testing platforms (mandatory distinction)

| Platform | Used? | Notes |
| --- | --- | --- |
| **Expo web** `127.0.0.1:8081` | YES | Surrogate for native UI/routes — **not** a real iOS/Android binary |
| **Vite web** `127.0.0.1:5173` | YES | Local web app |
| Production `flexamarket.com` | partial | API/live data only |
| Real iOS device / Simulator | **NO — BLOCKED** | No Mac/Xcode in Cloud Agent |
| Real Android device / Emulator | **NO — BLOCKED** | No SDK/emulator here |
| Staff-authenticated Admin E2E | **NO — BLOCKED** | No authorized staff credentials in this run |
| Two-account Chat E2E | **NO — BLOCKED** | Needs paired test accounts + mic hardware |

Never treat Expo-web screenshots as real native device evidence.

---

## 1) Release branch audit

| Item | Finding |
| --- | --- |
| `main` | Behind native stack (~45 commits vs signin tip) |
| `signin-layout-inset-9d45` | Contains #377; missing web vertical routes vs `main` (**P0**) |
| PR #377 | Merged into signin |
| PR #378 | Open, CI PASS (incl. HT/FR/ES push) — native i18n/mic/wallet hardening |
| Missing from main | Entire signin native stack + #378 |

### Integration plan (preserve corrections)
1. Merge **#378 → signin**  
2. Merge **this audit PR → #378/signin** (web route restore + login path fixes)  
3. Open **signin → main** integration PR so ~45 commits land without dropping intermediates  
4. Only then authorize internal EAS from the integrated tip — **not** from stale `main`

---

## 2) Screen inventory

| Surface | Count |
| --- | --- |
| Native Expo routes (files) | ****239**** |
| Web routes on `main` | **317** |
| Web routes on signin tip **before fix** | **149** (−168 verticals) |
| Web routes **after P0 restore** | **317** |
| Admin native | 17 |
| Admin web | 43 |

---

## 3–14) Module findings (summary)

### Marketplace (Expo-web + Vite)
- Home/search/cart/profile/videos smoke: **PASS** (Expo-web)  
- Auth gates for sell/orders/favorites: **PASS_GATE**  
- Full authenticated checkout/orders/reviews: **BLOCKED** (no buyer test session in this run)

### Wholesale / Restaurant / Beauty / Services / Autoparts
- **P0 fixed:** Web `App.tsx` on signin had dropped 168 routes (whole verticals). Restored routes + page/component trees from `main`. Fixed missing lazy exports (`RestaurantCategoryPage`, etc.).  
- After retest: web hubs `/restaurant` `/beauty` `/services` `/wholesale` `/autoparts` **PASS**  
- Native hubs for same verticals: **PASS** (Expo-web)  
- Add Warehouse / full seller onboarding / payments: **BLOCKED** without auth + deeper click-through  
- Native `/restaurant/add` previously hit dead `/login` (**P0 fixed** → `/auth/login` + `/login` alias)

### Promotional videos / Boost / Music / TV
- Videos + Music + TV load on Expo-web: **PASS**  
- Boost/subscription require auth: **PASS_GATE**  
- Full campaign payment/moderation: **BLOCKED**

### Chat / Mic
- Voice recorder + iOS mic string + Android RECORD_AUDIO already in #378  
- Support chat voice prohibition: **not fully E2E-tested** this run (mark **P1 verify**)  
- Two-account sync: **BLOCKED**

### Driver / Delivery / Admin / Subscriptions
- Driver apply → auth gate: **PASS_GATE**  
- Admin native/web: auth gate only — **BLOCKED** for module completeness (staff accounts required)  
- Native wallet/agents/BNPL: unavailable shells **PASS**

### Security / infra
- No Neon introduced  
- DO/Wasabi/Stripe/Gemini/auth preserved by design  
- Full authZ/rate-limit penetration: **not executed** (out of scope without staff + staging policy)

---

## 15) UI/UX notes
- Web verticals after restore still show some **raw i18n dots** (`beauty.privacyNotice`, `services.privacy…`) → **P2**  
- Native hub EN/HT/FR/ES packs present (782 keys) from #378  

---

## 16) Corrections applied this audit

| ID | Severity | Fix |
| --- | --- | --- |
| WEB-ROUTES-168 | **P0** | Restore 168 missing web routes + supporting pages/libs/components from `main` into signin lineage |
| WEB-LAZY-UNDEF | **P0** | Add 13 missing lazy category/discover bindings (`RestaurantCategoryPage`, …) |
| NATIVE-LOGIN-PATH | **P0** | Replace `/login` → `/auth/login` in Restaurant/Beauty/Autoparts; add `/login` redirect alias |

Retest after fixes: web home + 5 vertical hubs **PASS**; native restaurant/add → auth login **PASS**.

---

## 17) Evidence

- Smoke JSON: `docs/qa/full-ecosystem-audit/SMOKE-RESULTS.json`  
- Retest screenshots: `docs/qa/full-ecosystem-audit/retest-*.png`  
- Artifacts: `/opt/cursor/artifacts/full-audit/`  

Initial smoke before web fix: 65 routes → 37 PASS / 28 FAIL (all web FAIL due to `RestaurantCategoryPage`).

---

## 18) Prioritized backlog

### P0 (release blockers) — status
- [x] Web vertical routes missing on signin tip  
- [x] Undefined web lazy category pages crashing entire SPA  
- [x] Native `/login` dead path for restaurant/auth gates  
- [ ] Real iOS + Android permission/binary validation  
- [ ] Staff admin full module E2E  
- [ ] Authenticated multi-module workflow E2E (checkout, warehouse add, beauty booking, etc.)

### P1
- Support chat must not allow voice (code audit + E2E)  
- Two-account chat voice/photo/video sync  
- Web nested i18n keys still raw in some hubs  
- Driver approval → delivery PIN proof path  

### P2
- Polish remaining humanized translations  
- Empty/error state consistency across verticals  

### P3
- Optional booster media/audiences native parity gaps  

---

## 19) Totals (this run)

| Metric | Count |
| --- | --- |
| Discovered native routes | 239 |
| Discovered web routes (restored) | 317 |
| Smoke tested (Expo-web + Vite hubs) | 65 (+8 retest) |
| Passed (incl. auth/unavailable gates) | 37 → hubs retest 8/8 PASS |
| Failed (pre-fix web) | 28 (resolved for hub crash) |
| Blocked (auth/device/staff/2-account) | Large — see sections above |
| Not fully workflow-tested | Majority of authenticated seller/admin flows |
| Corrected bugs this PR | 3 P0 clusters |

### Tooling
- Mobile: Expo Doctor 18/18, TypeScript PASS, wallet/i18n/permissions tests PASS  
- Web: hub render PASS after restore; full `marketplace` tsc still has pre-existing `api-client-react` dist + residual strictness issues (not introduced solely by this audit)  
- CI #378: PASS  

---

## 20) GO / NO-GO

### Internal testing builds (TestFlight / Play internal): **NO-GO**
Until: #378 + this audit PR merge into the release tip, and an **authorized** EAS internal build is explicitly approved. Real-device mic/camera/gallery/location **must** run on that binary afterward.

### Public production release: **NO-GO**
Requires real iOS + Android evidence, staff admin E2E, authenticated end-to-end module workflows, and owner authorization. Not production-ready based on Cloud Agent evidence alone.

### Merge readiness for code integration: **GO (conditional)**
- **GO** to merge #378 → signin  
- **GO** to merge this audit PR (web route restore + login fixes) onto that tip  
- **GO** later for signin → main integration PR  

**EAS builds:** not generated (awaiting your authorization).
