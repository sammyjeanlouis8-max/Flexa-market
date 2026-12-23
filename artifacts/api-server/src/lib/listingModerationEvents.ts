import { desc, eq, sql } from "drizzle-orm";
import { db, listingModerationEventsTable } from "@workspace/db";
import { logger } from "./logger";

export type ListingModerationEventName =
  | "ai_pass"
  | "ai_manual_review"
  | "ai_rejected"
  | "ai_technical_retry"
  | "ai_technical_manual_review"
  | "admin_approved"
  | "admin_rejected"
  | "admin_retry_ai"
  | "content_changed"
  | "stale_ai_result_discarded";

export async function recordListingModerationEvent(input: {
  listingId: number;
  event: ListingModerationEventName;
  actorId?: number | null;
  reason?: string | null;
  details?: Record<string, unknown> | null;
}): Promise<void> {
  try {
    await db.insert(listingModerationEventsTable).values({
      listingId: input.listingId,
      event: input.event,
      actorId: input.actorId ?? null,
      reason: input.reason ?? null,
      details: (input.details ?? null) as any,
    });
  } catch (err) {
    // The audit trail must never break the moderation flow itself.
    logger.warn({ err, listingId: input.listingId, event: input.event }, "listing moderation event write failed");
  }
}

export async function listListingModerationEvents(listingId: number, limit = 100) {
  return db
    .select()
    .from(listingModerationEventsTable)
    .where(eq(listingModerationEventsTable.listingId, listingId))
    .orderBy(desc(listingModerationEventsTable.createdAt), desc(listingModerationEventsTable.id))
    .limit(Math.max(1, Math.min(limit, 500)));
}

/**
 * Content fingerprint computed IN SQL so that the value read with the listing and the
 * value checked in the guarded UPDATE are produced by the exact same expression.
 * Any seller edit (title, description, images, category) changes it, so a stale AI
 * result can never overwrite newer content.
 */
export const LISTING_CONTENT_HASH_SQL = sql`md5(
  coalesce(listings.title, '') || '|' ||
  coalesce(listings.description, '') || '|' ||
  coalesce(array_to_string(listings.images, ','), '') || '|' ||
  coalesce(listings.category_id::text, '')
)`;
