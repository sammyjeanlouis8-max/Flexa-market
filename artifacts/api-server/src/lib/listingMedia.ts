import { sql, type SQLWrapper } from "drizzle-orm";
import { db, favoritesTable, listingsTable } from "@workspace/db";
import {
  cleanListingImages,
  hasUsableListingImage,
  isDisplayableListingImageUrl,
  keepPublicListingsWithPhotos,
} from "./listingImageUrls";

export {
  cleanListingImages,
  hasUsableListingImage,
  isDisplayableListingImageUrl,
  keepPublicListingsWithPhotos,
};

/**
 * Conservative SQL prefilter. JavaScript validates URLs in full after reading
 * them. Never mark a legacy row removed just because its URL needs trimming or
 * its storage path uses uppercase letters (both are accepted by the decoder).
 */
export function listingHasUsableImageSql(images: SQLWrapper = listingsTable.images) {
  return sql<boolean>`EXISTS (
    SELECT 1
    FROM unnest(${images}) AS raw_image
    CROSS JOIN LATERAL (
      SELECT regexp_replace(raw_image, '^[[:space:]]+|[[:space:]]+$', '', 'g') AS listing_image
    ) AS normalized
    WHERE listing_image <> ''
      AND listing_image NOT ILIKE '%placehold.co%'
      AND listing_image NOT ILIKE '%via.placeholder.com%'
      AND (
        listing_image ~* '^https?://[^[:space:]]+'
        OR listing_image ~* '^/api/storage/objects/.+'
        OR listing_image ~* '^/objects/.+'
        OR listing_image ~* '^/api/storage/wasabi-image[?][^#]*=[^&#]+'
      )
  )`;
}

/**
 * Hide legacy rows that were created before media was enforced. We keep the
 * row for audit/order references, but it is removed from every marketplace
 * surface and any saved copy is cleared.
 */
export async function runListingMediaCleanup(): Promise<number> {
  const removed = await db
    .update(listingsTable)
    .set({ status: "removed", isBoosted: false })
    .where(sql`
      ${listingsTable.status} = 'available'
      AND NOT (${listingHasUsableImageSql()})
    `)
    .returning({ id: listingsTable.id });

  if (removed.length > 0) {
    await db
      .delete(favoritesTable)
      .where(sql`${favoritesTable.listingId} IN (${sql.join(removed.map(({ id }) => sql`${id}`), sql`, `)})`);
  }

  return removed.length;
}
