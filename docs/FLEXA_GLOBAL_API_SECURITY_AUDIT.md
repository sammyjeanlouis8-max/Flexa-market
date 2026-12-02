# Flexa Market — Global API Security & Compliance Audit

**Branch:** `cursor/flexa-global-api-production-490c`  
**BASE_SHA:** `aed2a6e5aff036775c484cac55afdda2b645ad0d`  
**FINAL_SHA:** `cd7e2ac628a0d601ca50272428f9f7c700c1938f`  
**Date:** 2026-12-01 (America/New_York)  
**Infrastructure preserved:** DigitalOcean App Platform, DigitalOcean PostgreSQL, Wasabi, Stripe, server-side Gemini, existing auth/messaging. **No Neon.**

---

## 1. Executive verdict

Critical Smart Scan country-spoofing and Wasabi key SSRF gaps were **confirmed and corrected**. Native store financial surfaces (wallet balance, FM Card, transfers, cashout, MonCash pay initiation) are now **blocked server-side**. Promotional video automatic impression fraud limits (max 3 / 24h, min 30 min gap) are **enforced in `recordBoostEvent`**.

This branch is **not** authorized for production merge/deploy without explicit owner approval. Full A–Z runtime verification of every endpoint against live staging + device farms remains **incomplete** in this environment.

---

## 2. Smart Scan preliminary patch — validation

| Proposed change | Verdict | Notes |
|---|---|---|
| Require country after `resolveScanCountry` | **APPROVED + applied** | Uses `COUNTRY_REQUIRED`; never defaults to Haiti |
| QR listing country match | **APPROVED + applied** | `countriesMatch(listing.country, country)` |
| QR store country match | **APPROVED + applied** | Same for approved stores |
| Manual route use `resolveScanCountry` | **APPROVED + applied** | Removed `body.country \|\| req.user?.country` spoof path |

**Additional corrections beyond the patch:**
- Migrated photo AI from Anthropic Claude Haiku → Gemini (`analyzeVisualSearchImage` / `suggestProductFromImage`)
- Secure Wasabi object fetch (`smartScanWasabi.ts`) — rejects URLs, `..`, absolute paths, KYC prefixes
- Module-aware results: Marketplace + Auto Parts from real catalog rows
- AI matches remain `verified: false` / `ai_unverified`

---

## 3. Authentication / authorization

| Check | Status |
|---|---|
| JWT / session middleware on protected routes | PASS (existing) |
| Conversation ownership on message send/read/delete | PASS |
| Support chat blocks voice messages | PASS (existing) |
| Delivery exclusive accept (`status='waiting'` gate) | PASS |
| Identity docs private (restaurant/services/driver helpers) | PASS (existing patterns) |
| Exhaustive IDOR red-team of every `:id` route | UNVERIFIED |

---

## 4. Country isolation

| Surface | Status |
|---|---|
| Global search / visual search | PASS (`resolveBuyerCountry`, fail closed) |
| Smart Scan barcode/QR/photo/manual | PASS (this branch) |
| Listings GET by ID | PASS (case-insensitive + guest country required) |
| Autoparts / Beauty / Services / Restaurant detail by ID | PASS (this branch) |
| Wholesale product by ID | PASS (existing warehouse visibility) |
| Authenticated list browse spoof (Beauty/Services/Restaurant) | PASS (profile precedes query) |
| Admin cross-country via explicit permissions | PASS |

---

## 5. Stripe / payments

| Check | Status |
|---|---|
| Webhook signature verification | PASS |
| Webhook event idempotency table | PASS |
| Listing checkout server-side pricing + idempotency key | PASS |
| Native wallet cart checkout blocked | PASS (`NATIVE_WALLET_CHECKOUT_DISABLED`) |
| Mark paid only after verified Stripe confirmation | PASS (existing) |
| Full concurrency stress on all payment paths | UNVERIFIED (needs staging Stripe test mode) |

---

## 6. Store compliance (Apple / Google)

| Surface | Native UA | Status |
|---|---|---|
| Digital goods (subscription, boost, music buy, wallet topup) | Blocked | PASS |
| Wallet balance / history | Blocked (this branch) | PASS |
| FM Card `/flex-card/me`, repay | Blocked | PASS |
| Transfers / P2P / Haiti wallet initiate | Blocked | PASS |
| Cashout / cashout request | Blocked | PASS |
| MonCash pay initiation | Blocked | PASS |
| Physical Stripe checkout | Allowed | PASS |
| Prepaid redeem-card | Allowed (settlement of already-paid value) | PASS |
| Website wallet (non-native UA) | Preserved | PASS |

Historical financial rows remain in PostgreSQL; native apps can no longer call noncompliant surfaces.

---

## 7. Wasabi / AI

| Check | Status |
|---|---|
| Smart Scan wasabiKey SSRF / traversal | PASS |
| Magic-byte image validation before Gemini | PASS |
| Gemini credentials server-side only | PASS |
| AI suggestions never claim authenticity | PASS |
| Full upload ACL audit every module | UNVERIFIED |

---

## 8. Video Boost impressions

| Rule | Status |
|---|---|
| Max 3 automatic impressions / viewer / 24h | PASS (`assertAutomaticImpressionAllowed`) |
| Min 30 minutes between repeats | PASS |
| Atomic with analytics insert + counter bump | PASS |
| Anonymous without viewerKey | PARTIAL (hourly/slot dedupe only) |

---

## 9. Remaining blockers

1. No live staging DB / Stripe test keys in this cloud agent for end-to-end payment concurrency proof.
2. No Android SDK / iOS Simulator — device screenshots **BLOCKED**.
3. ~21 pre-existing test files fail without `DATABASE_URL`/`SESSION_SECRET` or due to outdated UI smoke assertions (not introduced by this branch’s security edits).
4. External barcode providers remain env-gated stubs.
5. Full OpenAPI regeneration / client sync not performed.
6. Exhaustive module booking PIN / Beauty double-booking concurrency stress needs staging.

---

## 10. Classification legend used in inventory

- **PASS** — code review + targeted tests confirm control
- **FAIL** — defect confirmed (none left unfixed for P0 Smart Scan / native finance in this branch)
- **BLOCKED** — cannot verify in this environment
- **UNVERIFIED** — not fully exercised; no contrary evidence
