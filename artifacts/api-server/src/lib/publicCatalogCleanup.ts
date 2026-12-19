import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";

/**
 * Hide QA fixtures and repair obvious catalog defects that shoppers can see.
 * Safe to run on every boot: statements are idempotent.
 */
export async function runPublicCatalogCleanup(): Promise<void> {
  const qa = await db.execute(sql`
    UPDATE listings
    SET
      status = 'removed',
      moderation_status = 'rejected',
      moderation_reason = 'Retired QA listing',
      moderation_source = 'system',
      moderated_at = NOW(),
      is_boosted = false,
      lifecycle_status = 'archived'
    WHERE status = 'available'
      AND (
        title ~* '(^|[^[:alnum:]])(qa|audit[0-9]*|test listing|batch[0-9]+[[:space:]]+test)([^[:alnum:]]|$)'
        OR coalesce(description, '') ~* '(do not purchase|parity capture|safe to ignore|qa audit listing|temporary listing for android)'
      )
  `);

  await db.execute(sql`
    UPDATE listings
    SET title = btrim(regexp_replace(title, '[[:space:]]+', ' ', 'g'))
    WHERE title <> btrim(regexp_replace(title, '[[:space:]]+', ' ', 'g'))
  `);

  await db.execute(sql`
    UPDATE listings
    SET delivery_method = 'motorcycle'
    WHERE status = 'available'
      AND delivery_method IS NULL
      AND lower(coalesce(country, '')) IN ('haiti', 'ht', 'haïti')
  `);

  await db.execute(sql`
    UPDATE listings AS l
    SET
      category_id = fashion.id,
      subcategory_id = mens.id
    FROM categories AS fashion, categories AS mens, categories AS current_cat
    WHERE l.id = 102
      AND fashion.slug = 'fashion'
      AND mens.slug = 'mens-clothing'
      AND current_cat.id = l.category_id
      AND current_cat.slug IN ('books-education', 'magazines')
      AND l.title ILIKE '%tank top%'
  `);

  await db.execute(sql`
    UPDATE listings
    SET description = regexp_replace(
      description,
      E'\\n+✅ Depo 500GB pou jwèt[\\s\\S]*$',
      '',
      'n'
    )
    WHERE id = 73
      AND title ILIKE '%ventilateur%'
      AND description ILIKE '%Depo 500GB pou jwèt%'
  `);

  const hidden = Number((qa as { rowCount?: number }).rowCount ?? 0);
  if (hidden > 0) {
    logger.warn({ hidden }, "Public catalog cleanup retired QA listings");
  }
}
