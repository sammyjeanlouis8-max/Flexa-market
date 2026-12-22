# Flexa Services redesign review

Draft based on main at `4c5cc666cee17bf204bd5039240a412f0baf82c8`. The checks below cover a subset of the requested acceptance criteria.

## Implementation

* The existing Services API, Drizzle schema and startup migration keep the legacy local cover URL and add an ordered JSONB gallery. Digital listings keep their existing gallery and gain JSONB fields for the existing category schemas. Apply and verify the additive migrations in an authorized test environment before rollout.
* Web and Expo share media normalization, display status and action labels in English, Haitian Creole, French and Spanish. The two renderers use browser media and native Expo components. Editors reuse the existing upload paths.
* Local discovery selects active, approved offerings and respects domain, category and geography. The local booking transaction rechecks availability of the offering under a shared row lock. Changes retain existing booking and order references. The digital detail endpoint no longer creates synthetic price tiers on reads. Existing packages stay in the database.
* Owner checks use the authenticated principal. The admin catalog uses the existing Admin guard, catalog country filters and Services audit log. Content editing through this new admin route is restricted to Super Admin. Listing management is separate from business approval.
* Native digital checkout and ordering remain disabled under the existing store policy. Web uses the existing direct order endpoint and deferred payment flow. No payment bypass or new infrastructure was added.

## Round 1 · Technical

TypeScript checks ran for the API, marketplace and mobile projects and the shared library build. The API build and Vite production build completed. Vite reported source map and chunk warnings. Oxlint 1.42.0 on 37 changed TypeScript files reported zero errors and one existing unused variable in the Beauty review sweep. The repository has no project lint script. Expo exported iOS and Android JS bundles. Expo warned about the missing Apple team ID. No signed binary, simulator, store submission, OTA or deployment was performed.

## Round 2 · Functional and security

* Vitest ran 20 Services, digital, catalog, module publication and country test files. 120 passed and 3 regional database tests were skipped. Tests include schema coverage for 20 local and 17 digital categories, media deduplication, ordering and status mapping. Some existing tests check source wiring only.
* Nine HTTP checks against the Express routers confirmed 401 responses for anonymous requests to local offering edits through both aliases, digital edits, package changes, ordering, and local and digital admin reads and writes.
* Chromium ran the actual web build with intercepted API responses. Checks covered gallery next and previous, left and right touch swipes, opening and dismissing preview, owner and customer controls, close and reopen responses, cancelling deletion, and visibility of the digital order action.
* No configured PostgreSQL connection or Wasabi credentials were available. Migrations, signed-in cross-owner and regional admin access, real creation and uploads, saved edits and order history, persistence across clients, quote, booking, direct order and payment flows remain unverified end to end.

## Round 3 · Visual and regression

The images are Chromium captures at 414 × 896 using isolated test responses and bundled category imagery. Before uses the checked-in web distribution from the base revision. After uses the branch production build. These are test fixtures only. Neither column shows live customer data. The baseline distribution can differ from a fresh build of the base source.

| Screen | Before | After |
| --- | --- | --- |
| Services | [Before](before-home.png) | [After](after-home.png) |
| Local | [Before](before-local.png) | [After](after-local.png) |
| Digital | [Before](before-digital.png) | [After](after-digital.png) |
| Owner | [Before](before-owner.png) | [After](after-owner.png) |

The four web routes showed no document-level horizontal overflow at widths of 360, 768 and 1366 pixels. Comparing the renders with the references led to a more compact header and fixed web action bars. Source inspection found no Services cart actions or cart icons. Separate regression suites passed 11 Auto Parts and Beauty tests and 36 checkout tests covering marketplace, restaurant and native wallet guards.

## Gaps before acceptance

* Device testing, platform-specific safe areas, pinch and pan behavior, video playback, native screenshots, owner dashboard screenshots and full visual parity are outstanding. Native local services still share a business profile. The fixed native action bar covers single-offering profiles. Multi-offering profiles use per-offering controls.
* Existing supported video URLs can play in the galleries. The upload controls remain photo oriented. Full video editing, per-service availability and all category-specific creation variants are incomplete. Legacy listings can still have free-text or missing categories. No automatic data reassignment was attempted.
* Digital web management filters cover the fetched page of up to 40 results. Existing localized strings, admin copy, currency formatting, and every category and language combination still require review. Existing admin catalog tools remain alongside the new panel.
* Native digital ordering requires payment-policy clearance. No Apple or Google compliance sign-off was obtained. Complete the authenticated lifecycle and regression matrix before merging.

## Changed files

- `artifacts/api-server/src/lib/catalogScope.ts`
- `artifacts/api-server/src/lib/migrations.ts`
- `artifacts/api-server/src/lib/modulePublicationReviewSweep.ts`
- `artifacts/api-server/src/lib/serviceMedia.ts`
- `artifacts/api-server/src/routes/digitalServices.ts`
- `artifacts/api-server/src/routes/index.ts`
- `artifacts/api-server/src/routes/serviceCatalog.ts`
- `artifacts/api-server/src/routes/services.ts`
- `artifacts/api-server/src/tests/digitalListingPublish.test.ts`
- `artifacts/api-server/src/tests/serviceAuthorization.test.ts`
- `artifacts/api-server/src/tests/servicePresentation.test.ts`
- `artifacts/marketplace/src/components/services/ServiceGallery.tsx`
- `artifacts/marketplace/src/components/services/ServiceModeration.tsx`
- `artifacts/marketplace/src/components/services/ServicesCard.tsx`
- `artifacts/marketplace/src/components/services/ServicesShell.tsx`
- `artifacts/marketplace/src/lib/servicesApi.ts`
- `artifacts/marketplace/src/pages/AdminServices.tsx`
- `artifacts/marketplace/src/pages/FlexaServices.tsx`
- `artifacts/marketplace/src/pages/services/BusinessDetail.tsx`
- `artifacts/marketplace/src/pages/services/ServiceDetail.tsx`
- `artifacts/marketplace/src/pages/services/center/Services.tsx`
- `artifacts/marketplace/src/pages/services/digital/DigitalServiceDetail.tsx`
- `artifacts/marketplace/src/pages/services/digital/DigitalServiceSell.tsx`
- `artifacts/marketplace/src/pages/services/digital/DigitalServicesHome.tsx`
- `artifacts/mobile/app/services/[id].tsx`
- `artifacts/mobile/app/services/center-services.tsx`
- `artifacts/mobile/app/services/digital/[id].tsx`
- `artifacts/mobile/app/services/digital/my-gigs.tsx`
- `artifacts/mobile/app/services/digital/sell.tsx`
- `artifacts/mobile/app/services/index.tsx`
- `artifacts/mobile/components/services/ServiceGallery.tsx`
- `artifacts/mobile/components/services/ServicesFeedCard.tsx`
- `artifacts/mobile/components/services/ServicesShell.tsx`
- `artifacts/mobile/lib/digitalServicesApi.ts`
- `artifacts/mobile/lib/servicesApi.ts`
- `docs/services-redesign/after-digital.png`
- `docs/services-redesign/after-home.png`
- `docs/services-redesign/after-local.png`
- `docs/services-redesign/after-owner.png`
- `docs/services-redesign/before-digital.png`
- `docs/services-redesign/before-home.png`
- `docs/services-redesign/before-local.png`
- `docs/services-redesign/before-owner.png`
- `lib/db/src/schema/services.ts`
- `lib/servicePresentation.ts`
- `docs/services-redesign/README.md`
