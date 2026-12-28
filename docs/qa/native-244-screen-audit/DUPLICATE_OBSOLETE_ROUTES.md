# Duplicate / obsolete / gated route notes

## Exact Expo route collisions
| Route | Files | Notes |
|---|---|---|
| `/cart` | `app/(tabs)/cart.tsx`, `app/cart.tsx` | Tab entry hidden (`href: null`); root `/cart` is canonical cart |
| `/music` | `app/(tabs)/music.tsx`, `app/music.tsx` | Tab + stack share Music hub |
| `/sell` | `app/(tabs)/sell.tsx`, `app/sell.tsx` | Sell not in bottom tabs |

## Alias redirects (intentional)
| Alias | Target |
|---|---|
| `/login` | `/auth/login` |
| `/saved` | `/favorites` |
| `/driver-dashboard` | driver dashboard surface |
| `/driver-apply` | delivery apply surface |
| `/listings/[id]` | listing detail alias family |

## Obsolete
| Route | File | Notes |
|---|---|---|
| `/admin-hub-OLD` | `app/admin-hub-OLD.tsx` | Legacy filename; `/admin` is canonical Control Center |

## Wallet surfaces (must stay out of primary native UX)
`/wallet`, `/wallet-card`, `/wallet-cashout`, `/wallet-history`, `/wallet-transfer` — files may exist; AppDrawer must not link them. Native checkout remains Stripe card path.

## Deferred / incomplete copy
| Route | Status |
|---|---|
| `/esim` | Intentional deferred empty state (no fake plans) |
| `/music/playlists` | Empty-state copy when API returns no playlists |
| Autoparts fitment empty | Data-dependent empty copy |

## Auth gates observed
| Drawer label | Guest result |
|---|---|
| Offers & Promotions → `/offers` | Redirects to `/auth/login` (negotiation offers API requires token) |
| Messages tab | Login gate |
