# Flexa Auto Parts & Smart Scan — Implementation Checklist

Branch: `cursor/flexa-autoparts-smart-scan-8a4a`  
Base: `main` @ `7373d99e`

## Phase 1 — Audit
- [x] Confirmed no existing Autoparts vertical (only Market subcategory `auto-parts`)
- [x] Smart Scan absent; closest = visual-search keywords + wallet QR generate
- [x] Templates: Beauty/Services access+nav; Wholesale catalog; Wasabi uploads; Control Center ModuleCard

## Phase 2 — Menu
- [x] Access gate `AUTOPARTS_PUBLIC_LAUNCH`
- [x] Website PremiumSideMenu + Layout featured Autoparts entry
- [x] Mobile AppDrawer featured Autoparts entry
- [x] Command palette / global search entry
- [x] Tests + screenshots (web; native device matrix blocked)

## Phase 3 — Homepage
- [x] Web homepage matching design (search, camera, categories, stores, request, register)
- [x] Mobile homepage parity
- [x] Real API data only (empty states OK)
- [ ] Tests + screenshots

## Phase 4–6 — Merchant
- [x] Registration workflow + statuses
- [x] Admin review
- [x] Store directory + profiles
- [x] Product CRUD (barcode/OEM/condition/photos)

## Phase 7–12 — Smart Scan & Catalog
- [x] Global Smart Scan UI (photo / barcode / QR / manual)
- [ ] Canonical catalog + identifiers
- [ ] Barcode lookup chain (internal → optional providers → manual)
- [ ] Autofill on merchant add
- [ ] AI visual search (reuse infra; no invented facts)
- [ ] Flexa QR generate/resolve

## Phase 13–16 — Commerce flows
- [x] Unified scan results
- [x] My Garage + compatibility
- [x] Request a Part + offers
- [ ] Reuse cart/checkout/orders/delivery

## Phase 17–21 — Admin / native / security / report
- [x] Control Center modules
- [x] Native screen set (`expo-camera` + ImagePicker)
- [ ] Security audit
- [ ] E2E matrix + PR (no deploy without auth)

## Validation log
| Phase | Result | Evidence | Notes |
|---|---|---|---|
| 1 Audit | Pass | this file + explore audit | Greenfield |
