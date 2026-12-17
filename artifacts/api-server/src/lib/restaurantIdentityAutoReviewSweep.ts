/**
 * Auto-approve restaurant identity verifications after the 5-minute review window.
 * Safe under retries / multi-worker: only rows still `pending_review` flip.
 */
import { and, eq, lte, sql } from "drizzle-orm";
import {
  db,
  restaurantIdentityVerificationsTable,
  restaurantsTable,
  restaurantModerationLogsTable,
} from "@workspace/db";
import { logger } from "./logger";
import {
  RESTAURANT_IDENTITY_AUTO_REVIEW_MS,
  restaurantIdentityReviewNow,
} from "./restaurantIdentityAutoReview";
import { notifyRestaurantReview } from "./restaurantReviewNotify";

const BATCH_LIMIT = 50;

export async function sweepRestaurantIdentityAutoReviews(
  now: Date = restaurantIdentityReviewNow(),
): Promise<{ scanned: number; approved: number; races: number }> {
  const cutoff = new Date(now.getTime() - RESTAURANT_IDENTITY_AUTO_REVIEW_MS);
  const due = await db
    .select({
      id: restaurantIdentityVerificationsTable.id,
      restaurantId: restaurantIdentityVerificationsTable.restaurantId,
      userId: restaurantIdentityVerificationsTable.userId,
      createdAt: restaurantIdentityVerificationsTable.createdAt,
    })
    .from(restaurantIdentityVerificationsTable)
    .where(and(
      eq(restaurantIdentityVerificationsTable.status, "pending_review"),
      lte(restaurantIdentityVerificationsTable.createdAt, cutoff),
    ))
    .orderBy(restaurantIdentityVerificationsTable.createdAt)
    .limit(BATCH_LIMIT);

  let approved = 0;
  let races = 0;

  for (const row of due) {
    try {
      const updated = await db
        .update(restaurantIdentityVerificationsTable)
        .set({
          status: "verified",
          rejectionReason: null,
          reviewedBy: null,
          reviewedAt: now,
          updatedAt: now,
        } as any)
        .where(and(
          eq(restaurantIdentityVerificationsTable.id, row.id),
          eq(restaurantIdentityVerificationsTable.status, "pending_review"),
        ))
        .returning({ id: restaurantIdentityVerificationsTable.id });

      if (!updated.length) {
        races += 1;
        continue;
      }

      const [restaurant] = await db
        .update(restaurantsTable)
        .set({
          identityStatus: "verified",
          identityRejectionReason: null,
          updatedAt: now,
        } as any)
        .where(and(
          eq(restaurantsTable.id, row.restaurantId),
          sql`${restaurantsTable.identityStatus} IN ('pending_review', 'unverified')`,
        ))
        .returning({
          id: restaurantsTable.id,
          name: restaurantsTable.name,
          ownerId: restaurantsTable.ownerId,
        });

      await db.insert(restaurantModerationLogsTable).values({
        restaurantId: row.restaurantId,
        actorId: row.userId,
        action: "identity_auto_verified",
        details: "Approved by automatic 5-minute identity review",
      });

      const ownerId = restaurant?.ownerId ?? row.userId;
      const businessName = restaurant?.name || "Restaurant";
      void notifyRestaurantReview({
        ownerId,
        restaurantId: row.restaurantId,
        businessName,
        kind: "identity",
        event: "approved",
      });

      approved += 1;
    } catch (err) {
      logger.warn({ err, idvId: row.id }, "restaurant identity auto-review item failed");
    }
  }

  if (due.length > 0) {
    logger.info(
      { scanned: due.length, approved, races },
      "restaurant identity auto-review sweep",
    );
  }

  return { scanned: due.length, approved, races };
}
