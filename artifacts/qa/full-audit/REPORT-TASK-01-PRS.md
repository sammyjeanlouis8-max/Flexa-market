# Task 1 — Complete/verify corrections across 8 stack PRs

## Stack under this agent (base → tip)
1. #238 signin-layout-inset — AuthShell inset (base of older stack)
2. #240 resolve-signin236-results-sha — QA SHA pin
3. #241 flexa-control-native-access — Flexa Control gate
4. #242 fm-wallet-native-parity — **superseded for native**: Wallet must remain inaccessible (#365)
5. WebView native layout parity parent of above
6. #243 native-84-screen-audit — 84-screen audit trail
7. #364 native-p0-listing-country — COUNTRY_REQUIRED + media/routes (merged into stack base for #365)
8. #365 native-full-audit-repair — **active tip** `f48403df0141777bead90ad0cbd6e8e92e90cb05`

## Module source PRs integrated into #365 (not merged to main independently)
- #283 Wholesale 35 screens
- #304 Restaurant module
- #348 Autoparts native UI
- #363 Services/Beauty IDV + parity

## Corrections completed on #365 tip
- P0 listing country + `/listings/[id]` alias + media URL (from #364)
- Wallet/FM Card/BNPL/agents neutralized (`WalletUnavailable`)
- Full module trees + API routers/schemas + Metro-fix assets/libs
- Drawer `/autoparts`, `nativePath` remaps
- Local Metro `expo export` iOS+Android **pass** on `f48403df0141777bead90ad0cbd6e8e92e90cb05`

## Remaining
- Module DB migrations not fully merged into production `migrations.ts` on this branch
- Live production listings API returned empty for HT/US/DO/CA/FR in this environment’s unauthenticated smoke (Search UI still showed USA listings in web screenshot)
- Older stack PRs (#242 wallet UI) conflict with Wallet-removal mandate — do not ship #242 wallet UX into native apps
