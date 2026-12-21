# Flexa Auto Parts — Web ↔ Native parity matrix

Base: `main` @ merge time of this PR. Status values: **implemented**, **incomplete**, **missing**, **broken**, **unverified**.

| Feature | Web | Native | Notes |
|---|---|---|---|
| Dedicated Home tab + Stores tab routes | implemented | implemented | Shell tabs Home `/autoparts`, Stores `/autoparts/stores` |
| Dark green header + Back + logo + title | implemented | implemented | Title fixed to **Flexa Auto Parts** |
| Favorites icon | implemented | implemented | `/saved` |
| Cart icon + count | incomplete | implemented | Native uses `CartContext.count`; web has cart link (count unverified) |
| My Garage tab | implemented | implemented | Truck icon; favorites no longer hijack garage |
| Promo banner + Explore Parts | implemented | implemented | Bundled hero photo |
| Search bar (text / brand / OEM via q) | implemented | implemented | Routes to categories search |
| Search by Photo / Barcode / QR cards | implemented | implemented | Native `/smart-scan?mode=` |
| Smart Scan camera + picker + permissions | implemented | implemented | QR external URLs blocked |
| Shop by Vehicle (make/model/year/engine/trim) | incomplete | implemented | Curated make/model catalog + free-text engine/trim |
| VIN decode | implemented | implemented | Garage calls the NHTSA vPIC proxy. Live provider responses remain unverified. |
| OEM cross-reference | unverified | unverified | The API searches stored OEM/MPN identifiers. VIN decoding does not supply replacement part numbers or confirm fitment. |
| Popular Categories (API + photos) | implemented | implemented | First 10; See All uses real count |
| Category → filtered products | implemented | implemented | API search now filters `category`/`c` |
| Nearby stores (approved only) | implemented | implemented | No fabricated stores; no Haiti hardcode |
| Manual country when location unknown | incomplete | implemented | Location note when country unset |
| Store details / call / message / directions | incomplete | incomplete | Details route exists; directions/GPS sort unverified |
| Merchant registration | incomplete | incomplete | Native: name/logo/GPS/hours/delivery + identity note; docs/selfie flow unverified |
| Identity verification privacy | implemented (server docs keys) | incomplete | Native notes only; upload of private docs unverified |
| Seller dashboard / inventory / add-edit product | implemented | implemented | Existing center/add-product/inventory |
| Request a Part + offers | incomplete | incomplete | Form expanded; offer compare/notifications unverified |
| Product detail (gallery, OEM, condition, message, cart) | implemented | incomplete | Message/seller present; full field parity unverified |
| Checkout Stripe-only (no FM wallet in Autoparts) | implemented | unverified | Relies on existing `/cart` + `/checkout` |
| Admin moderation / analytics | implemented (API) | missing native UI | Admin remains web/staff |
| i18n en/fr/ht/es | implemented | incomplete | New keys in en/fr; ht/es fall back to en |
| Entry from Flexa menu | implemented | implemented | Drawer → `/autoparts` native route (not WebView) |

## Category reconciliation

Existing production slugs preserved (no ID replacement):

`braking`, `suspension`, `batteries`, `lubricants`, `tires`, `filters`, `lighting`, `electrical`, `engine`, `accessories`, `transmission`, `cooling`, `fuel`, `exhaust`, `steering`, `body`, `interior`, `wipers`, `tools`, `other`.

Requested **Air Conditioning** / **Car Care** are not separate production slugs; use `cooling`/`electrical` and `accessories`/`other` until admin adds categories without rewriting IDs.

## Entry-point finding

Native Expo Router owns `/autoparts` under `artifacts/mobile/app/autoparts/`. Drawer and gate open that route. Production device screenshots showing Safari/`flexamarket.com` indicate some users still hit the **website/WebView**, not the corrected native module — rebuild/redeploy of the native app is required for devices to pick up these screens.
