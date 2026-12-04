# Task 6 — Wallet / FM Card / balance / recharge / transfer inaccessible on native

## Regression
- `node artifacts/mobile/tests/walletRemovalNative.test.js` → **OK** on `f48403df0141777bead90ad0cbd6e8e92e90cb05`
- Drawer has no `href: "/wallet"`
- Profile/settings do not deep-link to transfer
- Route shells `wallet`, `wallet-transfer`, `wallet-history`, `wallet-card`, `wallet-cashout`, `bnpl`, `agents`, `flex-card-repay` render `WalletUnavailable`
- `nativePath` maps transfer/card/cashout/bnpl/agents → `/wallet` unavailable screen

## Device confirmation
- Pending install of Android APK / iOS IPA built from `f48403df0141777bead90ad0cbd6e8e92e90cb05` (mandatory visual confirm still required; static test is not a substitute)
