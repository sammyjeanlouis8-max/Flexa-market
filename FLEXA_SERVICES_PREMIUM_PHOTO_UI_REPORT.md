# Flexa Services — Premium Photographic UI & Production Optimization

**Branch:** `cursor/flexa-services-premium-photo-ui-b4c8`  
**Date:** 2026-12-01 (America/New_York)  
**Status:** Implementation complete on branch — **not merged / not deployed** pending approval.

## Summary

Upgraded Flexa Services (web + native mobile + API) to a premium photographic marketplace UI aligned with the provided reference mockup, while keeping existing DigitalOcean / PostgreSQL 16 / Wasabi / auth infrastructure.

## What changed

### 1. Photographic category system
- Replaced remote Unsplash category URLs with **bundled AI-generated illustrative WebP** assets.
- **35 categories** total:
  - **20 local:** Plumbing, Electrical, Auto Repair, Construction, Masonry, Carpentry, Painting, Cleaning, Appliance Repair, Air Conditioning, Gardening, Moving, Welding, Computer Repair, Phone Repair, Handyman, Locksmith, Roofing, Pest Control, Other Services
  - **15 digital:** Graphic Design, Logo Design, Website Development, Mobile App Development, Video Editing, Digital Marketing, Social Media Management, Translation, Voice Over, Music Production, Writing, Virtual Assistant, SEO, AI Services, IT Support
- Each category tile now shows: photograph + icon + localized name, rounded corners, subtle shadow, fixed aspect ratio (prevents layout shift).
- Mobile grid uses **3 columns**.
- Assets optimized to ~13–54 KB each (target 30–80 KB).

### 2. Home / hub UI
- Premium dark green header preserved; brand line → **Local & Digital Professionals**.
- Photographic hero with required copy:
  - **Find Local Professionals**
  - **Home · Repair · Installation · Maintenance**
  - **Book now**
- Local Services + Digital Services entry cards with photographic covers.
- Popular Local / Popular Digital grids + View All Categories.
- Illustrative-photo disclaimer (category photos are **not** registered providers).
- No “verified/trusted” claims unless `identityStatus === verified` from API (existing badge logic preserved).

### 3. Geographic vs remote discovery
- Local: optional GPS (permission-gated) + manual country selection; radius filtering retained.
- Digital: `domain=digital` discovery **skips geo-radius**; country eligibility still respected.
- New `services_businesses.service_domain` column (`local` | `digital`) + startup migration.

### 4. Store payment-policy compliance
- Physical/local booking Stripe checkout unchanged (where permitted).
- Digital-domain bookings: **native store app checkout blocked** with `ANDROID_DIGITAL_PURCHASE_UNAVAILABLE` + `paymentPolicy: digital_goods_review_required` until each digital transaction type is independently cleared for IAP/Play Billing or eligible external processing.
- No payment-policy circumvention.

### 5. Localization
- EN default retained.
- New strings + digital category names in EN / FR / HT / ES (`servicesLocales.ts`).
- Mobile EN keys added; other mobile languages fall back to EN via LanguageContext.

### 6. Performance
- Locally bundled WebP (no Unsplash network dependency for defaults).
- Lazy-loading + `onError` icon fallbacks on web/mobile tiles.
- Fixed aspect ratios to avoid CLS.

## Validation performed in this environment

| Check | Result |
|---|---|
| `vitest` `servicesRoutes.smoke.test.ts` + `androidDigitalPurchaseGuard.test.ts` | **167/167 pass** |
| Marketplace Vite serves `/images/services/hero.webp` | **HTTP 200** |
| Marketplace Vite serves category WebP | **HTTP 200** |
| Android native binary runtime | **Not executed here** (Expo host not fully run in this VM); code paths updated and type-checked via source |
| iOS native binary runtime | **Not executed here** |
| Live DigitalOcean DB seed upsert | **Not executed** (no production `DATABASE_URL` in agent); migration SQL + catalog seed code ready |
| Fabricated providers/reviews | **None introduced** — empty lists remain empty |

## Security / compliance notes
- No API keys or DB credentials added to clients.
- Identity docs/selfies: existing SAFETY / KYC paths unchanged.
- Reporting / blocking / support / Safety Center retained.
- Unfinished features were not newly exposed.
- Category people photos are labeled illustrative in UI + `ATTRIBUTION.md`.

## Infrastructure
- Reused: DigitalOcean App Platform, PostgreSQL 16 migrations, Wasabi, existing auth, Flexa Services APIs.
- **Not introduced:** Neon, duplicate DB, duplicate auth.

## Modified / added paths (high level)
- `artifacts/api-server/src/lib/servicesCategoriesCatalog.ts`
- `artifacts/api-server/src/routes/services.ts`
- `artifacts/api-server/src/lib/migrations.ts`
- `artifacts/api-server/src/tests/servicesRoutes.smoke.test.ts`
- `lib/db/src/schema/services.ts`
- `artifacts/marketplace/src/lib/servicesCategoriesCatalog.ts`
- `artifacts/marketplace/src/lib/servicesApi.ts`
- `artifacts/marketplace/src/pages/FlexaServices.tsx`
- `artifacts/marketplace/src/pages/services/Categories.tsx`
- `artifacts/marketplace/src/pages/services/Discover.tsx`
- `artifacts/marketplace/src/components/services/ServicesCategoryCard.tsx`
- `artifacts/marketplace/src/components/services/ServicesShell.tsx`
- `artifacts/marketplace/src/i18n/servicesLocales.ts`
- `artifacts/marketplace/public/images/services/**`
- `artifacts/mobile/lib/servicesCategoriesCatalog.ts`
- `artifacts/mobile/lib/servicesCategoryImages.ts`
- `artifacts/mobile/lib/servicesApi.ts`
- `artifacts/mobile/components/services/ServicesCategoryTile.tsx`
- `artifacts/mobile/components/services/ServicesShell.tsx`
- `artifacts/mobile/app/services/index.tsx`
- `artifacts/mobile/app/services/categories.tsx`
- `artifacts/mobile/app/services/discover.tsx`
- `artifacts/mobile/context/LanguageContext.tsx`
- `artifacts/mobile/assets/services/**`
- Reports: this file + security/compliance appendix below.

## Approval gate
Do **not** merge or deploy until Sammy reviews screenshots/validation and approves.
