# Flexa Market — Native iOS Parity + Persistent Music Player Audit

**Date:** 2026-12-05 (America/New_York)  
**Branch:** `cursor/native-ios-parity-music-player-9bb2`  
**EAS / TestFlight:** **NOT launched** (awaiting Sammy approval)  
**Android build:** **NOT launched** (awaiting iOS approval first)

## Testing platforms

| Platform | Used? | Notes |
| --- | --- | --- |
| Expo web `127.0.0.1:8081` | YES | Surrogate for UI/routes — **not** a real iOS binary |
| TypeScript `pnpm typecheck` | YES | Pass |
| Mobile static tests (focused) | YES | Pass for music/home/tabs/i18n/listing image tests |
| Real iOS Simulator / TestFlight | **NO — BLOCKED** | No Mac/Xcode in this Cloud Agent |
| Real Android emulator | **NO — BLOCKED** | Deferred until iOS approval |
| Authenticated buyer/seller E2E | **NO — BLOCKED** | Guest session only in this run |

Do **not** treat Expo-web screenshots as device TestFlight evidence.

---

## Executive verdict

Critical TestFlight regressions addressed in code and verified on Expo web:

1. **Persistent mini player** above bottom tabs; playback continues across Home / Categories / My Account (and Settings).
2. **Bottom nav restored** to Home | Categories | Messages | Music | My Account (Cart hidden from tabs).
3. **Home section order restored** — search, Deliver to, Admin View, promo banner, Shop by Category, Promotional Videos above product feed.
4. **Drawer discover order + Auto Parts banner restored** (Wholesale gated; Restaurant/Beauty/Services/Auto Parts public).
5. **My Account / Settings** expanded without Wallet / MonCash / FM Card.
6. **Product primary image blank** fixed (Pressable height collapse + country query).
7. **Untranslated `music_*` labels** restored via locale modules.

**Not 100% complete** — no real iOS device/lock-screen Continuity proof; guest Messages still opens login (expected); lock-screen Now Playing metadata still limited to expo-av background audio (no Track Player).

---

## 1) Persistent Flexa Music Player

| Item | Finding | Root cause | Correction | Files |
| --- | --- | --- | --- | --- |
| Dual audio engines | Music tab used `musicPlayer.ts`; GlobalMiniPlayer used separate Context Sound | Parallel architectures after merges | Context now wraps singleton `musicPlayer.ts` | `context/MusicPlayerContext.tsx`, `lib/musicPlayer.ts` |
| Mini player missing / wrong stack | Cart tab replaced Music; mini not above tabs | Tab layout regression | Restored 5-tab nav; GlobalMiniPlayer sits above tab bar with progress | `app/(tabs)/_layout.tsx`, `components/music/GlobalMiniPlayer.tsx` |
| Restart on navigate | In-memory only | No persistence | AsyncStorage hydrate/persist queue, index, position, shuffle, repeat | `lib/musicPlayer.ts` |
| Interruptions | Missing modes | Incomplete audio session | `InterruptionModeIOS/Android.DoNotMix` + AppState resume | `lib/musicPlayer.ts` |
| Repeat one | Partial | Looping not always applied | `setIsLoopingAsync` + finish handler | `lib/musicPlayer.ts` |
| Labels `music_lyrics` etc. | Raw keys | Keys dropped from LanguageContext | Restored EN/HT/FR/ES music packs | `locales/music*.ts`, `LanguageContext.tsx` |
| Download | Stub | No entitlement path | Free/owned → FileSystem download; paid → alert | `app/music/now-playing.tsx` |
| Lock screen / Bluetooth | Partial | expo-av has no MPNowPlayingInfoCenter | Background audio enabled in app.json; **full lock-screen metadata still a blocker** | `app.json`, report blocker |

**Evidence:** `music_persistence_navigation_demo.webm`, `mini_player_tab_home.png`, `mini_player_tab_categories.png`, `music_full_player_playing.png`

---

## 2) Home page

| Issue | Root cause | Correction |
| --- | --- | --- |
| Promo / Shop by Category under feed | FlatList footer placement | Moved into `ListHeaderComponent` above listings |
| Missing promo videos entry | Omitted | Added Promotional Videos card |
| Deliver to → Settings only | Address UX missing | Signed-in → `/addresses`; guest → settings/country |

**Evidence:** `home_after.png`, `home_deliver_to_recheck.png`

---

## 3) Navigation drawer

| Issue | Root cause | Correction |
| --- | --- | --- |
| Missing Wholesale/Restaurant/Beauty/Services/Auto Parts in Discover | Sections removed in later merges | Restored web order with access gates |
| Missing Auto Parts promo collage | Omitted | Restored featured banner |

**Evidence:** `drawer_after.png`

---

## 4) My Account & Settings

Restored native rows for profile/verification, country, add product, videos, boosts, drafts, listings, analytics, security, addresses, notifications, privacy, appearance, help, orders/tracking, delete, sign out.  
**Wallet / MonCash / FM Card / recharge / transfers intentionally absent.**

**Evidence:** `account_after.png`, `settings_after.png`

---

## 5) Bottom navigation

Restored **Home | Categories | Messages | Music | My Account** with unread badge on Messages; Cart/Sell `href: null`.

**Evidence:** home/music screenshots + video.

---

## 6) Product details — blank primary image

| Issue | Root cause | Correction |
| --- | --- | --- |
| Blank main image | `mediaMainPress` had no height; Image used `absoluteFill` → 0×0 | Pressable `height: 100%`; Image non-absolute fill |
| Guest COUNTRY_REQUIRED | `fetchListing` called without `?country=` | Pass marketplace / Haiti fallback country |
| Promo video before photos | Video as index 0 looked blank | Images first, video after |

**Evidence:**  
- Before: `product_detail_after_country_workaround.png` (blank primary)  
- After: `product_detail_primary_image_after.png`, `product_detail_arrows_thumbs_sequence.png`

---

## 7) Design system / i18n

- Restored music i18n keys (en/ht/fr/es).
- Restored tab labels (`tabCategories`, `tabMusic`, `tabAccount`, …).
- Softened mini-player title weight to 700.
- Remaining: some hub raw keys / bold PDP title — P2 polish.

---

## 8) Functional audit (this run)

| Module | Result |
| --- | --- |
| Market home / search / cart header | PASS (Expo web) |
| Music play + mini persist | PASS (Expo web guest) |
| Drawer verticals | PASS (Restaurant/Beauty/Services/Auto Parts visible) |
| Wholesale in drawer | GATED (superadmin only — expected) |
| Account/Settings no wallet | PASS |
| PDP image + carousel | PASS after fix |
| Messages (guest) | PASS_GATE → login |
| Checkout / boost pay / admin staff | BLOCKED (auth) |
| iOS lock-screen controls | BLOCKER (needs device + possibly Track Player) |
| Infra (DO PG, App Platform, Wasabi, Stripe, Gemini) | Preserved — no Neon |

---

## 9) Build conservation

- **No EAS iOS build launched**
- **No Android build launched**
- Request approval before TestFlight / Android sync

---

## 10) Test results

```
pnpm --filter @workspace/mobile typecheck  → PASS
Focused tests (music/home/tabs/i18n/listingImages) → PASS (17/17)
```

Broader suite still has pre-existing failures unrelated to this branch (photo-picker / phase3 inventories on main tip). Not declared green for full 144.

---

## Remaining blockers before claiming TestFlight readiness

1. Real **iOS Simulator / device** validation (background audio, lock screen, Bluetooth, call interruption).
2. Optional: migrate to **react-native-track-player** / native Now Playing for full Control Center metadata.
3. Authenticated E2E (Messages with unread counter, checkout, download entitlement purchase path).
4. Sammy approval before any new EAS / TestFlight / Android build.

---

## Artifact index (`/opt/cursor/artifacts/`)

| File | Purpose |
| --- | --- |
| `music_persistence_navigation_demo.webm` | Mini player persists across tabs |
| `home_after.png` | Home layout after |
| `drawer_after.png` | Drawer discover + Auto Parts |
| `account_after.png` / `settings_after.png` | Account/settings |
| `product_detail_after_country_workaround.png` | Blank primary BEFORE fix |
| `product_detail_primary_image_after.png` | Primary image AFTER fix |
| `mini_player_tab_home.png` / `mini_player_tab_categories.png` | Mini player evidence |
