# Module tree integration into PR #365

## What landed
- Replaced stub hubs (`wholesale.tsx`, `restaurant.tsx`, `beauty.tsx`, `services.tsx`, `auto-parts.tsx`) with full Expo Router trees from open module PRs:
  - Wholesale ← #283 `cursor/flexa-wholesale-screens-complete-7b6e`
  - Restaurant ← #304/#348 `cursor/autoparts-native-ui-f2b6` (fuller tree)
  - Beauty + Services ← #363 `cursor/flexa-modules-native-parity-e9ed`
  - Autoparts + smart-scan ← #348 `cursor/autoparts-native-ui-f2b6`
- Wired API routers: `wholesale`, `restaurant`, `autoparts`, `sellerVerification`, `beauty`
- Added DB schema modules: `wholesale`, `restaurants`, `beauty`, `autoparts`, `sellerVerification`
- Drawer + `nativePath` map `/auto-parts` → `/autoparts`
- Wallet removal regression still green (`walletRemovalNative.test.js`)

## Remaining
- Module table migrations not fully merged into `migrations.ts` (tables may need #307/#283/#304 merge on main for live API data)
- Production `flexamarket.com` may still 404 some module endpoints until those PRs deploy
- EAS builds must be regenerated from this commit (not `c4900658` / not P0 `cd96290b`)
