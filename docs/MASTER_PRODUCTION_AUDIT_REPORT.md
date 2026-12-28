# Flexa Market — Master Production Audit & Correction Report

**Branch:** `cursor/master-production-audit-f567`  
**Base:** `main` @ `7fd294a6`  
**Date:** 2026-12-01 (America/New_York)  
**Scope:** Preserve DigitalOcean App Platform + PostgreSQL (`flexa-market-db`) + Wasabi + Stripe + Gemini + existing auth. No Neon/Firebase/Supabase.

---

## 1. Executive verdict

Critical P0 defects around **native wallet checkout**, **country spoofing in visual/search APIs**, **global search missing Auto Parts tables**, and **Beauty/Services messaging “Deleted listing”** were confirmed and corrected on this branch.

The ecosystem is **not** marked production-ready: remaining P1/P2 items (native PaymentSheet, full E2E device validation, store credentials for APK/AAB/iOS builds, deeper mock-data sweep, and full localization) must still be closed before release authorization.

---

## 2. Confirmed defects (classified)

### P0 — corrected

| ID | Defect | Correction |
|----|--------|------------|
| P0-1 | Native `/checkout` used Flexa Wallet / Card FM (`paymentMethod: "wallet"`) | Stripe-only native checkout; wallet UI/API removed from native cart path |
| P0-2 | Native drawer / deep links reintroduced wallet | Drawer wallet entry + promo chip removed; `/wallet` stub; notifications → `/orders` |
| P0-3 | Server allowed native UA to call wallet cart checkout | `POST /cart/checkout` rejects store native UAs (`NATIVE_WALLET_CHECKOUT_DISABLED`) |
| P0-4 | Visual search preferred body/query country over account | Uses `resolveBuyerCountry`; fails closed with `COUNTRY_REQUIRED` |
| P0-5 | Global search classified market listings as Auto Parts; never queried `autoparts_*` | Separate `searchAutoParts` on `autoparts_listings` + approved stores; route `/autoparts/product/:id` |
| P0-6 | Global search failed open when country null | Fail closed for non-admin |
| P0-7 | Beauty/Services inbox titled “Deleted listing” | Joins beauty/services tables; exact source labels |
| P0-8 | Soft-deleted messages inflated unread | Unread queries exclude `is_deleted` |

### P1 — corrected or partially corrected

| ID | Defect | Status |
|----|--------|--------|
| P1-1 | CreateListing `description` required in OpenAPI/Zod | Optional (empty string OK) |
| P1-2 | Native Sell missing product-description Gemini assist | Added Suggest description + safer Scan apply |
| P1-3 | Services global search used `status=active` + wrong route | `approved` + `/services/:id` |
| P1-4 | Beauty/services canonical routes wrong | `/beauty/:id`, `/services/:id` |
| P1-5 | Smart Scan / Autoparts / Digital Services country spoof | Locked via `resolveBuyerCountry` |
| P1-6 | Seller Center nav stubs pointing everything to `/sales` | Pointed to real routes (`/my-drafts`, `/settings/analytics`, …) |
| P1-7 | Search analytics incomplete for Super Admin | Extended aggregations (module, source, trends) |
| P1-8 | Web Messages hid wholesale/source rows | Source-aware `hasProduct` gating |

### P2 / P3 — remaining

| ID | Item | Notes |
|----|------|-------|
| P2-1 | Native Stripe PaymentSheet | Not implemented; hosted Checkout via system browser used |
| P2-2 | Multi-item single Stripe session | Sequential one-item Stripe sessions (remaining stay in cart) |
| P2-3 | Auto Parts → unified messaging conversations | Still primarily part-requests; labels ready |
| P2-4 | Full production mock-data repository sweep | Partial; Seller Center stubs fixed; broader audit continues |
| P2-5 | Mobile tab search still market-listings only | Web uses `/api/search/global`; native needs wiring |
| P2-6 | Full EN/FR/HT/ES localization pass | Partial (push language restored; many hardcodes remain) |
| P2-7 | Store APK/AAB/iOS artifacts | Credentials not available in this run |
| P3-1 | Orphan MonCash i18n / unused SafeWebView | Latent; not linked from production screens |
| P3-2 | OpenAPI Conversation schema lag | Runtime returns extra fields; spec not fully regenerated |

---

## 3. Infrastructure preservation

| Component | Action |
|-----------|--------|
| DigitalOcean App Platform | Unchanged |
| DigitalOcean PostgreSQL `flexa-market-db` | Unchanged; no destructive migrations executed |
| Wasabi | Unchanged |
| Auth / RBAC | Unchanged (country locks reuse profile country) |
| Stripe | Preserved; native physical checkout uses existing `/stripe/checkout` |
| Gemini | Server-side only; visual search + sell assist preserved |
| Messaging / notifications | Single conversations table extended, not duplicated |

**No** Neon, Firebase, Supabase, or alternate DB introduced.

---

## 4. Stripe validation report

| Check | Result |
|-------|--------|
| Native physical checkout | Hosted Stripe Checkout session via `POST /stripe/checkout` |
| Server-side pricing | Existing quote + commission path unchanged |
| Client “payment success” trust | Orders remain pending until Stripe webhook / session verify |
| Native wallet cart | Blocked client + server |
| Website wallet cart | Preserved (non-native) |
| PaymentSheet | Not present (`@stripe/stripe-react-native` absent) |
| Digital goods in store apps | Still blocked by `androidDigitalPurchaseGuard` |
| Inventory / idempotency | Existing Stripe listing checkout idempotency keys preserved |

**Policy note:** Digital purchases, subscriptions, and boosts remain subject to Apple/Google IAP rules. This branch does not use website links to circumvent store payment requirements for digital goods.

---

## 5. Gemini validation report

| Check | Result |
|-------|--------|
| `GEMINI_API_KEY` client exposure | Not introduced; server routes only |
| Visual search | Keywords → live DB listings; no invented products |
| Add Product (web) | Existing scan + description |
| Add Product (native) | Scan + new Suggest description; edit/reject/apply |
| Unavailable AI | Manual publish remains allowed |
| Authenticity claims | Not asserted from photos |

---

## 6. Search validation report

| Module | Queried table(s) | Canonical route |
|--------|------------------|-----------------|
| Flexa Market | `listings` | `/listings/:id` |
| Auto Parts | `autoparts_listings` + stores (+ catalog) | `/autoparts/product/:id` |
| Wholesale | `wholesale_products` | `/wholesale/products/:id` |
| Local Services | `services_businesses` (`approved`) | `/services/:id` |
| Digital Services | `digital_service_listings` | `/services/digital/:id` |
| Restaurant | `restaurants` | `/restaurant/:id` |
| Séduire Beauty | `beauty_businesses` | `/beauty/:id` |

Country: authenticated buyers locked to profile country; guests must select; Super Admin may browse all.

---

## 7. Messaging validation report

| Check | Result |
|-------|--------|
| Single conversations infrastructure | Preserved |
| Labels | Exact EN: From Flexa Wholesale / Auto Parts / Flexa Services / Séduire Beauty / Flexa Restaurant / Digital Services |
| Marketplace | No unnecessary source label |
| Beauty/Services | No longer “Deleted listing” |
| Unread | Soft-deleted excluded |
| Push language | Uses recipient preferred language again |

---

## 8. Security validation report

| Area | Result |
|------|--------|
| Country spoof via query/body (visual, global, smart-scan, autoparts, digital) | Mitigated |
| Native wallet checkout | Mitigated |
| Secrets in mobile bundle | No new secrets; Gemini remains server-side |
| BOLA/RBAC full red-team | Not exhaustively re-tested in this run — existing auth middlewares preserved |
| SQL injection | Parameterized drizzle/sql templates retained |

---

## 9. App Store / Google Play compliance report

| Requirement | Status |
|-------------|--------|
| Substantial native value | Cart, Stripe checkout, sell, messaging native surfaces preserved |
| Physical goods Stripe | Compliant path |
| Digital goods | Guard blocks initiation in store apps |
| Account deletion / privacy | Existing flows preserved (not re-audited end-to-end here) |
| No misleading unfinished wallet checkout | Wallet checkout removed from native |
| Approval guarantee | **None** — remaining risks documented |

**Remaining policy risks:** PaymentSheet absence (hosted browser), sequential multi-item Stripe UX, incomplete localization, Auto Parts messaging parity, and store credential builds.

---

## 10. Tests executed (this run)

| Suite | Result |
|-------|--------|
| `artifacts/mobile/tests/nativeCartCheckout.test.js` | **Passed** (7/7) |
| `conversationSourceLabels.test.ts` | **Passed** |
| `nativeWalletCheckoutGuard.test.ts` | **Passed** |
| `androidDigitalPurchaseGuard.test.ts` | **Passed** |
| `listingImageContract.test.ts` | **Passed** |
| Full `pnpm test` api-server | **Not claimed green** — pre-existing failures outside this change set (19 files) |
| Android/iOS device E2E | **Not executed** (no device farm / store credentials) |
| Stripe live/test webhook E2E | **Not executed** in this environment |
| APK/AAB/iOS builds | **Not produced** |

---

## 11. Modified files (primary)

- `artifacts/mobile/app/checkout.tsx`
- `artifacts/mobile/app/checkout-success.tsx`
- `artifacts/mobile/app/wallet.tsx`
- `artifacts/mobile/app/(tabs)/cart.tsx`
- `artifacts/mobile/app/(tabs)/sell.tsx`
- `artifacts/mobile/lib/checkoutApi.ts`
- `artifacts/mobile/lib/notificationDeepLink.ts`
- `artifacts/mobile/components/shell/AppDrawer.tsx`
- `artifacts/mobile/tests/nativeCartCheckout.test.js`
- `artifacts/api-server/src/routes/transactions.ts`
- `artifacts/api-server/src/routes/visual-search.ts`
- `artifacts/api-server/src/routes/global-search.ts`
- `artifacts/api-server/src/routes/messages.ts`
- `artifacts/api-server/src/routes/smartScan.ts`
- `artifacts/api-server/src/routes/autoparts.ts`
- `artifacts/api-server/src/routes/digitalServices.ts`
- `artifacts/api-server/src/routes/listings.ts`
- `artifacts/api-server/src/routes/adminAiControl.ts`
- `artifacts/api-server/src/lib/conversationSourceLabels.ts`
- `artifacts/api-server/src/tests/conversationSourceLabels.test.ts`
- `artifacts/api-server/src/tests/nativeWalletCheckoutGuard.test.ts`
- `artifacts/marketplace/src/pages/Messages.tsx`
- `artifacts/marketplace/src/components/seller/SellerCenterShell.tsx`
- `artifacts/marketplace/src/lib/sellValidation.ts`
- `lib/api-spec/openapi.yaml`
- `lib/api-zod/src/generated/api.ts`
- `lib/api-zod/src/generated/types/createListingBody.ts`
- `docs/MASTER_PRODUCTION_AUDIT_REPORT.md`

**Database migrations:** None applied. Schema already supported beauty/services conversation FKs and optional empty descriptions.

**API contract changes:**
- `CreateListingBody.description` optional
- Conversations list may include `sourceLabel`, `beautyBusinessId`, `servicesBusinessId`
- `POST /cart/checkout` → `403 NATIVE_WALLET_CHECKOUT_DISABLED` for store native UAs
- Visual/global search → `400 COUNTRY_REQUIRED` when country unresolved

---

## 12. Remaining blockers before production

1. Device E2E on Android + iOS (checkout, camera, messaging, search navigation).
2. Native global-search wiring + back-stack preservation.
3. Decide multi-item Stripe cart session vs sequential (product decision).
4. Broader mock-data / placeholder purge with empty states.
5. Store signing credentials for release artifacts.
6. Explicit production deploy authorization after validation.

---

## 13. Rollback instructions

1. Do **not** merge until authorized.
2. To abandon this branch: delete remote branch `cursor/master-production-audit-f567` or revert the merge commit on `main`.
3. No DB migrations were applied — rollback is git-only.
4. Website wallet checkout remains intact on `main` behavior for non-native clients; reverting restores native wallet cart checkout.

---

## 14. Screenshots / builds

Screenshots, APK, AAB, and iOS builds were **not fabricated**. They require authorized local/device builds and will be attached in a follow-up when credentials and runtime are available.
