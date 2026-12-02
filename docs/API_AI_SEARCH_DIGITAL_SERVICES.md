# API — AI Scan, Global Search, Digital Services

All paths are under `/api`.

## Visual search

`POST /listings/visual-search` — **requireAuth**  
Multipart field `image` and/or form fields `barcode`, `qr`, `language`, `mode`.

**mode**
- `search` (default): keywords + description + category + confidence
- `product_suggest`: + optional `title`, `brand`, `model` (visible evidence only)

**Errors:** 400 invalid image/code, 429 rate limit, 503 AI not configured, 504 timeout.

Does not store uploaded images. Events store content hash only.

## Global search

`GET /search/global?q=&country=&modules=&type=&limit=`  
`type`: `text|image|barcode|qr`  
Modules: `market,auto_parts,wholesale,restaurant,beauty,services,digital_services`

Response sections preserve `module`, `recordId`, `price`, `currency`, `country`, `href`.

`POST /search/events/convert` — body `{ searchEventId }` — **requireAuth**

## Search intelligence

`GET /admin/search-intelligence` — **requireAdmin**  
Aggregates only; no private images.

## Digital services

| Method | Path | Auth |
|--------|------|------|
| GET | `/digital-services/launch` | optional |
| GET | `/digital-services/categories` | public |
| GET | `/digital-services/listings` | public published |
| GET | `/digital-services/listings/:id` | public published |
| POST | `/digital-services/freelancer/register` | auth |
| GET/PATCH | `/digital-services/freelancer/me` | auth |
| POST/PATCH | `/digital-services/listings` | auth owner |
| PUT | `/digital-services/listings/:id/packages` | auth owner |
| POST | `/digital-services/orders` | auth; **403 if checkout flag false** |
| POST | `/digital-services/orders/:id/transition` | auth participant/admin |
| GET | `/digital-services/orders/mine` | auth |
| GET | `/digital-services/admin/overview` | admin |

### Order status machine

`awaiting_payment → awaiting_requirements → confirmed → in_progress → delivered → revision_requested|completed`  
Also: `cancelled`, `disputed`, `refunded` with backend-validated transitions.  
No shipping address fields.
