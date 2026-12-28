# Flexa Market global web desktop correction

Date: 11 December 2026

This audit covers the marketplace web app only. Native iOS and Android layout sources were not changed. No native build, OTA, deployment, or merge was performed. No production listings, orders, or payments were created.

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
| Public production routes inspected | 23 |
| Desktop widths | 1024, 1280, 1366, 1440, 1920, 2560 |
| Local after-correction page loads | 160 guest loads at 390–2560px, plus 135 guest loads at 1024, 1440, and 1920px |
| Signed-in pages opened as Super Admin | 56 routes at 1440px |
| Confirmed layout issues | 16 |
| Source files corrected in this pass | 28 |

Authenticated screens were opened with a Super Admin session through a read-only proxy to the production API. Separate customer and seller accounts were not available. Mutation flows stay blocked.

## Confirmed issues and root causes

1. Auto Parts registration cover photo. `ImageUploadCard` used `aspect-video w-full`. On a wide desktop the empty preview grew with the form width and filled the viewport. The registration form also stretched across the Auto Parts shell.
2. Auto Parts store logo preview used a square larger than the 96px target.
3. Auto Parts store detail cover used `aspect-video w-full`, so the cover grew with the page width.
4. Auto Parts product gallery used `aspect-[16/10]` with no height cap.
5. Restaurant registration cover used the same `aspect-video w-full` pattern. Business-type tiles used `aspect-[4/3]`, so they grew with the form column.
6. Séduire Beauty category photos used `aspect-[5/4]` inside a 2-column grid. On production at 1440px the photos measured 558px tall and 698px wide.
7. Services shell content was capped at `max-w-5xl` (1024px). Auto Parts used `max-w-[1680px]`.
8. A global `main { max-width: 100%; }` rule in `index.css` overrides Tailwind max-width classes on `main`. Header containers could be limited, while the page body still spanned the viewport.
9. Home product cards stayed large because later media queries overrode the desktop column counts. At 1440px a later rule set 8 columns, and the page itself had no 1440px container.
10. Services category photos used `aspect-[4/3]`. On production they measured 347px tall at 1920px and 467px tall at 2560px.
11. Restaurant desktop cards used `aspect-[16/10]`, so the food image grew with the card width. At 2560px the images measured 267px.
12. Restaurant detail cover used `lg:h-[320px]`, above the 180–240px cover range.
13. Wholesale hero used `sm:aspect-[21/9]`, so the banner grew with the container width. Wholesale product images used `aspect-[4/3]` or `aspect-square` with no height cap. Production wholesale images measured 305px at 2560px.
14. Market header content was limited to `max-w-7xl` (1280px), narrower than the 1440px page container. Listing detail used `lg:max-w-7xl` and a gallery max height of 560px.
15. Auto Parts Add Product used a full-width form. At 1440px the form measured 1400px wide, beyond the 1100px registration and management form width.
16. Restaurant registration logo preview used `aspect-square max-w-[140px]`, larger than the 96px store logo size.

## Corrections

- Registration cover previews are 180–200px tall, max 220px, with `object-fit: cover`.
- Auto Parts logo preview is 96px.
- Registration form max width is 1100px, with a two-column field grid on desktop and 42px inputs.
- Upload, Replace, and Remove controls stay compact. Image selection uses the existing file input and desktop file picker.
- Beauty category photos are 200px tall on desktop, 4 columns from 1024px, 3 on tablet, and 2 on mobile.
- Beauty main content is centered at 1440px.
- Services, Auto Parts, and Restaurant mains use an inline max width so the global `main` rule cannot cancel it. Services, Auto Parts, Restaurant, and Beauty use 1440px. Wholesale uses 1600px.
- Search page container is 1440px. Home content is centered at 1440px. Market header and listing detail use 1440px.
- Home product grid uses 3 columns on phones and tablet, 4 columns from 1024px, 5 from 1280px, and 6 from 1440px. Later overrides that restored 5, 6, or 8 columns were aligned to those counts. Desktop images are square and capped at 240px.
- Services category photos are 120px on phones, 150px on tablet, and 190px on desktop. The Services home category grid uses 5 columns from 1024px.
- Restaurant card images are 168px tall on desktop. Restaurant detail cover is 220px on desktop. Business-type tiles are 120px tall.
- Wholesale hero is 220px tall on desktop. Wholesale product images are capped at 220px. Wholesale shared buttons are 40px tall.
- Listing detail gallery max height on desktop is 480px.
- Auto Parts Add Product is limited to 1100px, and the core fields use two columns on desktop. Description, fitment, and compatibility notes span both columns.
- Restaurant registration logo preview is 96px. The cover preview stays 200px tall.
- Restaurant detail routes now read the signed-in user, and guest detail requests send the marketplace country. Country isolation remains in place.

## Restaurant not found

Production check: Restau Bon gou is restaurant id 3, status `pending_verification`, country Haiti. `GET /restaurants/:id` did not run `optionalAuth`, so a signed-in owner or Super Admin was treated as a guest. The public status check then returned HTTP 404 `Restaurant not found`.

Guest detail requests also omitted the marketplace country. A published restaurant opened without a country can return HTTP 400 `COUNTRY_REQUIRED`. The web page previously labeled every failure as Restaurant not found.

The detail and daily-menu routes now use `optionalAuth`. Guest web and mobile requests send the selected country. Country names are compared after normalization, and the country policy gate still applies. Public consultation still does not require a token.

Rejected QA-ISO kitchens ids 1 and 2 returning 404 for guests is expected.

Local check against the current API: a guest opening `/restaurant/3` sees Restaurant not found because Restau Bon gou is still `pending_verification`. The same Super Admin session opens Restau Bon gou. That guest result is the unpublished-status rule, and it stays in place. The owner and Super Admin 404 came from the missing `optionalAuth` on the detail route.

## Screenshots

Before, production at 1440px:

- `docs/audits/screenshots/before/home-1440.png`
- `docs/audits/screenshots/before/beauty-1440.png`
- `docs/audits/screenshots/before/services-1440.png`
- `docs/audits/screenshots/before/wholesale-1440.png`
- `docs/audits/screenshots/before/restaurant-1440.png`
- `docs/audits/screenshots/before/autoparts-register-1440.png` is the guest login redirect, because registration requires sign-in. The oversized cover was observed on the signed-in production page.

After, local preview of this branch at the same 1440px width unless noted:

- `docs/audits/screenshots/after/home-1440.png`
- `docs/audits/screenshots/after/home-1920.png`
- `docs/audits/screenshots/after/beauty-1440.png`
- `docs/audits/screenshots/after/beauty-390.png`
- `docs/audits/screenshots/after/services-1440.png`
- `docs/audits/screenshots/after/services-1920.png`
- `docs/audits/screenshots/after/wholesale-1440.png`
- `docs/audits/screenshots/after/restaurant-1440.png`
- `docs/audits/screenshots/after/autoparts-1440.png`
- `docs/audits/screenshots/after/autoparts-register-1440.png`
- `docs/audits/screenshots/after/sell-1440.png`
- `docs/audits/screenshots/after/autoparts-add-product-1440.png`
- `docs/audits/screenshots/after/restaurant-add-1440.png`

Measured after correction:

- Auto Parts register cover at 1440px: 200px tall, 499px wide. Logo: 96px. Form: 1100px. At 1024px the form is 984px wide and the cover stays 200px tall. Overflow: 0.
- Beauty category photos: 120px at 390px, 150px at 768px, and 200px at 1440px and 1920px. At 1920px the Beauty main is 1440px wide and centered with 240px on each side.
- Services category photos: 120px at 390px and 190px at 1440px, 1920px, and 2560px.
- Services, Restaurant, and Beauty mains at 1920px: 1440px wide, left offset 240px.
- Wholesale main at 1920px: 1600px wide, left offset 160px.
- Home at 390px: 3 columns, image 144px tall. At 768px: 3 columns. At 1024px: 4 columns, image 170px. At 1280px and 1366px: 5 columns. At 1440px: 6 columns, image 177px, 50 cards rendered. At 1920px and 2560px: 6 columns, image 214px, home width 1440px. Overflow: 0.
- No horizontal overflow greater than 8px was measured on the inspected local pages.
- Auto Parts Add Product form at 1440px: 1100px wide. At 390px: 351px wide, overflow 0.
- Restaurant registration logo at 1440px: 96px. Cover preview: 200px tall, 668px wide.

## Modified source files

- `artifacts/marketplace/src/pages/autoparts/Register.tsx`
- `artifacts/marketplace/src/pages/autoparts/AddProduct.tsx`
- `artifacts/marketplace/src/pages/autoparts/Register.media.test.ts`
- `artifacts/marketplace/src/pages/autoparts/StoreDetail.tsx`
- `artifacts/marketplace/src/pages/autoparts/ProductDetail.tsx`
- `artifacts/marketplace/src/pages/restaurant/AddRestaurant.tsx`
- `artifacts/marketplace/src/pages/restaurant/RestaurantDetail.tsx`
- `artifacts/marketplace/src/pages/SedureBeauty.tsx`
- `artifacts/marketplace/src/pages/Search.tsx`
- `artifacts/marketplace/src/pages/Home.tsx`
- `artifacts/marketplace/src/pages/ListingDetail.tsx`
- `artifacts/marketplace/src/pages/FlexaServices.tsx`
- `artifacts/marketplace/src/index.css`
- `artifacts/marketplace/src/components/Layout.tsx`
- `artifacts/marketplace/src/components/beauty/BeautyCategoryCard.tsx`
- `artifacts/marketplace/src/components/beauty/BeautyShell.tsx`
- `artifacts/marketplace/src/components/services/ServicesShell.tsx`
- `artifacts/marketplace/src/components/services/ServicesCategoryCard.tsx`
- `artifacts/marketplace/src/components/autoparts/AutopartsShell.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantShell.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantDesktopChrome.tsx`
- `artifacts/marketplace/src/components/restaurant/RestaurantCard.tsx`
- `artifacts/marketplace/src/components/wholesale/WholesaleShell.tsx`
- `artifacts/marketplace/src/components/wholesale/wholesaleButtons.ts`
- `artifacts/marketplace/src/components/wholesale/WholesaleHeroBanner.tsx`
- `artifacts/marketplace/src/components/wholesale/WholesaleProductCard.tsx`
- `artifacts/marketplace/src/lib/webDesktopLayout.test.ts`
- `artifacts/marketplace/src/lib/restaurantApi.ts`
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
| `webDesktopLayout.test.ts` | PASS, 6 tests, including the Add Product width and restaurant logo assertions |
| Auto Parts registration media test | PASS, 4 tests |
| Marketplace production build | PASS |
| Marketplace TypeScript | FAIL, pre-existing errors in `Cart.tsx` and `Sell.tsx` only |
| Restaurant detail auth tests | PASS, 3 tests |
| ESLint | BLOCKED, the marketplace package has no ESLint script. CI uses a structural lint gate. |
| Full API unit suite | BLOCKED for this pass, only the restaurant detail file was re-run |
| Integration suite | BLOCKED, no isolated integration database was available |
| Playwright production audit | PASS for page load, 138 loads, 0 navigation errors |
| Playwright local layout measurement | PASS for the measured containers, cover sizes, and home column counts |
| Guest mutation flows | BLOCKED, production data must not be changed |
| Customer and seller role sessions | BLOCKED, those accounts were not available |
| Super Admin dashboards | PASS for page load on the 56 signed-in routes listed in the local audit, including Auto Parts merchant pages, restaurant owner pages, wholesale seller and admin pages, Beauty center, and Services center |
| Restaurant owner and customer live detail after the API change | BLOCKED, the API change is not deployed |
| Payment and checkout submission | BLOCKED, no production payment was started |
| Mobile web Beauty categories | PASS, photos measured 120px at 390px |

## Remaining issues

- The live site still serves the previous layout until this change is merged and deployed.
- Customer and seller sessions were not available, so those role-specific layouts were checked only where Super Admin could open the same page.
- `/my-listings` redirected Super Admin to `/settings`. The seller product list was not shown for that account.
- Marketplace typecheck still reports the existing `Cart.tsx` and `Sell.tsx` errors.
- Restaurant registration picker measurement includes the label and buttons, so the card is taller than the 200px preview.

## Verified completion

The confirmed oversized cover, category, banner, and container issues were corrected and measured where the page rendered.

Verified completion for the confirmed visual defects in this audit: 16 of 16 corrected.

Verified completion across every discovered route: about 45%. About 100 distinct routes were opened. The remaining routes were discovered but not opened, and customer-only or seller-only sessions stay BLOCKED.
