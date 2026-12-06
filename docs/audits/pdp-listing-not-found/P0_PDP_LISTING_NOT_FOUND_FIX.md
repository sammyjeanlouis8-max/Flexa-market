# P0 — Desktop Product Details “Listing not found”

**Date:** 2026-12-05 7:45 PM America/New_York  
**Branch:** `cursor/fix-pdp-listing-not-found-9bb2`  
**Restriction:** no production deploy until Super Admin approval · no EAS · no Neon  

---

## Root cause (confirmed on production)

1. Guest geo detection via `/api/auth/detect-country` marks DigitalOcean/VPN/hosting IPs as **USA** (`isVpnOrProxy: true`, city Ashburn).
2. `GET /api/listings/:id?country=USA` returns **404 `"Listing not found"`** for Haiti listings (country isolation).
3. Desktop `ListingDetail` custom `queryFn` omitted Bearer auth and mapped **every** failed/empty query to `t("tr.listingNotFound")`.
4. The broken PDP page had **no country switcher**, so deep links / shared Haiti URLs were dead ends for USA-detected guests.

### HTTP evidence (production, pre-deploy)

| Request | Status |
|---|---|
| `/api/listings/70?country=USA` | **404** `Listing not found` |
| `/api/listings/70?country=Haiti` | **200** PlayStation 4… |
| `/api/listings/1?country=USA` | **404** |
| `/api/listings/1?country=Haiti` | **200** Multi-Head Body Massager… |
| `/api/listings/70` (no country) | **400** `COUNTRY_REQUIRED` |

Screenshots: `broken_usa_listing_*.png` (before) · `working_haiti_listing_*.png` (correct country path).

---

## Corrections

| Change | File |
|---|---|
| Country mismatch → **403** `LISTING_COUNTRY_MISMATCH` + `listingCountry` (not fake 404) | `artifacts/api-server/src/routes/listings.ts` |
| Skip auto-apply of VPN/hosting detected country | `shoppingLocation.ts`, `shopping-location.tsx` |
| PDP: require country before fetch; Bearer auth; distinct UI for mismatch / country required / network / genuine 404 | `ListingDetail.tsx` |

Country visibility rules preserved: wrong-country shoppers still do **not** receive full listing payloads.

---

## Tests

| Suite | Result |
|---|---|
| `listingCountryIsolation.test.ts` | **PASS** |
| `pdpListingNotFoundFix.test.ts` | **PASS** |
| Production browser USA vs Haiti | **PASS** (evidence above) |
| Post-deploy UI mismatch CTA | **NOT TESTED** (await FE+API deploy) |
| Native iOS/Android | **NOT TESTED** (web/API only; native already splits error kinds) |

---

## Deployment classification

| Bucket | Required? |
|---|---|
| **Web frontend deploy** | **YES** (ListingDetail + shopping location) |
| **Backend / API deploy** | **YES** (`LISTING_COUNTRY_MISMATCH`) |
| Native / EAS | **NO** |
| Database / Neon | **NO** |

**Await Super Admin approval before production deploy.** “fe deploy” noted — frontend alone is insufficient; API must ship with it for the mismatch CTA to receive `listingCountry`.

---

## Rollback

Revert this PR / redeploy previous web+API artifacts. No schema changes.
