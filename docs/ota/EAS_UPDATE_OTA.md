# Flexa Market — EAS Update (OTA) Operations

Project ID (unchanged): `45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e`  
Update URL: `https://u.expo.dev/45ba4fe9-5e46-42cc-aea4-7a15d9b45f7e`  
Owner / slug: `muelsa89` / `mobile`  
Bundle IDs preserved: iOS `com.flexamarket.mobile` · Android `com.flexamarket.app`

## Channels

| Channel | EAS build profile | Used by |
|---|---|---|
| `development` | `development` | Dev clients |
| `preview` | `preview`, `preview-testflight` | Internal APKs + TestFlight / Play internal |
| `production` | `production` | App Store / Play production binaries |

OTA **never** changes native modules, permissions, or store metadata. Native capability changes still require a full binary review.

## Runtime version

`runtimeVersion.policy = fingerprint` (Expo SDK 54).

Fingerprint OTAs only install on binaries built with the same native fingerprint.  
**Installed builds that used `policy: appVersion` will not receive fingerprint OTAs.** One new iOS + Android binary per target channel is required to activate OTA after this change.

`artifacts/mobile/fingerprint.config.js` skips `ExpoConfigVersions` (and related defaults) so `ios.buildNumber` / `android.versionCode` from remote `autoIncrement` do not cause local-vs-EAS fingerprint mismatch in **Configure expo-updates**.

## Client behavior

`OtaUpdateBootstrap` (root layout):

1. On native release launches, checks for a compatible update.
2. Downloads when available.
3. Prompts to restart (does not force while the app is backgrounded).
4. Diagnostics via `getOtaDiagnostics()` in `artifacts/mobile/lib/otaUpdates.ts`.

## Publish commands (from `artifacts/mobile`)

```bash
# Generate fingerprints (debug / compare to EAS build runtimeVersion)
pnpm ota:fingerprint

# Gate only — refuse if native paths changed or no matching binary
EXPO_TOKEN=… pnpm ota:gate -- --channel preview

# Preview OTA (also used by GitHub Actions after tests)
EXPO_TOKEN=… pnpm ota:publish:preview -- --message "fix: chat polish"

# Production OTA — explicit local flag + GitHub Environment "ota-production"
EXPO_TOKEN=… pnpm ota:publish:production -- --message "fix: checkout copy"
```

Or directly:

```bash
node scripts/ota-publish.mjs --channel preview --message "…"
node scripts/ota-publish.mjs --channel production --message "…" --i-approve-production
```

## Rollback

1. **Preferred:** publish a fixed JS update to the same channel (`eas update --channel …`).
2. **Binary rollback:** rebuild/resubmit the previous store binary, or instruct users to reinstall the store build (embedded bundle).
3. EAS dashboard → Updates → select previous update → republish to channel when available.
4. Client `rollbackToEmbeddedUpdate()` reloads; native expo-updates emergency launch recovers from a bad update on next cold start when marked broken.

## GitHub Actions

- `eas-update-preview.yml` — push to `main` (mobile paths) or manual; quality gates then OTA → `preview`.
- `eas-update-production.yml` — **manual only**; requires typing `PUBLISH_PRODUCTION` and GitHub Environment `ota-production` reviewers.
- `ios-testflight.yml` — default profile `preview-testflight` (preview channel). Choose `production` only for store-channel binaries.

Configure repository Environment **ota-production** with required reviewers before first production OTA.

## Initial activation checklist

1. Merge this config.
2. Run EAS Build:
   - Preview/TestFlight: `--profile preview-testflight`
   - Store: `--profile production`
3. Install those builds on devices.
4. Publish a JS-only OTA to the matching channel.
5. Confirm update id / channel / runtimeVersion in diagnostics after restart.

## What this does **not** do

- Bypass App Store / Play review for native changes.
- Replace DigitalOcean / Postgres / Wasabi / Stripe / Gemini backends.
- Create a second EAS project.
