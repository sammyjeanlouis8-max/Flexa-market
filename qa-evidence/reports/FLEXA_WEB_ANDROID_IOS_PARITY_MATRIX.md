# Flexa Web ↔ Android ↔ iOS Parity Matrix

**Starting commit:** `522bed80479221e5adf574501554e81bf469e06a`

Status codes: PASS | FAIL | PARTIAL | BLOCKED | NOT TESTED | NOT APPLICABLE

## High-priority feature rows (validated or corrected this branch)

| Screen ID | Module | Screen | Website | Android/iOS route | Backend | Result | Evidence |
|---|---|---|---|---|---|---|---|
| MKT-SELL | Market | Add Product | `/sell` | `/sell` | POST `/api/listings` | PARTIAL→improved | Camera + draft + empty stock (code) |
| DIG-HOME | Digital | Digital home | `/services/digital` | `/services/digital` | GET listings | PARTIAL | New native screen (NOT TESTED on device) |
| DIG-SELL | Digital | Create Gig | `/services/digital/sell` | `/services/digital/sell` | POST listings draft | PARTIAL | NativePhotoField + draft (NOT TESTED on device) |
| DIG-DET | Digital | Gig detail | `/services/digital/:id` | `/services/digital/[id]` | GET listing | PARTIAL | New native screen |
| WH-NEW | Wholesale | Add product | `/wholesale/seller` | `/wholesale/seller/new` | POST products | PARTIAL | Stock default cleared earlier |
| BEA-FAV | Beauty | Favorites | `/beauty/favorites` | `/beauty/favorites` | GET/POST/DELETE favorites | PARTIAL | New native + shell fix |
| AP-ADD | Auto Parts | Add Product | `/autoparts/add-product` | `/autoparts/add-product` | listings/publish | PARTIAL | On main #343; stock empty default this PR |
| BEA-PORT | Beauty | Portfolio | `/beauty/center/:id/portfolio` | `/beauty/center-portfolio` | portfolio API | PARTIAL | Web Wasabi fixed on main #344; native already upload |
| SVC-PORT | Services | Portfolio | `/services/center/:id/portfolio` | `/services/center-portfolio` | portfolio API | PARTIAL | Same |

## Intentionally restricted (NOT APPLICABLE as missing)
| Feature | Reason |
|---|---|
| FM Card / MonCash / Wallet cashout / Loans / BNPL on store builds | Platform payment policy |
| Digital checkout | Explicitly disabled (`checkoutEnabled: false`) |
| Wholesale card checkout | Chat-only B2B model |

## Broad coverage estimate (honest)
| Platform | Applicable mapped features sampled | Passed with evidence | Score |
|---|---:|---:|---|
| Android | Inventory only this run | Code-level corrections only | **NOT CLAIMED** |
| iOS | Inventory only this run | Code-level corrections only | **NOT CLAIMED** |

Do not treat inventory existence as PASS. Device/emulator interactive matrices remain **NOT TESTED** for most rows in this environment.
