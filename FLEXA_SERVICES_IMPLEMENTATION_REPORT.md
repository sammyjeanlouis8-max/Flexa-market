# Flexa Services — Implementation Report

## Status

Flexa Services is implemented as an independent professional services marketplace module on branch `cursor/flexa-services-marketplace-8a4a`, integrated into Flexa Market (web + native mobile + API + Neon Postgres migrations).

**Feature flag:** `SERVICES_PUBLIC_LAUNCH = true` in:

- `artifacts/api-server/src/lib/servicesAccess.ts`
- `artifacts/marketplace/src/lib/servicesAccess.ts`
- `artifacts/mobile/lib/servicesAccess.ts`

Default discovery radius: **10 miles / 16.1 km**.

## Implemented features

### Menu
- HOME & DISCOVER entry **Flexa Services** with tools/wrench icon and **New** badge
- Order: Home → Flexa Wholesale (staff) → Flexa Restaurant → Séduire Beauty → **Flexa Services** → Categories → …
- Web (`PremiumSideMenu`) + mobile (`AppDrawer`)
- Existing Flexa Market homepage unchanged

### Categories (20, admin-manageable)
Plumbing, Electrical, Auto Repair, Construction, Masonry, Carpentry, Painting, Cleaning, Appliance Repair, Air Conditioning, Gardening, Moving, Welding, Computer Repair, Phone Repair, Handyman, Locksmith, Roofing, Pest Control, Other Services

License-required categories flagged (`requiresLicense`) for plumbing, electrical, construction, AC, locksmith, roofing, pest control.

### Customer
- Hub (search, hero CTA, category icon grid, top-rated pros)
- Categories, discover (list + map), GPS / postal / city / commune / country / radius
- Professional profiles, service details, favorites
- Request a quote, book a service, my bookings, reviews
- Messaging via existing conversations (`services_business_id`)

### Professional dashboard
- Onboarding / registration + identity verification hooks
- Unlimited offerings, portfolio photos, staff
- Fixed / hourly / quote pricing
- Hours, availability, service area (km)
- Accept/reject bookings, send quotations, calendar, revenue

### Subscriptions / visibility
- Unlimited catalog creation (`canCreateServicesCatalog` always true)
- Public listing excludes `catalogOnly`; advertising is separate from catalog
- No new subscription prices invented

### Security
- Ownership checks (`requireOwnedBusiness` / center access)
- Server-side booking + quote transitions
- Price snapshots; Stripe amounts validated server-side (`flexaModule: "services"`)
- Private residential addresses never public
- License records for applicable trades

### i18n
- EN / FR / HT / ES via `servicesLocales.ts` + mobile LanguageContext keys
- English default

## Database (startup migrations, non-destructive)

`services_categories`, `services_businesses`, `services_business_categories`, `services_identity_verifications`, `services_staff`, `services_offerings`, `services_offering_assignments`, `services_working_hours`, `services_availability_exceptions`, `services_bookings`, `services_booking_history`, `services_booking_reservations`, `services_quotes`, `services_licenses`, `services_portfolio_items`, `services_favorites`, `services_reviews`, `services_reports`, `services_promotions`, `services_country_availability`, `services_settings`, `services_audit_logs`, `services_notifications`, `services_recently_viewed`

Also: `conversations.services_business_id`

## API surface (selected)

`GET /api/services/launch|categories|businesses|availability`  
`POST /api/services/bookings` (+ status / reschedule / cancel / pay / review)  
`POST /api/services/quotes` (+ respond / accept / reject)  
`GET|PATCH /api/services/my-businesses…` (+ licenses)  
`GET /api/services/center/:id/overview|bookings|revenue|calendar|quotes`  
`GET|POST /api/services/admin/…`

## Tests (verified this environment)

| Suite | Result |
|---|---|
| `servicesRoutes.smoke.test.ts` | **14/14 Pass** |
| `beautyRoutes.smoke.test.ts` (regression) | **Pass** (12 tests in same run group) |
| `servicesAccess.test.ts` (marketplace) | Present |
| Launch-flag sync API ↔ market ↔ mobile | Covered in smoke |

Marketplace `tsc` services-related errors cleared after locale dedupe + catalog import fix.  
API `tsc` still reports pre-existing `@workspace/db` dist / implicit-any patterns shared with Beauty routes — not introduced uniquely by Services.

## Screenshots

Full production screenshots require a running API with `DATABASE_URL` and authenticated session. Capture the hub, discover/list, map, profile, book, quote, favorites, my bookings, onboarding, and pro dashboard after DigitalOcean deploy.

## Deployment

- Deploy via authorized DigitalOcean workflow after merge to `main` (`.github/workflows/deploy.yml`)
- Do not invent new subscription prices
- Country seed includes HT + US approved rows

## Known limitations / blockers

1. End-to-end screenshots and live DO deploy verification pending merge + production credentials on this agent
2. Mobile/web FR/HT/ES copy may still contain some beauty-transformed phrasing in secondary strings
3. Paid boosts / new commission rates remain disabled until Super Admin configures existing platform rules
4. Regression pass on Restaurant / Beauty / Wholesale / checkout after deploy recommended

## Rollback

1. Disable country availability rows or set `SERVICES_PUBLIC_LAUNCH=false`
2. Redeploy previous release; services tables are additive
