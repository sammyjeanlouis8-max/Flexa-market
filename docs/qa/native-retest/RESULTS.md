# Native retest (post #376)

Date: 2026-12-05 (America/New_York)

## Method
Expo web http://127.0.0.1:8081 + Puppeteer CDP route smoke (console + pageerror + screenshot).

## Crash found + fixed
- **FAIL** `/music` — `useMusicPlayer must be used within MusicPlayerProvider`
- **FIX** Wire `MusicPlayerProvider` + `GlobalMiniPlayer` + `FullMusicPlayer` in `artifacts/mobile/app/_layout.tsx`
- **PASS** `/music` after fix (track list renders)

## Other routes (no crash)
PASS: home, search/categories, cart, profile, admin gate, wallet unavailable, videos, tv, help-center, settings, chatbot gate, sell→login, offers→login, jobs→login, notifications→login, bnpl, esim deferred, services/beauty/restaurant/autoparts hubs (load; some show raw i18n keys), web home + web videos.

## Notes
- Bottom-tab clicks work via real DOM click (Categories → `/search`). Earlier computerUse “tabs broken” was a false positive from URL-bar / click targeting.
- True Android/iOS device still unavailable here.
