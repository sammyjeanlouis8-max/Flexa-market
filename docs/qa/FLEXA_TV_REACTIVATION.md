# Flexa TV — temporary disable & reactivation procedure

**Status:** Intentionally **OUT OF SCOPE** for the initial Flexa Market production launch (owner decision, 2026-12-07 America/New_York).

## Why disabled
Current catalog/providers do not meet Flexa quality and licensing requirements. Flexa TV will return only after authorized modern HD content, reliable APIs, distribution licenses, and a sustainable model are secured.

## What is preserved
- All Flexa TV source (web `FlexaTV`/`AdminTV`, native `app/tv.tsx`, API `routes/tv.ts`)
- Database tables and architecture
- Configuration keys (unused while gated)

## What stays enabled (do not break)
- Flexa Music
- Promotional / Boost / product / messaging videos
- Shared media upload (Wasabi / storage)

## Central flag
| Layer | Variable | Default |
|-------|----------|---------|
| API (DigitalOcean) | `FLEXA_TV_ENABLED` | unset / false → **disabled** |
| Web build | `VITE_FLEXA_TV_ENABLED` | unset → **disabled** |
| Native (Expo) | `EXPO_PUBLIC_FLEXA_TV_ENABLED` | unset → **disabled** |

When disabled, public and admin TV APIs return **403** `{ code: "FLEXA_TV_DISABLED" }`. Clients hide nav and show a temporary-unavailable screen.

## Reactivation (requires explicit owner authorization)
1. Confirm licensing, HD catalog, and provider contracts approved by owner.
2. Set `FLEXA_TV_ENABLED=true` on DigitalOcean App Platform → redeploy API.
3. Set `VITE_FLEXA_TV_ENABLED=true` for marketplace build → deploy web.
4. Set `EXPO_PUBLIC_FLEXA_TV_ENABLED=true` for a **future authorized** native/OTA release (do not ship OTA without authorization).
5. Smoke-test: `/tv` nav visible, `GET /api/tv/programs` 200, native drawer entry, no unauthorized YTS/vidsrc catalogs.
6. Record owner approval and release notes.

**Do not** purchase subscriptions, add pirate mirrors, or re-enable without written owner approval.
