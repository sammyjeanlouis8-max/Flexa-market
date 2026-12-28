# Flexa Market Homepage — Alibaba Premium Redesign

**Branch:** `cursor/home-alibaba-premium-redesign-9bb2`  
**Date:** 2026-12-09 (America/New_York)  
**Scope:** Web mobile / tablet / desktop + native iOS/Android layout parity  
**Constraints honored:** NO NEW BUILD · NO OTA · NO DEPLOYMENT · NO SUBSCRIPTION CHANGES

---

## 1. Alibaba study results

Source: https://www.alibaba.com/ (headed Playwright).  
**Native Alibaba app:** not available on this VM — used official mobile web + owner app screenshot for 3-up density.

| Surface | Viewport | Key findings |
|---|---|---|
| Mobile web | 390×844 | Fixed ~50px header + search pill; feed is **2-col** on live web; app-style sections use **3-up** carousels |
| Tablet | 768×1024 | Serves mobile site layout |
| Desktop | 1440×900 | Desktop chrome; product feed often blocked by bot slider |

### Measured mobile (390)

- Header ~50px; category chips ~22px text
- Shortcut tiles ~128×52, gap ~4px
- Feed card image ~179×179 (2-col); gap ~8px; side pad ~12px
- Title ~12px; price ~14px bold; bottom bar ~56px

### Flexa product decision

Owner brief requires **3 products / row on mobile** (Alibaba app / carousel density), not live 2-col web feed. Implemented **3-col mobile** while keeping Flexa green identity. No Alibaba logos/marks copied.

Reference screenshots: `/opt/cursor/artifacts/alibaba-home-study/` and copies under this folder / `/opt/cursor/artifacts/flexa-home-alibaba-redesign/`.

---

## 2. What changed

### Web (`artifacts/marketplace`)

- Home grids: `grid-cols-3 md:4 lg:5 xl:6` (Alibaba-density responsive columns)
- Compact ListingCard + TodaysDealCard typography for 3-col cells
- Sticky compact search under green header; hamburger **44×44** touch / **22px** icon, always top-left
- Hero carousel mobile height **148px** (was min 235px)
- Promo videos: **square cells** matching product media; transparent centered Play
- Scope chips + category tiles tightened; CSS vars `--fm-home-gap: 6px`, pad 10px
- `getTodaysDealSlotCount` → 3|4|5|6 by breakpoint

### Native (`artifacts/mobile`)

- Home `numColumns={3}`
- `layoutMetrics` 3-col (inset 10, gap 6) + unit tests
- ListingCard compact title/price
- AppHeader menu button **44×44**, icon **22**

---

## 3. Measured Flexa after (local Vite + prod API proxy)

| Width | Cols (first product row) | Media (square) | Promo cell | Hero H | Hamburger |
|---|---|---|---|---|---|
| 320–440 | **3** | ~85–125 sq | matching square | **148** | **44×44**, y≈6 after scroll |
| 768 | **4** | square | square | 240 | desktop (hidden) |
| 1024 | **5** | square | square | 240 | desktop |
| 1280–1920 | **6** | square | square | 240–260 | desktop |

Artifacts: `/opt/cursor/artifacts/flexa-home-alibaba-redesign/`  
Before (owner): `/opt/cursor/artifacts/flexa-home-before-mobile.jpg`

---

## 4. Tests

| Check | Result |
|---|---|
| `pnpm --filter @workspace/marketplace run typecheck` | **PASS** |
| `todaysDeals` + `boostAdControls` + `boostVideoOverlayControls` (23) | **PASS** |
| Native `layoutMetrics.test.js` (3) | **PASS** |
| Breakpoint screenshots 320…1920 | **Captured** (web) |
| Hamburger visible after scroll | **PASS** (web mobile) |
| iOS / Android device / emulator GUI | **Not run** on this VM (no Expo device) — native code + metrics tests only |

---

## 5. Files modified

- `artifacts/marketplace/src/pages/Home.tsx`
- `artifacts/marketplace/src/index.css`
- `artifacts/marketplace/src/components/Layout.tsx`
- `artifacts/marketplace/src/components/ListingCard.tsx` (compact usage)
- `artifacts/marketplace/src/components/TodaysDealCard.tsx`
- `artifacts/marketplace/src/components/home/market-hero-carousel.css`
- `artifacts/marketplace/src/lib/todaysDeals.ts` + `.test.ts`
- `artifacts/marketplace/src/components/boostVideoOverlayControls.test.ts`
- `artifacts/mobile/app/(tabs)/index.tsx`
- `artifacts/mobile/components/ListingCard.tsx`
- `artifacts/mobile/components/shell/AppHeader.tsx`
- `artifacts/mobile/constants/layoutMetrics.ts` + test
- `docs/qa/home-alibaba-redesign/*`

---

## 6. Remaining / not claimed

- **Native iOS/Android GUI** not validated on device (code + unit metrics only) → do not mark native GUI 100%
- Local Vite has no API; screenshots used production `/api` proxy for product imagery
- Desktop Alibaba feed study limited by bot slider
- No deploy / OTA / build triggered

**Validated with tests (web layout + TS + unit):** ~90% of web redesign acceptance  
**Native parity code ready; device GUI:** unvalidated on this run
