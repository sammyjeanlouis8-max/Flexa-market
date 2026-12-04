# Task 2 — Confirm PR #365 includes required UI/functional corrections

**PR:** https://github.com/sammyjeanlouis8-max/Flexa-market/pull/365  
**Tip SHA:** `f48403df0141777bead90ad0cbd6e8e92e90cb05`  
**Base:** #364 / `cursor/native-p0-listing-country-9d45`

## Included
| Area | Status |
|------|--------|
| Listing PDP country query | Yes (via #364 base) |
| `/listings/[id]` route alias | Yes |
| Media / Wasabi URL helper | Yes |
| Home Deliver to / Admin View | Yes (prior commits on branch) |
| Wallet/FM Card inaccessible | Yes — WalletUnavailable + drawer/deeplink remap |
| Stripe checkout (no wallet pay) | Yes |
| Wholesale/Restaurant/Beauty/Services/Autoparts native trees | Yes (integrated this turn) |
| Metro bundle | Verified locally iOS+Android export OK |

## Gaps / caveats
- Production module endpoints often return COUNTRY_REQUIRED or empty; wholesale web path returned nginx 403 in screenshot pass
- Full device E2E of every module screen still depends on finished EAS APK/IPA install
- Green CI alone is **not** treated as validation
