# Wholesale image mismatch — root cause

**Date:** 2026-12-05 (America/New_York)

## Verdict

**Incorrect database associations** on Super Admin Fanfan (`sellerId = 1`) wholesale products.  
Not native image-fallback logic. Not API field remapping.

## Evidence

| Product ID | Title | Stored `images[0]` | Actual photo content |
|---:|---|---|---|
| 4 | Haitian black beans 25lb | `…/o5ot6blp1maek4kicwbs.jpg` | PlayStation 4 (same URL as marketplace listing **#70**) |
| 1 | Rice 50lb bags | `…/o5ot6blp1maek4kicwbs.jpg` | Same PS4 URL (shared) |
| 3 | Portland cement bags 42.5kg | `…/bptexgrrl5p5cubnpjsc.jpg` | Massage / wellness device photo |
| 2 | Cooking oil cartons (12×1L) | `…/fdv4anltcod3upvwqft1.jpg` | Unrelated retail photo (Fanfan QA seed) |

API payload returns `images` exactly as stored (`artifacts/api-server/src/routes/wholesale.ts` maps `images: row.images ?? []`).  
Native hub renders `p.images?.[0]` directly (`app/wholesale/index.tsx`).

## Correction applied (safe)

Archived **only** Fanfan-owned wholesale products `1–4` (`status=archived`).  

- Removes mismatched imagery from the **public** Haiti wholesale catalog  
- Does **not** upload replacement grocery sample images  
- Does **not** modify third-party seller / customer records  

Public catalog count after archive: **0** active Haiti wholesale products (until legitimate depot stock is published with correct photos).

## Not done

- No new sample grocery catalog published to production  
- No EAS build  
