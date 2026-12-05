# Duplicate, alias, and obsolete routes

Companion to `SCREEN_INVENTORY.json` / `SCREEN_INVENTORY.md`. Canonical QA targets are called out so deep links and tab navigation do not get tested twice as different products.

## Tab stack vs root duplicates

| Root / stack | Tab (canonical UX) | Resolution |
|--------------|-------------------|------------|
| `/cart` | `/(tabs)/cart` | `<Redirect href="/(tabs)/cart" />` — tab screen owns cart UI |
| `/music` | `/(tabs)/music` | Redirect into tab — single Flexa Music surface (one player session) |
| `/sell` | `/(tabs)/sell` | **Both files are full native implementations** (not a redirect). Prefer `/(tabs)/sell` for bottom-nav parity; treat `/sell` as legacy stack entry until consolidated |

## Auth and favorites aliases

| Alias | Canonical | Notes |
|-------|-----------|--------|
| `/login` | `/auth/login` | Redirect; some gates historically pushed `/login` |
| `/saved` | `/favorites` | Redirect (web `/saved` parity) |
| `mapWebPathToNative`: `/auth/login` | `/auth/login` | Direct map, no extra hop |

Module-specific favorites (`/wholesale/favorites`, `/restaurant/favorites`, `/services/favorites`) are separate screens, not aliases of market `/favorites`.

## Driver / delivery aliases

| Alias | Canonical | Notes |
|-------|-----------|--------|
| `/driver/dashboard` | `/driver-dashboard` | Redirect |
| `/driver`, `/delivery/deliveries` (web map) | `/driver-dashboard` | Via `nativePath.ts` |
| `/delivery/apply` | `/driver-apply` | Paired routes; drawer uses `/driver-dashboard` |

## Listing URL shapes

| Alias | Canonical | Notes |
|-------|-----------|--------|
| `/listings/[id]` | `/listing/[id]` | Re-exports PDP; web-style deep links |
| `/listings/:id` (web) | `/listing/:id` | Regex in `mapWebPathToNative` |
| `/profile/[id]` | `/shop/[id]` | Web profile/shop paths |

Other settings aliases: `/settings/identity` → `/kyc`, `/settings/videos` → `/my-videos`.

## Obsolete admin surface

| Route | Status |
|-------|--------|
| `/admin-hub-OLD` | **Obsolete** (filename `-OLD`); file remains for regression coverage |
| `/admin` (`app/admin/index.tsx`) | **Canonical** admin home per `native244ScreenInventory.test.js` |

Do not use `/admin-hub-OLD` in new navigation or QA happy paths.

## Wallet / FM Card — out of primary UX

Native apps do **not** expose wallet in primary navigation (`AppDrawer` has no `/wallet` links; tests enforce this). Routes still exist for deep-link honesty; all redirect to **`/orders`**:

- `/wallet`, `/wallet-transfer`, `/wallet-history`, `/wallet-card`, `/wallet-cashout`
- `/bnpl`, `/flex-card-repay`, `/agents` (and web paths `/wallet/*`, `/flex-card/repay`, `/agents/apply` mapped in `nativePath.ts`)

Phase 3 migration inventory marks these features **BLOCKED** in-app; checkout uses Stripe card, not wallet.

## eSIM — deferred

| Route | Status |
|-------|--------|
| `/esim` | **DEFERRED** (Phase 3B): intentional placeholder — no plans, prices, or QR UI until provider is ready |

Registered in root layout for deep links; not part of primary buyer/seller flows.