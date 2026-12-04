# P0 Native Listing 400 — Root Cause & Fix

**Branch:** `cursor/native-p0-listing-country-9d45`  
**Backend:** `https://flexamarket.com/api`  
**Date:** 2026-12-04 (America/New_York)

## Root cause (verified, not guessed)

Opening `/api/listings/152` or `/api/listings/160` **without** a marketplace country returns:

```json
{"error":"Select a marketplace country.","code":"COUNTRY_REQUIRED"}
HTTP 400
```

Native `fetchListing(id)` called `GET /listings/:id` with **no `?country=`**.  
The PDP then rendered the raw string `Listing 160 failed (400)` — matching production screenshots.

With country:

| ID | `?country=Haiti` | Images |
|----|------------------|--------|
| 152 | **200** — `L'or` | 2 (Wasabi relative `/api/storage/wasabi-image?...`) |
| 160 | **200** — `Audit84 QA Tee` | **0** (QA listing published without photos — blank gallery is data, not a 400) |
| 73 | **200** | 5 (Cloudinary) |
| 1 | **200** | 5 (Cloudinary `.avif`) |

Header-only `X-Marketplace-Country` does **not** satisfy the gate; query `country` is required.

### Secondary causes

1. **Blank images:** Relative Wasabi paths need absolute origin; Cloudinary `.avif` often fails to decode on RN/Expo Image → convert to `f_jpg`.
2. **“This screen doesn’t exist”:** Web deep links use `/listings/:id` (plural); native only registered `/listing/[id]`. Missing alias → Expo `+not-found`.
3. **Home layout ≠ WebView:** Separate parity gap (Admin View, Shop by Category order, Featured + Boost row, Music tab). Not the cause of HTTP 400.

## Fixes shipped

| File | Change |
|------|--------|
| `artifacts/mobile/lib/api.ts` | `fetchListing` sends `?country=`; unwraps `{ listing }`; richer errors |
| `artifacts/mobile/app/listing/[id].tsx` | Passes `useMarketplace().country`; user-facing Retry/Back (no raw `failed (400)`) |
| `artifacts/mobile/app/listings/[id].tsx` | **New** web-path alias → same PDP |
| `artifacts/mobile/app/_layout.tsx` | Register `listings/[id]` |
| `artifacts/mobile/lib/mediaUrl.ts` | Absolute Wasabi URLs + Cloudinary AVIF→JPEG |
| `sell-edit` / `boost` / `stripe-checkout` | Pass country into `fetchListing` |
| `app.json` | Android **versionCode 64** |

## Remaining blockers

| Item | Status |
|------|--------|
| iOS physical-device validation | **BLOCKED** — no Mac/Xcode on this Cloud Agent |
| Android emulator retest of vc64 APK | Needs local SDK/emulator session |
| Listing **160** has zero images in DB | Product data; fix by re-uploading photos (not an API bug) |
| Full Home WebView parity | Still open (layout/sections/Music tab) |
| DigitalOcean deploy / store builds | Not submitted; QA build only |

## Acceptance for this P0 slice

- Valid published listings with correct country load without HTTP 400.
- Customer-facing errors are localized / non-technical.
- `/listings/:id` and `/listing/:id` both resolve.
- Media URLs resolve for Wasabi + Cloudinary AVIF.

**Do not claim 100% app-wide completion** until iOS/Android device evidence for Home parity, buttons, and uploads is attached.
