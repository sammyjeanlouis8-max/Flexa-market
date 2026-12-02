# Flexa Services — Production Audit & Corrections Report

**Branch:** `cursor/flexa-services-audit-a368`  
**Base:** `main` @ `7fd294a6`  
**Date:** 2026-12-02 (America/New_York)  
**Scope:** Local/trades Flexa Services (not Flexa Digital Services checkout)

## Executive summary

Completed a technical audit of Flexa Services (API, Postgres schema, web, mobile) and shipped corrections focused on messaging integration with the existing Flexa Market chat system, client/server contract alignment, dual-PIN atomicity, identity verification APIs, quote→booking conversion, and category presentation.

**Do not merge or deploy without explicit authorization.**

## Confirmed defects (pre-fix)

| Severity | Defect |
|----------|--------|
| P0 | Shared inbox (`GET /conversations`) treated `conversationType=services` as a missing listing → **"Deleted listing"** |
| P0 | Web/mobile clients called `/professionals` & `/services` and read `professionals`/`services` while API returned `staff`/`offerings` |
| P0 | Booking create ignored `professionalId`; availability ignored `professionalId` |
| P0 | Mobile had no Message entry point for Services |
| P1 | No service reference card when starting chat (unlike Wholesale) |
| P1 | Chat Back from Services could drop users on Marketplace inbox/home |
| P1 | Onboarding used invalid beauty-era `businessType` values |
| P1 | `services_identity_verifications` table existed with **no** submit/review API; `identityStatus` never updated |
| P1 | Quote accept had no convert-to-booking path |
| P1 | Dual PIN verify + status update were not atomic (race possible) |
| P2 | Broken / duplicated category illustration URLs |
| P2 | Service/Professional detail pages lacked Message CTA (business detail only) |

## Implemented corrections

### Messaging (critical)

- `messages.ts`: join `services_businesses` (+ beauty for parity); inbox title **"From Flexa Services"**; expose `servicesBusinessId` / `servicesBusinessName`; never use Deleted listing for services threads.
- `POST /services/conversations`: resolve provider server-side, dedupe by `services_business_id` + buyer/seller + type `services`, seed durable `services_card` (deduped), support `offeringId`/`serviceId`.
- Web + native: Message CTAs on business / service / professional screens; inbox + chat header label; service reference card UI; Back restores Services origin via `servicesNavContext`.

### API / client contract

- Dual response keys: `offerings`↔`services`, `staff`↔`professionals`, `staffId`↔`professionalId`, `offeringId`↔`serviceId`.
- Alias routes: `/services/professionals/:id`, `/services/services/:id`, my-businesses `/services` & `/professionals` CRUD.
- Booking + availability accept `professionalId`.
- Onboarding/discover business types normalized to `independent|company|franchise|mobile`.

### Bookings / quotes / PIN / identity

- `POST /services/quotes/:id/convert-to-booking` for accepted quotes.
- Start/End PIN consume + booking status update run in **DB transactions** with single-use guards.
- Identity submit (`POST …/identity`) with confidentiality notice; Super Admin decide endpoint; document keys not returned to owners after submit.

### Categories / dashboard

- Fixed category illustration assets; hub shows all 20 categories in a 3-column grid with illustrative disclaimer.
- Revenue endpoints remain DB aggregates (no fabricated stats found).

## Changed files (primary)

- `artifacts/api-server/src/routes/messages.ts`
- `artifacts/api-server/src/routes/services.ts`
- `artifacts/api-server/src/routes/servicesSafety.ts`
- `artifacts/api-server/src/lib/servicesChatCard.ts`
- `artifacts/api-server/src/lib/servicesCategoriesCatalog.ts`
- `artifacts/api-server/src/tests/messagesServicesInbox.smoke.test.ts`
- `artifacts/api-server/src/tests/servicesRoutes.smoke.test.ts`
- `artifacts/marketplace/src/lib/servicesApi.ts`, `servicesChatCard.ts`, `servicesNavContext.ts`, `servicesCategoriesCatalog.ts`
- `artifacts/marketplace/src/pages/Messages.tsx`, `messages/MessageThread.tsx`, `messages/chatTheme.ts`
- `artifacts/marketplace/src/pages/services/*` (Business/Service/Professional detail, Onboarding, Discover, FlexaServices)
- `artifacts/mobile/lib/chatApi.ts`, `servicesApi.ts`, `servicesChatCard.ts`
- `artifacts/mobile/app/(tabs)/inbox.tsx`, `app/chat/[id].tsx`, `app/services/[id].tsx`

## Database migrations

No new migration required for this pass. Messaging uses existing `conversations.services_business_id` and `services_*` / `services_identity_verifications` tables already created by prior startup migrations.

## API changes (additive)

| Method | Path | Notes |
|--------|------|-------|
| POST | `/services/conversations` | Card seeding + offering association |
| GET | `/services/professionals/:id` | Alias of staff |
| GET | `/services/services/:id` | Alias of offerings |
| POST/PATCH | `/services/my-businesses/:id/services…` | Alias of offerings |
| POST/PATCH | `/services/my-businesses/:id/professionals…` | Alias of staff |
| POST | `/services/quotes/:id/convert-to-booking` | Accept→booking |
| GET/POST | `/services/my-businesses/:id/identity` | IDV submit/status |
| POST | `/services/admin/identity/:id/decide` | SA approve/reject |
| GET | `/conversations` | Services inbox label + ids |

## Security test results

| Check | Result |
|-------|--------|
| Smoke: services routes + messaging inbox label | **26/26 passed** (vitest) |
| PIN plaintext in admin live detail | Not returned (hash/salt only previously; unchanged) |
| Self-messaging own business | Still rejected |
| IDV document keys to owner after submit | Not returned |
| Live E2E customer↔pro messaging / PIN / Stripe | **Not run in this VM** (no production GEMINI/Stripe customer accounts; do not fabricate) |
| Android/iOS release builds / store screenshots | **Not produced here** (no EAS credentials in environment) |

## Remaining blockers

1. Full E2E with verified customer + professional accounts on DigitalOcean staging/production.
2. App Store / Play reviewer accounts + store metadata review (policy checklist incomplete without device builds).
3. `services_booking_reservations` still unused (soft-hold incomplete).
4. Stripe refund helper not yet exposed via HTTP route.
5. Clear PINs still can appear in customer-facing `services_notifications` bodies (customer-only, but persisted) — consider redacting after first delivery.
6. Explicit authorization required before merge/deploy.

## Pull request

Opened from `cursor/flexa-services-audit-a368` → `main` (draft/ready per agent settings). **Do not merge without Sammy’s approval.**
