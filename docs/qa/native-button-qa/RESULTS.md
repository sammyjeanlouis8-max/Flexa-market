# Native + Web button/page QA (Expo web + Vite)

Branch: `cursor/native-admin-button-qa-9d45`  
Date: 2026-12-04 (America/New_York)

## Fixes applied after FAIL screenshots

1. **`PushBootstrap.tsx`** — skip Expo Notifications listeners / `getLastNotificationResponseAsync` on `Platform.OS === "web"` (was crashing Expo web).
2. **`Home.tsx` + `Layout.tsx`** — normalize `useGetCategories()` to always be an array before `.slice/.map`.
3. **`vite.config.ts`** — proxy `/api` → `https://flexamarket.com` for local Cloud Agent QA (SPA HTML fallback was breaking category fetch).

## Results (after fix)

| Screen | Result | Notes |
|---|---|---|
| Native home (8081) | PASS | Today's Picks, search, bottom nav |
| Native drawer | PASS | Home/Discover + Services links |
| Native videos | AUTH | Redirects to login (expected) |
| Native sell | AUTH | Redirects to login (expected) |
| Native `/admin` | PASS gate | Sign-in required for Flexa Control |
| Native wallet | PASS | FM Wallet unavailable message (policy) |
| Vite home (5173) | PASS | Categories grid renders |
| Vite promotional videos | PASS | Green branding + Create CTA |
| Vite admin | AUTH | Login redirect |

## Evidence

See PNGs in this folder (`PASS-*.png`) and `/opt/cursor/artifacts/native-qa/`.

## Blockers remaining

- Full Flexa Control module click-through needs staff credentials (not available in this VM).
- Physical Android/iOS device/emulator still unavailable for true native binaries.
