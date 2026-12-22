# Flexa Restaurant catalog and ordering QA

[Current remediation results and release blockers](REMEDIATION.md) · [Earlier validation](VALIDATION.md)
**Release held.** Original base revision `4c5cc666cee17bf204bd5039240a412f0baf82c8`. No production database, storage, payment, deployment, OTA or store changes were made.

## Findings

The profile queried a single service date as if it were the entire catalog. Its public API discarded sold-out, paused and expired rows. Automatic filling skipped closed weekdays and stopped once **any** daily item existed, so a partially populated menu could omit permanent dishes. It also copied eligible templates into approved items without checking approval and could re-create a deliberately emptied day. Both profile clients replaced data with an empty array after a request failure. The native owner dashboard converted a catalog error to an empty list, depended on unrelated stats and order calls, and limited results to twelve.

These are confirmed code paths. Local HTTP, database and browser tests reproduce key conditions. No live database connection or production trace was supplied. No claim is made about the specific affected restaurants, production recovery counts or a production data audit.

## Data and API behavior

- The existing daily-menu GET supports an opt-in `catalog=1` profile response. Eligible approved templates missing from today's daily rows appear as non-orderable entries with negative UI IDs, no daily stock identity, and no reservation action. These are never persisted as orders. Owner management calls still get actual daily rows. A future date does not create a service date during browsing.
- An existing service date, even if empty, is authoritative for scheduling. Automatic creation uses the existing unique restaurant/date constraint, a transaction, restaurant local date, and approved templates. The legacy behavior of filling a new service day from eligible templates remains. The permanent model survives daily removal. A scheduled row retains its own fields and price until separately edited.
- Country, parent publication, review and source checks protect visibility. Archived or deleted sources cannot be checked out via a stale daily ID. The dashboard still uses owner-scoped model mutations. No schema migration, new API family, separate database or storage bucket.
- Catalog publication uses the existing default availability flag and review flow. Daily availability, pauses, portions and scheduling use the existing Daily menu editor. Re-publication can require moderation. No automatic restoration of archived, rejected, deleted or missing-photo records.
- A failed refresh keeps the last successful profile data in memory for that context. The clients validate lists and show retry states. A restart requires a successful network read. No private owner catalog is persisted to device storage.

## Client changes

React Native screens use native views and full-screen modals. Web uses a responsive grid, a detail dialog and a full-screen image viewer. Both retain image order, counters, selection, swipe and zoom. The owner forms use existing image upload paths with primary selection, removal and reordering by moving a chosen image to the front. New strings cover Haitian Creole, French, English and Spanish. Editing also handles legacy categories. A one-line explicit undefined return in the unrelated digital-services effect resolves the workspace web type check.

The application already has a restaurant-specific cart, with session storage on web and persistent storage on native. Dish details pass quantities and option choices to that cart. Repeated adds increment matching lines, while cart edits set the quantity. The server limit is 20. Existing checkout, reservations, Stripe and restaurant-managed delivery remain in place. No driver assignment or Music configuration changed.

## Executed checks

| Check | Result |
| --- | --- |
| Workspace library declarations and API, marketplace and mobile TypeScript | Passed |
| ESLint 9 on changed TS/TSX files | Passed with a temporary TypeScript parser config and seven core correctness rules. No repository ESLint configuration was present. |
| Backend production build and web Vite production build | Passed. Web emitted source map and chunk warnings. Web output used a separate folder to preserve tracked assets. |
| Restaurant Vitest suites with database tests enabled | 100 passed in 26 files |
| API regression files selected by PR validation | 247 passed in 11 files |
| Mobile release preflight | Passed, 55 test files |
| Expo iOS and Android production JS/Hermes exports | Passed. Apple targets plugin warned about missing ios.appleTeamId. Exports do not verify signed binaries or device layout. |
| Chromium production web app | Local API and PostgreSQL fixtures. Search, count, retry, delayed response, HTTP 503 on refresh and cold start, single photo, swipe, pinch, keyboard, thumbnails, fullscreen position, cart and quantity checks passed. |

For integration tests, provision a disposable local PostgreSQL database named `restaurant_test` with the users and restaurant schemas. In `artifacts/api-server` set DATABASE_URL and RESTAURANT_TEST_DB to its local URL and RESTAURANT_DB_TEST to 1. Run `pnpm exec vitest run src/tests/restaurant`. The HTTP test uses generated local test users, actual JWT middleware and the existing router. It checks ownership, country, rejected local image URLs, multiple stored URL order, create/edit, approval transitions, concurrent reads, closure, sold-out visibility, daily removal, session changes, date isolation and soft deletion. The browser harness used a local test identity response for the app shell, local database-backed restaurant endpoints, and repository category images. External network requests were blocked. No real user data or production payment was used.

## Browser evidence

The following are screenshots of the running web build with synthetic QA records. Phone and tablet widths here are browser viewports. They are not native device captures.

| Surface | Captures |
| --- | --- |
| Phone web, 390 × 844 | [Profile](qa/profile.jpg) · [Menu](qa/menu.jpg) · [Detail](qa/detail.jpg) · [Carousel](qa/carousel.jpg) · [Gallery](qa/gallery.jpg) |
| Owner, phone web | [Dashboard](qa/owner.jpg) · [Add](qa/add.jpg) · [Edit](qa/edit.jpg) |
| Tablet, 820 × 1050 | [Profile](qa/tablet-profile.jpg) · [Menu](qa/tablet-menu.jpg) |
| Desktop, 1440 × 960 | [Profile](qa/desktop-profile.jpg) · [Menu](qa/desktop-menu.jpg) · [Detail](qa/desktop-detail.jpg) · [Gallery](qa/desktop-gallery.jpg) · [Cart](qa/cart.jpg) |
| Owner, desktop 1440 × 900 | [Dashboard](qa/desktop-owner.jpg) · [Management](qa/desktop-dishes.jpg) |

Compared with the reference images, the mobile web profile uses compact branding, service and contact controls above two columns. Desktop uses a wider summary, four columns and side-by-side details. Review led to removing repeated status, favorite and empty-cart actions, making Edit visible and tightening the quantity area.

## Unverified and required before release

- Actual iOS and Android app launches, safe areas, gestures, system photo picker, hardware back, assistive technology and screenshots. No Xcode, device or configured Android emulator was available.
- Production data integrity, affected owners, native restart and full logout/login cycles, real Wasabi upload/compression and persistence, checkout through payment and refund, and end-to-end merchant fulfillment. Local fixture URL tests are not upload tests.
- Full four-language and accessibility review, all device sizes and exhaustive unrelated-module regression testing. Some inherited strings still use fallback copy. The existing model defaults preparation time to 20 minutes, so legacy records do not identify whether that value was explicitly entered.
- Fingerprint policy applies to Expo Updates. These are JS/TS changes with no new native dependency. Confirm installed production runtime fingerprints and preview QA before an OTA. Use a new native build if incompatible. No signing, deployment or app-store submission is authorized by these results.

## Rollback

Before deployment, record current DigitalOcean deployment IDs, EAS update groups and runtime fingerprints and verify the existing PostgreSQL backup. If a regression occurs, pause rollout, restore the prior compatible web and API revisions together and revert the consolidated merge through normal review. Roll back a released OTA only to a known-good update for the same runtime. No schema reversal is needed. Keep orders, templates, daily rows and Wasabi assets intact. Verify country isolation, review visibility, closed menus, owner edits and cart totals before reopening rollout. The previous API has the original visibility and automatic approval defects, so keep affected publishing paths restricted until validated.

## Changed implementation and test files

- `artifacts/api-server/src/lib/restaurantDailyMenuFill.ts`
- `artifacts/api-server/src/routes/restaurants.ts`
- `artifacts/api-server/src/tests/restaurantDetailAuth.test.ts`
- `artifacts/marketplace/src/components/restaurant/RestaurantContactBar.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantDesktopChrome.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantShell.tsx`
- `artifacts/marketplace/src/i18n/restaurantLocales.ts`
- `artifacts/marketplace/src/lib/restaurantApi.ts`
- `artifacts/marketplace/src/lib/restaurantCart.ts`
- `artifacts/marketplace/src/pages/restaurant/DailyMenu.tsx`
- `artifacts/marketplace/src/pages/restaurant/DishModels.tsx`
- `artifacts/marketplace/src/pages/restaurant/OwnerDashboard.tsx`
- `artifacts/marketplace/src/pages/restaurant/RestaurantDetail.tsx`
- `artifacts/marketplace/src/pages/services/digital/DigitalServiceSell.tsx`
- `artifacts/mobile/app/restaurant/[id].tsx`
- `artifacts/mobile/app/restaurant/owner.tsx`
- `artifacts/mobile/app/restaurant/owner/dishes.tsx`
- `artifacts/mobile/app/restaurant/owner/menu.tsx`
- `artifacts/mobile/components/marketplace/DishCategoryFields.tsx`
- `artifacts/mobile/lib/restaurantApi.ts`
- `artifacts/mobile/lib/restaurantCart.ts`
- `artifacts/mobile/locales/restaurantEn.ts`
- `artifacts/mobile/locales/restaurantEs.ts`
- `artifacts/mobile/locales/restaurantFr.ts`
- `artifacts/mobile/locales/restaurantHt.ts`
- `artifacts/api-server/src/tests/restaurantCatalog.integration.test.ts`
- `artifacts/marketplace/src/pages/restaurant/DishDetail.tsx`
- `artifacts/mobile/components/restaurant/DishDetail.tsx`
- `artifacts/api-server/src/tests/listingCountryIsolation.test.ts`
