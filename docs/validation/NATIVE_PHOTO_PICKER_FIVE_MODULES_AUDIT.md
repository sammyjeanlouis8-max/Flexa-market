# Flexa Market — Native Photo Picker A–Z Audit (Five Modules)

**Branch:** `cursor/native-photo-picker-five-modules-86af`  
**Date:** 2026-12-04 (America/New_York)  
**Scope:** Flexa Wholesale · Flexa Restaurant · Séduire Beauty · Flexa Services · Flexa Auto Parts  
**Deploy:** NOT authorized — PR only, do not merge/deploy without Sammy’s approval.

## Summary

All five modules now share `lib/nativePhotoPicker.ts` + `components/media/NativePhotoField.tsx` for ordinary photo selection:

- Android: system Photo Picker via `expo-image-picker` (no `READ_MEDIA_*` / storage perms; blocked in `app.json`)
- iOS: PHPicker / camera; broad library permission requested only when video original-asset access is needed
- Action sheet: **Take Photo** · **Choose from Photos** · **Cancel**
- Preview / Change / Remove; upload progress + retry via existing Wasabi `request-url` + `put-proxy`
- Identity selfie paths are **camera-only** (KYC + Restaurant identity)

Desktop/web marketplace pages may continue using browser file inputs.

## Root causes addressed

1. Ad-hoc `expo-image-picker` calls requesting media-library permission on Android (Wholesale product, Autoparts add-product/request, Smart Scan, Chat, KYC).
2. Duplicate Capture/Upload buttons instead of one native action sheet (Autoparts add-product).
3. Restaurant identity used raw storage-key text fields instead of multipart private uploads + live selfie capture.
4. KYC allowed gallery for selfies (bypass risk for live verification).
5. Wholesale warehouse/settings lacked logo/cover/depot gallery fields (additive schema + API only).

## Shared architecture

| Piece | Path |
| --- | --- |
| Picker + compress + upload helpers | `artifacts/mobile/lib/nativePhotoPicker.ts` |
| Reusable field UI | `artifacts/mobile/components/media/NativePhotoField.tsx` |
| Wasabi upload | `artifacts/mobile/lib/mediaUpload.ts` (unchanged contract) |
| iOS/Android permissions | `artifacts/mobile/app.json` |

## Screen inventory (native mobile)

| Module | Screen | Path | Native picker | Camera | Multi | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Wholesale | Add product | `app/wholesale/seller/new.tsx` | PASS (code) | PASS (code) | PASS | NativePhotoField + optional video clip |
| Wholesale | Edit product | `app/wholesale/seller/products/[id]/edit.tsx` | PASS (code) | PASS (code) | PASS | Images editable |
| Wholesale | Warehouse / depot | `app/wholesale/seller/warehouse.tsx` | PASS (code) | PASS (code) | PASS | Gallery max 12; additive API `photos` |
| Wholesale | Seller settings | `app/wholesale/seller/settings.tsx` | PASS (code) | PASS (code) | N/A | Cover 16:9 + logo 1:1 |
| Wholesale | Media library | `app/wholesale/seller/media.tsx` | N/A | N/A | N/A | Read-only listing of product photos |
| Wholesale | Profile | `app/wholesale/seller/profile.tsx` | N/A | N/A | N/A | Links to settings |
| Wholesale | Documents / verification | `documents.tsx` / `verification.tsx` | N/A | N/A | N/A | Checklist / guidance only |
| Restaurant | Register | `app/restaurant/add.tsx` | PASS (code) | PASS (code) | PASS | Logo + cover |
| Restaurant | Owner settings | `app/restaurant/owner/settings.tsx` | PASS (code) | PASS (code) | PASS | Logo + cover |
| Restaurant | Dishes | `app/restaurant/owner/dishes.tsx` | PASS (code) | PASS (code) | PASS | Food photos required |
| Restaurant | Identity | `app/restaurant/owner/identity.tsx` | PASS (code) | PASS (code) | N/A | Doc: gallery/camera; selfie: camera-only multipart |
| Beauty | Onboarding | `app/beauty/onboarding.tsx` | PASS (code) | PASS (code) | PASS | Logo/cover/gallery |
| Beauty | Services | `app/beauty/center-services.tsx` | PASS (code) | PASS (code) | PASS | |
| Beauty | Portfolio | `app/beauty/center-portfolio.tsx` | PASS (code) | PASS (code) | PASS | Models / designs |
| Beauty | Staff | `app/beauty/center-staff.tsx` | PASS (code) | PASS (code) | PASS | Profile photos |
| Services | Onboarding | `app/services/onboarding.tsx` | PASS (code) | PASS (code) | PASS | Logo/cover |
| Services | Services | `app/services/center-services.tsx` | PASS (code) | PASS (code) | PASS | |
| Services | Portfolio | `app/services/center-portfolio.tsx` | PASS (code) | PASS (code) | PASS | |
| Services | Staff | `app/services/center-staff.tsx` | PASS (code) | PASS (code) | PASS | |
| Services | Quote | `app/services/quote.tsx` | N/A | N/A | N/A | API has no attachment field yet |
| Autoparts | Register / edit store | `app/autoparts/register.tsx` | PASS (code) | PASS (code) | PASS | Cover/logo/gallery(12)/docs |
| Autoparts | Add product | `app/autoparts/add-product.tsx` | PASS (code) | PASS (code) | PASS | NativePhotoField; barcode/QR preserved |
| Autoparts | Part request | `app/autoparts/request.tsx` | PASS (code) | PASS (code) | PASS | Photos uploaded + sent |
| Autoparts | Smart Scan | `app/smart-scan.tsx` | PASS (code) | PASS (code) | N/A | Shared helpers |
| Cross-module | Chat attachments | `app/chat/[id].tsx` | PASS (code) | PASS (code) | N/A | Wholesale / product messaging |
| Cross-module | KYC | `app/kyc.tsx` | PASS (code) | PASS (code) | N/A | Selfie camera-only |

## Backend / infra

- DigitalOcean App Platform: preserved
- DigitalOcean PostgreSQL: preserved; additive columns only:
  - `wholesale_warehouses.photos TEXT[]`
  - `wholesale_seller_settings.logo_url` / `cover_url`
- Wasabi uploads: existing `/storage/uploads/request-url` + `put-proxy`
- Neon: not used
- No duplicate upload system

## Permission audit

### iOS (`app.json` → `ios.infoPlist`)

- `NSCameraUsageDescription` — modules named; camera-only for Take Photo / selfies
- `NSPhotoLibraryUsageDescription` — PHPicker / system picker; states broad access not required
- `NSPhotoLibraryAddUsageDescription` — save captured photos when applicable
- `expo-image-picker` plugin configured with accurate copy

### Android (`app.json`)

- Declared: `CAMERA` (+ unrelated network/location/notifications)
- **Blocked:** `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `MANAGE_EXTERNAL_STORAGE`
- Release AAB merged-manifest verification: **NOT RUN** (no local release build / emulator in this environment)

## Automated tests

| Suite | Result |
| --- | --- |
| `nativePhotoPickerFiveModules.test.js` | PASS |
| `nativePhotoPickerRestaurantBeauty.test.js` | PASS |
| `nativePhotoPickerAutoparts.test.js` | PASS |
| `nativePolicy.test.js` | PASS |
| `phase3cChatNotifications.test.js` | PASS |
| Mobile `tsc --noEmit` | PASS |

## Device / simulator functional matrix

Emulators/devices were **not available** in this Cloud Agent environment for interactive picker UI. Per policy, interactive rows are **NOT RUN** (not marked PASS).

See `NATIVE_PHOTO_PICKER_VALIDATION_MATRIX.md` for the full PASS / FAIL / NOT RUN / NOT APPLICABLE grid.

## Screenshot / video evidence

Organized under `artifacts/docs-screenshots/native-photo-picker/{ios,android}/{wholesale,restaurant,beauty,services,autoparts}/`.

Device screenshots of the **native system picker sheet itself** are **NOT RUN** (no iOS Simulator / Android emulator). Prior Autoparts Expo web stills exist under `artifacts/docs-screenshots/autoparts-reference-ui/` for UI context only — they are not claimed as native picker proof.

## Remaining blockers

1. Real-device iOS + Android interactive verification of PHPicker / Android Photo Picker UI for every screen (NOT RUN).
2. Release AAB merged-manifest dump + Play Data Safety form review (NOT RUN).
3. Services quote / digital-services listing attachments: no mobile API field yet (N/A until product adds it).
4. Driver-apply / Music / Support / Edit-profile still use local ImagePicker patterns (out of the five-module scope; left unchanged).

## Do not merge / deploy

This PR must not be merged to `main` or deployed to DigitalOcean without explicit authorization.
