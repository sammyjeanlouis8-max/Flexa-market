# Flexa Market — Native App Store / Google Play Compliance Checklist

**Updated:** 2026-12-07 (America/New_York)  
**Branch:** `cursor/store-ready-100-9bb2`  
**Sources:** [Apple App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/), [Google Play Developer Program Policies](https://play.google.com/about/developer-content-policy/)  
**Constraint:** No new binary / OTA / store submit without Sammy approval. DigitalOcean Postgres only (no Neon).

## How to read status

| Status | Meaning |
|--------|---------|
| **PASS** | Code + automated tests (and/or prior merged compliance PRs) support store-safe behavior |
| **FAIL** | Confirmed violation or high-risk surface still present in native binary |
| **UNVERIFIED** | Needs App Store Connect / Play Console / device review evidence |

Never claim **100% compliance** without device review + console questionnaires completed.

---

## Batch log

| Batch | Scope | Corrections |
|-------|--------|-------------|
| **1** | Wallet/fintech residual + chat UGC + web-steer | Loans/credit-score → `/orders` redirects; chat Report/Block; website no `flexamarket.com` browser; deep-link maps; `storeComplianceGaps.test.js` |
| **2** | MonCash WebView + UGC parity + admin wallet tiles | Digicel MonCash → `blocked`; wholesale/beauty/restaurant/services Report+Block; hide MonCash/FM Card/transactions admin tiles |
| **3** | Delivery copy, promo videos block, privacy/ATT | Remove false “FM Escrow” claim; promo videos Block seller; assert privacy/delete + no ATT SDK |
| **4** | Admin deep-link quarantine + copy cleanup | Block wallet/loan/agent admin modules; strip MonCash/cashout from rates; CalcAI/wholesale terms copy |
| **5** | Web-steer / UGC / plans | Stripe Connect instead of website settings; shop/jobs/TV report; paid wholesale plans blocked; admin-hub-OLD redirect |
| **6** | Delivery + Auto Parts store UGC | Delivery report driver/seller; Autoparts store Report/Block; music purchase still blocked |
| **7** | Wholesale store + promo comments + inventory | Wholesale store Report/Block; promo comment report; full 260-screen inventory |
| **8** | Music artist block | Typed `artist_user_id` + Block artist using track/engagement id |
| **9** | Comment UGC + terms copy | Core/promo comment Block; wholesale terms no website-wallet steer |
| **10** | Music comment block | Report + Block on now-playing music comments (`user_id`) |
| **11** | Beauty review report | Report action on published beauty business reviews |
| **12** | Admin defense + playlist UGC + review notes | AdminActionList blocks fintech kinds; playlist Report/Block; ASC notes draft |
| **13** | PDP + seller-center reviews + guidelines | Seller review Report/Block on PDP; center review Report; guidelines Block section |
| **14** | Beauty/wholesale center reviews + delete copy | Report on beauty/wholesale seller reviews; delete-account promo wording |
| **15** | Music upload rights attestation | Required checkbox before track upload (ownership/license) |
| **16** | Code-side closure | Commission-promo copy; declare CODE_SIDE complete pending console/device |
| **17** | Store-ready production hardening | `search_history` migration; personalized/search-history fail-open; softer `/auth/me` rate limit; web alias redirects |

---

## Cross-cutting controls (platform)

| Control | Apple / Google | Status | Evidence |
|---------|----------------|--------|----------|
| Native Wallet / MonCash / FM Card / BNPL / Agents UI | Apple 3.1.1 / Play Payments | **PASS** | Removed routes; `nativePath` → `/orders`; `walletApi` quarantine; PRs #390/#463/#504 |
| Server digital-purchase guard (native UA) | Apple 3.1.1 / Play Billing | **PASS** | `androidDigitalPurchaseGuard.ts`; `docs/FLEXA_GLOBAL_API_STORE_COMPLIANCE.md` |
| Boost / subscription / music buy CTAs | Apple 3.1.1 | **PASS** | Blocked in-app; no IAP IDs; tests |
| Stripe for physical goods / on-site services | Apple 3.1.3(b) / Play | **PASS** (policy stance) | PaymentSheet + hosted; **UNVERIFIED** reviewer classification of edge SKUs |
| Account deletion | Apple 5.1.1(v) | **PASS** | `delete-account.tsx`; Privacy / Security / Profile |
| Privacy / Terms / EULA in-app | Apple 5.1 / Play | **PASS** | `legal/[slug].tsx`; `settings/privacy.tsx` |
| Register 18+ | Apple 1.2 / Play | **PASS** | `RegisterScreen.tsx` test |
| ATT / tracking | Apple ATT | **PASS** (N/A) | No ATT SDK / no `NSUserTrackingUsageDescription` — **UNVERIFIED** if future ads SDK added |
| Permissions copy (camera/mic/photos/location) | Apple 5.1.1 / Play | **PASS** (strings) | `app.json` infoPlist — **UNVERIFIED** runtime prompt UX on device |
| Play Data Safety / ASC Privacy Nutrition | Console forms | **UNVERIFIED** | Needs console access |
| Target SDK / iOS deploy | Platform reqs | **PASS** (config) | Android `targetSdkVersion` 36; iOS 15.1 — **UNVERIFIED** on signed AAB/IPA |

---

## Module matrix (Batch 1 summary)

### Flexa Market (core)

| Screen / area | Path | Risk | Status | Notes |
|---------------|------|------|--------|-------|
| Home / Search / Cart / Checkout | `(tabs)/*`, `checkout*`, `stripe-checkout` | MEDIUM | **PASS** / **UNVERIFIED** device | Physical Stripe allowed; wallet cart blocked |
| PDP report/block | `PremiumListingDetail.tsx` | CRITICAL if missing | **PASS** | Tests assert report/block |
| Sell / listings / boost | `sell*`, `boost*`, `my-boosts` | CRITICAL IAP | **PASS** | Digital pay blocked |
| Inbox / Chat | `(tabs)/inbox`, `chat/[id]` | HIGH UGC | **PASS** (Batch 1) | Report/Block via header menu |
| Website shell | `website.tsx` | CRITICAL web-steer | **PASS** (Batch 1) | No browser to flexamarket.com; Home CTA |
| Loans / credit score | `loans.tsx`, `credit-score.tsx` | CRITICAL fintech | **PASS** (Batch 1) | Redirect `/orders` |
| Wallet deep links | `nativePath.ts` | CRITICAL | **PASS** | Map to `/orders` |

### Flexa Wholesale

| Area | Status | Notes |
|------|--------|-------|
| Catalog / RFQ / chat | **PASS** (prior) / **UNVERIFIED** device | Chat-first B2B; Stripe quotation paths — review as physical goods |
| Admin | **UNVERIFIED** | Staff-gated; still in binary |

### Flexa Restaurant / Séduire Beauty / Flexa Services / Auto Parts

| Area | Status | Notes |
|------|--------|-------|
| Bookings / menus / parts (physical or on-site) | **PASS** stance / **UNVERIFIED** device | Stripe PaymentSheet used |
| Services digital remote SKUs | **PASS** blocked (doc) / **UNVERIFIED** all call sites | `FLEXA_SERVICES_STORE_COMPLIANCE_REPORT.md` |
| Identity docs | **PASS** stance | Private pipelines; **UNVERIFIED** Data Safety form |

### Flexa Music / TV / Promo videos

| Area | Status | Notes |
|------|--------|-------|
| Track purchase | **PASS** | Unavailable in app |
| Copyright / licensing | **UNVERIFIED** | Needs rights attestation for store review |
| Promo video boost pay | **PASS** | Unavailable in app |
| Report on music/video | **PASS** | now-playing / videos report |

### Messaging / Delivery / Account / Admin

| Area | Status | Notes |
|------|--------|-------|
| Chat report/block | **PASS** (Batch 1) | |
| Delivery / driver | **PASS** stance / **UNVERIFIED** device | Physical delivery |
| Delete account / privacy | **PASS** | |
| Flexa Control admin | **MEDIUM** residual | Same binary; API-gated — declare in review notes |

---

## Issue register (Batch 1)

### Fixed — Batch 1

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C1 | `loans.tsx`, `credit-score.tsx` | Apple 3.2.1 / Play Financial | CRITICAL | Full lending UI in consumer app | Redirect → `/orders` | storeComplianceGaps |
| C2 | `nativePath.ts` | same | CRITICAL | Deep links still opened fintech | Map `/loans`, `/credit-score`, `/credit` → `/orders` | storeComplianceGaps |
| C3 | `chat/[id].tsx`, `ChatHeader.tsx` | Apple 1.2 / Play UGC | HIGH | No in-thread report/block | Header menu Report/Block via `engagementApi` | storeComplianceGaps |
| C4 | `website.tsx` | Apple 3.1.1 steer-to-web | CRITICAL | Opened full website (wallet on web) | Native Home only; no `openBrowserAsync` | storeComplianceGaps |

### Fixed — Batch 2

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C5 | `webviewPolicy.ts`, `SafeWebView.tsx`, `App.tsx` | Apple 3.1.1 / Play Payments | CRITICAL | Digicel MonCash allowed in WebView | Classify MonCash as `blocked`; remove allow paths | webviewPolicy + storeComplianceGaps |
| C6 | Wholesale / Beauty / Restaurant / Services PDPs | Apple 1.2 / Play UGC | HIGH | Missing report/block on vertical PDPs | Report + Block via `engagementApi` | storeComplianceGaps |
| C7 | `adminModules` flex-card / moncash / transactions | Apple 3.1.1 surface | MEDIUM | Wallet admin tiles in store binary | `hideInStoreBinary` + filter in Command Center / More | storeComplianceGaps |

### Fixed — Batch 3

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C8 | `delivery-tracking.tsx` | Apple 2.3 Accurate / misleading claims | MEDIUM | “FM Escrow System” + wallet icon | Accurate delivery trust copy; `cash-outline` | storeComplianceGaps |
| C9 | `videos.tsx` | Apple 1.2 UGC | HIGH | Report without Block | Add Block seller menu + `blockUser` | storeComplianceGaps |
| C10 | Privacy / ATT | Apple 5.1.1 / ATT | LOW–MED | Need evidence of delete path + no ATT | Assert privacy→delete + no ATT SDK (N/A) | storeComplianceGaps |

### Fixed — Batch 4

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C11 | `admin/[module].tsx` + modules | Apple 3.1.1 / 3.2.1 | HIGH | Deep link still opened wallet/loan/agent admin | Store-blocked gate + hideInStoreBinary on loans/agents | storeComplianceGaps |
| C12 | Admin rates | Apple 3.1.1 | MEDIUM | MonCash # + cashout rates shown | FX-only rows | storeComplianceGaps |
| C13 | `calculator.tsx` | Apple 3.1.1 messaging | LOW | Welcome promoted BNPL/transfers | Store-safe CalcAI copy | storeComplianceGaps |
| C14 | `+not-found.tsx` | Apple 3.1.1 | MEDIUM | Incomplete fintech bounce list | Expand moncash/bnpl/loans/agents redirects | storeComplianceGaps |
| C15 | `wholesale/terms.tsx` | Accurate disclosure | LOW | FM Card debit wording | Native Stripe + web-only wallet note | — |

### Fixed — Batch 5

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C16 | Beauty / Services / Wholesale seller settings | Apple 3.1.1 web-steer | HIGH | Opened flexamarket.com settings (wallet risk) | Stripe Connect onboard/dashboard only; beauty KYC → `/kyc` | storeComplianceGaps |
| C17 | `shop/[id].tsx` | Apple 1.2 UGC | HIGH | No report/block | Report + Block | storeComplianceGaps |
| C18 | `jobs.tsx` | Apple 1.2 UGC | HIGH | No report/block on job posts | Rapòte + Bloke | storeComplianceGaps |
| C19 | `tv.tsx` | Apple 1.2 | MEDIUM | No report on programs | Flag → reportContent | storeComplianceGaps |
| C20 | `wholesale/seller/plans.tsx` | Apple 3.1.1 | HIGH | Paid plan selectable without IAP | Growth/Pro blocked | storeComplianceGaps |
| C21 | `admin-hub-OLD.tsx` | Apple 3.1.1 | MEDIUM | Legacy hub linked website admin | Redirect → `/admin` | storeComplianceGaps |

### Fixed — Batch 6

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C22 | `delivery-tracking.tsx` | Apple 1.2 UGC | HIGH | No report on live delivery parties | Report driver + report/block seller | storeComplianceGaps |
| C23 | `autoparts/[id].tsx` | Apple 1.2 UGC | HIGH | Store PDP lacked report/block | Report + Block owner | storeComplianceGaps |
| C24 | Music now-playing purchase | Apple 3.1.1 | HIGH (regression check) | Digital music pay | Remains unavailable; no browser steer | storeComplianceGaps |

### Module coverage snapshot (code audit)

| Module | Fintech / pay | UGC report/block | Status |
|--------|---------------|------------------|--------|
| Market core | Stripe physical; wallet gone | PDP + shop + chat | **PASS** / device **UNVERIFIED** |
| Wholesale | Stripe quotes; paid plans blocked | Product + chat | **PASS** / device **UNVERIFIED** |
| Restaurant / Beauty / Services | Stripe bookings; digital services blocked | Business PDPs | **PASS** / device **UNVERIFIED** |
| Auto Parts | Stripe goods | Product + store | **PASS** / device **UNVERIFIED** |
| Music | Buy blocked | Track report + artist block | **PASS** / device **UNVERIFIED** |
| TV / Promo videos | Boost pay blocked | Report (+ block on videos) | **PASS** / device **UNVERIFIED** |
| Messaging | — | Chat report/block | **PASS** / device **UNVERIFIED** |
| Delivery | No wallet/escrow claims | Report driver/seller | **PASS** / device **UNVERIFIED** |
| Account / Settings | Delete + privacy | — | **PASS** / console **UNVERIFIED** |
| Admin | Wallet/loan/agent hidden | — | **PASS** stance / residual staff UI |

### Fixed — Batch 7

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C25 | `wholesale/stores/[id].tsx` | Apple 1.2 UGC | HIGH | Storefront lacked report/block | Report + Block | storeComplianceGaps |
| C26 | `PromoVideoCommentsSheet.tsx` | Apple 1.2 UGC | HIGH | Comments lacked report | Report on others’ comments | storeComplianceGaps |
| C27 | `NATIVE_SCREEN_INVENTORY.md` | Process | — | Incomplete screen coverage tracking | 260-route inventory (device still UNVERIFIED) | storeComplianceGaps |

### Fixed — Batch 8

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C28 | `musicApi.ts` + `now-playing.tsx` | Apple 1.2 UGC | MEDIUM | Artist block needed `artist_user_id` | Type field + Block artist (track/engagement) | storeComplianceGaps |

### Fixed — Batch 9

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C29 | `CoreCommentsSheet.tsx` | Apple 1.2 UGC | HIGH | Report without Block on listing comments | Report + Block user in comment menu | storeComplianceGaps |
| C30 | `PromoVideoCommentsSheet.tsx` | Apple 1.2 UGC | HIGH | Report without Block on promo comments | Block user action | storeComplianceGaps |
| C31 | `wholesale/terms.tsx` | Apple 3.1.1 steer | MEDIUM | Terms mentioned website Wallet/FM Card | Store-safe: wallet/MonCash/FM Card unavailable | storeComplianceGaps |

### Fixed — Batch 10

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C32 | `music/now-playing.tsx` comments | Apple 1.2 UGC | HIGH | Music comments had Report only | Block commenter via `user_id` | storeComplianceGaps |

### Fixed — Batch 11

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C33 | `beauty/[id].tsx` reviews | Apple 1.2 UGC | HIGH | Published reviews had no report | Report review via `engagementApi` | storeComplianceGaps |

### Fixed — Batch 12

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C34 | `AdminActionList.tsx` | Apple 3.1.1 fintech | HIGH | Fintech kinds still coded in shared admin list | Hard refuse flex-card/transactions/loans/agents + no API fetch | storeComplianceGaps |
| C35 | `music/playlist/[id].tsx` | Apple 1.2 UGC | HIGH | Public playlists lacked report/block | Report playlist + Block owner | storeComplianceGaps |
| C36 | `APP_STORE_REVIEW_NOTES_DRAFT.md` | Process | — | No paste-ready review notes | Draft notes for ASC/Play (demo + rights TBD) | storeComplianceGaps |

### Fixed — Batch 13

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C37 | `PremiumListingDetail.tsx` reviews | Apple 1.2 UGC | HIGH | Seller reviews had no report/block | Report + Block reviewer | storeComplianceGaps |
| C38 | Services + Autoparts center reviews | Apple 1.2 UGC | MEDIUM | Seller inbox lacked report | Report review | storeComplianceGaps |
| C39 | `legalContent.ts` community guidelines | Apple 1.2 | MEDIUM | Guidelines omitted Block | Report/Block + Blocking section | storeComplianceGaps |

### Fixed — Batch 14

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C40 | `beauty/center-reviews.tsx` | Apple 1.2 UGC | MEDIUM | Seller inbox lacked report | Report review | storeComplianceGaps |
| C41 | `wholesale/seller/reviews.tsx` | Apple 1.2 UGC | MEDIUM | Seller inbox lacked report | Report review | storeComplianceGaps |
| C42 | `delete-account.tsx` | Apple 3.1.1 copy | LOW | “Promo balances” wallet-like phrasing | Promo credits wording | storeComplianceGaps |

### Fixed — Batch 15

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C43 | `music/upload.tsx` | Apple Music / UGC rights | HIGH | No uploader rights attestation | Required ownership/license checkbox gates upload | storeComplianceGaps |

### Fixed — Batch 16

| ID | Screen / file | Policy | Risk | Root cause | Correction | Tests |
|----|---------------|--------|------|------------|------------|-------|
| C44 | `commission-promo.tsx` | Apple 3.1.1 copy | LOW | Withdraw alert mentioned “wallet balance” | Digital-goods/payouts policy wording | storeComplianceGaps |
| C45 | Checklist status | Process | — | Need clear code-vs-console split | **CODE_SIDE_COMPLETE** declared below | storeComplianceGaps |

### Code-side status

**CODE_SIDE_COMPLETE** for P0 static/native compliance gaps covered by Batches 1–17 (wallet/fintech removal, UGC report/block matrix, MonCash WebView block, digital-pay blocks, music rights attest, review notes draft, production For You / session hydrate hardening, web alias redirects).  

**Code / submit prep:** ready for Sammy’s ASC + Play console steps after this PR deploys (merge → DO).  

**Not** claiming 100% store submission: O1–O3 / O8–O9 remain **UNVERIFIED** until Sammy completes console forms + device evidence.

### Open / UNVERIFIED (needs Sammy / device / console)

| ID | Issue | Risk | Status |
|----|-------|------|--------|
| O1 | ASC App Privacy + Play Data Safety questionnaires | CRITICAL for submit | **UNVERIFIED** |
| O2 | Music copyright / content rights answers | HIGH | In-app attestation shipped; console answers still **UNVERIFIED** |
| O3 | Device E2E: permissions, PaymentSheet, chat report | HIGH | **UNVERIFIED** |
| O4 | Remaining non-fintech admin tooling still in consumer binary (API-gated) | MEDIUM | Open — staff app later; fintech kinds hard-blocked |
| O6 | IAP implementation for boost/subs (if product requires paid digital in-app) | HIGH product | Blocked by design until IAP project |
| O8 | Screenshot evidence per screen | — | Pending device / approval for builds |
| O9 | Full 260-screen matrix with device evidence | — | Inventory exists; device PASS pending |

---

## Automated evidence (Batches 1–16)

```text
node --test artifacts/mobile/tests/storeComplianceGaps.test.js
→ 53 pass / 0 fail (Batches 1–16)

Screen inventory: `docs/compliance/NATIVE_SCREEN_INVENTORY.md` (260 routes; device UNVERIFIED).

node --experimental-strip-types --test artifacts/mobile/tests/webviewPolicy.test.ts
→ 4 pass / 0 fail (MonCash hosts blocked)
```

Related: `walletRemovalNative.test.js`, `walletApiQuarantine.test.js`, `androidDigitalPurchaseGuard.test.ts` (prior merges).

## Explicit non-actions

- No EAS build / TestFlight / Play upload  
- No OTA publish  
- No Neon  
- No production DB mutation  
EOF
