# Listing publish flow — executed evidence

**Verdict:** `PASS`  
**Listing ID (deleted after test):** 169

## Critical path
```json
{
  "wasabi_upload": "PASS",
  "listing_create_pg": "PASS",
  "media_review_gate": "PASS",
  "media_approve": "PASS",
  "public_images": "PASS",
  "feed_discovery": "PASS"
}
```

## Totals
PASS 13 / FAIL 0 / STEPS 13

## Key finding
Listing moderation can be `approved` while **media review** still pending — public `images` stay `[]` and feed discovery fails until `POST /admin/media-reviews/:id/decide` with `decision=approved` (or automated sweep approval).

Wasabi object key persisted and served as PNG magic bytes. PostgreSQL persistence proven via GET after POST.
