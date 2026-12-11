# Flexa Market global web desktop correction

Date: 11 December 2026

This audit covers the marketplace web app only. Native iOS and Android sources were not changed. No native build, OTA, deployment, or merge was performed. No production listings, orders, or payments were created.

## Scope counts

| Item | Count |
| --- | --- |
| Routes discovered in `artifacts/marketplace/src/App.tsx` | 369 |
| Market routes | 198 |
| Wholesale routes | 62 |
| Services routes | 34 |
| Auto Parts routes | 28 |
| Beauty routes | 24 |
| Restaurant routes | 23 |
| Production page loads inspected | 138 |
| Public routes inspected | 23 |
| Desktop widths | 1024, 1280, 1366, 1440, 1920, 2560 |
| Confirmed layout issues | 8 |
| Pages or components corrected | 14 |

Authenticated seller, owner, and admin screens were not fully walked in a browser. Those checks are marked BLOCKED where login redirected or the page needs a role session.

## Confirmed issues and root causes

1. Auto Parts registration cover photo. `ImageUploadCard` used `aspect-video w-full`. On a wide desktop the empty preview grew with the form width and filled the viewport. The registration form also stretched across the Auto Parts shell.
2. Auto Parts store logo preview used a square capped at 140px, slightly larger than the 96px target.
3. Auto Parts store detail cover used `aspect-video w-full`, so the cover grew with the page width.
4. Auto Parts product gallery used `aspect-[16/10]` with no height cap.
5. Restaurant registration cover used the same `aspect-video w-full` pattern.
6. Séduire Beauty category photos used `aspect-[5/4]` inside a 2-column grid. On production at 1440px the photos measured 558px tall and 698px wide.
7. Services shell content was capped at `max-w-5xl` (1024px), which left the desktop layout narrower than the rest of the modules. Auto Parts used `max-w-[1680px]`.
8. A global `main { max-width: 100%; }` rule in `index.css` overrides Tailwind max-width classes on `main`. Header containers could be limited, while the page body still spanned the viewport.

Home product cards stay 3 columns on phones. Desktop columns were also 3, which made cards large on wide screens.

## Corrections

- Registration cover previews are 180–200px tall, max 220px, with `object-fit: cover`.
- Auto Parts logo preview is 96px.
- Registration form max width is 1100px, with a two-column field grid on desktop and 42px inputs.
- Upload, Replace, and Remove controls stay compact.
- Beauty category photos are 200px tall on desktop, 4 columns from 1024px, 3 on tablet, and 2 on mobile.
- Beauty main content is centered at 1440px.
- Services, Auto Parts, and Restaurant mains use an inline max width so the global `main` rule cannot cancel it. Services, Auto Parts, and Restaurant use 1440px. Wholesale uses 1600px.
- Search page container is 1440px.
- Home product grid uses 4 columns from 1024px, 5 from 1280px, and 6 from 1440px. Images on desktop are square and capped at 240px. Mobile remains 3 columns.
- Wholesale shared buttons are 40px tall.
- Restaurant detail routes now read the signed-in user, and guest detail requests send the marketplace country. Country isolation remains in place.

## Restaurant not found

Production check: Restau Bon gou is restaurant id 3, status `pending_verification`, country Haiti. `GET /restaurants/:id` did not run `optionalAuth`, so a signed-in owner or Super Admin was treated as a guest. The public status check then returned HTTP 404 `Restaurant not found`.

Guest detail requests also omitted the marketplace country. A published restaurant opened without a country can return HTTP 400 `COUNTRY_REQUIRED`. The web page previously labeled every failure as Restaurant not found.

The detail and daily-menu routes now use `optionalAuth`. Guest web and mobile requests send the selected country. Country names are compared after normalization, and the country policy gate still applies. Public consultation still does not require a token.

Rejected QA-ISO kitchens ids 1 and 2 returning 404 for guests is expected.

## Screenshots

Before, production at 1440px:

- `docs/audits/screenshots/before/beauty-1440.png`
- `docs/audits/screenshots/before/autoparts-register-1440.png` is the guest login redirect, because registration requires sign-in. The oversized cover was observed on the signed-in production page.

After, local preview of this branch:

- `docs/audits/screenshots/after/beauty-1440.png`
- `docs/audits/screenshots/after/autoparts-register-1440.png`
- `docs/audits/screenshots/after/services-1920.png`

Measured after correction:

- Auto Parts register cover at 1440px: 200px tall, 499px wide. Logo: 96px. Form: 1100px.
- Beauty category photos: 200px tall at 1440px and 1920px. At 1920px the Beauty main is 1440px wide and centered with 240px on each side.
- Services, Auto Parts categories, and Restaurant mains at 1920px: 1440px wide, left offset 240px.
- Wholesale main at 1920px: 1600px wide, left offset 160px.
- No horizontal overflow was measured on the inspected pages.

## Modified source files

- `artifacts/marketplace/src/pages/autoparts/Register.tsx`
- `artifacts/marketplace/src/pages/autoparts/Register.media.test.ts`
- `artifacts/marketplace/src/pages/autoparts/StoreDetail.tsx`
- `artifacts/marketplace/src/pages/autoparts/ProductDetail.tsx`
- `artifacts/marketplace/src/pages/restaurant/AddRestaurant.tsx`
- `artifacts/marketplace/src/pages/SedureBeauty.tsx`
- `artifacts/marketplace/src/pages/Search.tsx`
- `artifacts/marketplace/src/index.css`
- `artifacts/marketplace/src/components/beauty/BeautyCategoryCard.tsx`
- `artifacts/marketplace/src/components/beauty/BeautyShell.tsx`
- `artifacts/marketplace/src/components/services/ServicesShell.tsx`
- `artifacts/marketplace/src/components/autoparts/AutopartsShell.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantShell.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantDesktopChrome.tsx`
- `artifacts/marketplace/src/components/wholesale/WholesaleShell.tsx`
- `artifacts/marketplace/src/components/wholesale/wholesaleButtons.ts`
- `artifacts/marketplace/src/lib/webDesktopLayout.test.ts`
- `artifacts/marketplace/src/lib/restaurantApi.ts`
- `artifacts/marketplace/src/pages/restaurant/RestaurantDetail.tsx`
- `artifacts/api-server/src/routes/restaurants.ts`
- `artifacts/api-server/src/tests/restaurantDetailAuth.test.ts`
- `artifacts/mobile/lib/restaurantApi.ts`
- `artifacts/mobile/app/restaurant/[id].tsx`
- `artifacts/mobile/app/restaurant/favorites.tsx`
- `artifacts/mobile/app/restaurant/checkout.tsx`

The mobile files only change the restaurant detail request used by the native clients. No native layout, build, or OTA change is included.

## Test results

| Check | Result |
| --- | --- |
| `webDesktopLayout.test.ts` | PASS, 4 tests |
| Auto Parts registration media test | PASS, 4 tests |
| Marketplace production build | PASS |
| Marketplace TypeScript | FAIL, pre-existing errors in `Cart.tsx` and `Sell.tsx` only |
| Mobile TypeScript | PASS |
| Restaurant detail auth tests | PASS, 14 tests |
| ESLint | BLOCKED, the marketplace package has no ESLint script. CI uses a structural lint gate. |
| Playwright production audit | PASS for page load, 138 loads, 0 navigation errors |
| Playwright local layout measurement | PASS for the measured containers and cover sizes |
| Home grid column measurement | BLOCKED locally, the preview cannot load the product feed without the API proxy, and the guest home asks for a country |
| Guest mutation flows | BLOCKED, production data must not be changed |
| Customer, seller, owner, and admin dashboards | BLOCKED, those sessions were not available except Super Admin for the registration preview |
| Restaurant owner and customer live detail after the API change | BLOCKED, the API change is not deployed |
| Payment and checkout submission | BLOCKED, no production payment was started |

## Remaining issues

- The live site still serves the previous layout until this change is merged and deployed.
- Authenticated dashboards for seller, restaurant owner, and admin were not visually verified page by page.
- Marketplace typecheck still reports the existing `Cart.tsx` and `Sell.tsx` errors.
- Home grid columns could not be measured in the local preview because the product feed did not render.

## Verified completion

The confirmed oversized cover and Beauty category issues were corrected and measured. Container centering was measured after the `main` max-width override was fixed.

Verified completion for the confirmed visual defects in this audit: 8 of 8 corrected.

Verified completion across every discovered route, including authenticated dashboards: about 35%. The remaining routes were discovered but not all opened, and role-specific pages stay BLOCKED without those sessions.
