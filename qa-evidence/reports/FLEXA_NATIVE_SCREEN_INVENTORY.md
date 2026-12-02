# Flexa Native Screen Inventory

**Starting commit:** `522bed80479221e5adf574501554e81bf469e06a`  
**Branch:** `cursor/native-parity-validation-a368`  
**Generated:** 2026-12-02T03:09:24.735015+00:00

## Discovery counts
| Surface | Count | Source |
|---|---:|---|
| Website routes (App.tsx) | ~315 | `artifacts/marketplace/src/App.tsx` |
| Native Expo screens | ~185 | `artifacts/mobile/app/**/*.tsx` |
| Native layouts | 7 | root + tabs + module stacks |
| WebView-backed customer screens | 0 | No route imports `react-native-webview` / `SafeWebView` |

## Classification legend
- **Fully functional native** — screen exists + critical actions wired to API (spot-checked or prior E2E)
- **Partially functional native** — screen exists; known gaps remain
- **Missing native** — website route with no Expo counterpart
- **Authorized WebView** — intentional hybrid (none for primary customer modules)
- **Intentionally restricted** — native store policy / payment restrictions
- **NOT TESTED** — inventory mapped; interactive E2E not executed in this run

## Module summary

| Module | Website | Native | Parity status |
|---|---:|---:|---|
| Flexa Market core | High | High | Partial (sell camera/draft fixed this PR) |
| Wholesale | High | High | Strong route coverage; publish fixed earlier on main |
| Restaurant | High | High | Strong; map/bakery/catering gaps |
| Beauty | High | Medium-High | Flattened center routes; favorites/map/detail gaps |
| Flexa Services | High | Medium-High | Digital native added this PR |
| Digital Services | 3 | **3 (new)** | Native home/detail/sell added |
| Auto Parts | High | High | Add Product on main; edit/store/compatibility gaps |
| Music | Medium | Medium | earnings gap |
| Videos / Boost | Medium | Partial | booster suite incomplete |
| Driver | Medium | Partial | queue/status/tracking gaps |
| Admin | Very high | Low | hub + reports/moderation only |
| Wallet / Loans / BNPL | Present on web | Restricted / partial | Intentionally restricted on native where required |
| Legal / Help | Many | Few | Mostly missing native static pages |

## WebView justification
No authorized customer module screen is implemented as a WebView shortcut. Checkout uses system browser (`expo-web-browser`) for Stripe — documented as intentional, not a WebView embed.

## Incomplete enumeration note
Full row-level mapping of all 315 web routes is maintained in `FLEXA_WEB_ANDROID_IOS_PARITY_MATRIX.md`. This inventory is generated from live code discovery, not a fixed “84 screens” list.


## Route discovery appendix
- Website routes discovered: **314**
- Native screen files: **195**
- Heuristic exact-path unmapped website routes: **181** (many are admin, legal, or aliased native paths such as `/beauty/center/:id/portfolio` → `/beauty/center-portfolio`)

Full lists: `qa-evidence/logs/web-routes.txt`, `native-screens.txt`, `unmapped-web-routes.txt`.

## Corrections added this branch (beyond initial Digital + Sell)
- Beauty Favorites native screen `/beauty/favorites` + API client
- BeautyShell Favorites tab points to real favorites (was Discover)
- Beauty business profile Favorite toggle
