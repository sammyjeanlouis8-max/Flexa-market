# Music / Services / Beauty corrections

## Music (native)
- Added `MusicPlayerProvider` (expo-av singleton), `GlobalMiniPlayer`, `FullMusicPlayer`
- Music screen plays in-app (no Linking.openURL)
- Queue / prev-next / shuffle / repeat; position retained in player state
- `app.json`: iOS `UIBackgroundModes: audio`, Android `FOREGROUND_SERVICE_MEDIA_PLAYBACK`
- Web already has GlobalMusicPlayer + musicStore MediaSession

## Services
- Native hub: **Sell a Service** + digital sell CTAs
- Services Center: **+ Add Service** button
- Wired `services` / `servicesSafety` / `digitalServices` API routes + schemas from main
- Web hub: Sell a Service / Sell Digital Service CTAs

## Beauty
- Root cause of blank service categories: DB seed inserted `kind=service` rows **without imageUrl** and never updated them
- `ensureDefaultCategories` now upserts service categories with representative photos
- Native hub shows curated display tiles (barbershop, hair styling, braids, nails, pedicure, makeup, lashes, brows, skincare, facial, massage, studio) with image fallbacks + English labels
- **Offer a Beauty Service** CTA on native + web hubs
- Beauty Center: Create Business Profile, My Business, My Services/Add Service, Models, Portfolio, Appointments

## Verification remaining
- Device background audio on locked screen (requires EAS rebuild)
- Production deploy of beauty.ts image upsert for live API categories
- Full Services create form E2E against production with auth
