/**
 * Grouped, de-duplicated admin notification for the manual-review queue.
 *
 * Contract (anti-spam):
 *  - ONE notification per "active" queue, no matter how many products join it.
 *  - The inactive→active transition is a single atomic statement
 *    (INSERT … ON CONFLICT … DO UPDATE … WHERE active = false RETURNING), so two API
 *    instances racing on the same state send exactly one notification.
 *  - When the queue empties the state is reset, so the next arrival notifies again.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, listingsTable, usersTable, notificationsTable, adminReviewQueueNoticeTable } from "@workspace/db";
import { logger } from "./logger";
import { ensureSystemNotificationsUserId } from "./listingModerationNotify";

export const ADMIN_REVIEW_QUEUE_SCOPE = "global";
export const ADMIN_REVIEW_QUEUE_NOTIFICATION_TYPE = "admin_review_queue";

export async function countManualReviewQueue(): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(listingsTable)
    .where(and(
      eq(listingsTable.moderationStatus, "pending"),
      eq(listingsTable.aiReviewState, "manual_review"),
    ));
  return Number(row?.n ?? 0);
}

async function notifyAdmins(count: number): Promise<number> {
  const admins = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(inArray(usersTable.role, ["admin", "superadmin", "moderator"]));
  if (!admins.length) return 0;
  const systemUserId = await ensureSystemNotificationsUserId();
  const message =
    count === 1
      ? "1 product is waiting for manual review in the moderation queue."
      : `${count} products are waiting for manual review in the moderation queue.`;
  await db.insert(notificationsTable).values(
    admins.map((a) => ({
      userId: a.id,
      actorId: systemUserId,
      type: ADMIN_REVIEW_QUEUE_NOTIFICATION_TYPE,
      listingId: null,
      message,
      isRead: false,
    })) as any,
  );
  return admins.length;
}

/**
 * Re-evaluate the queue and send AT MOST one grouped notification.
 * Safe to call after every change that can alter the queue (idempotent).
 */
export async function syncAdminReviewQueueNotice(): Promise<{
  pending: number;
  notified: boolean;
  recipients: number;
}> {
  const pending = await countManualReviewQueue();
  const scope = ADMIN_REVIEW_QUEUE_SCOPE;

  if (pending === 0) {
    // Queue emptied → reset so the next arrival notifies again.
    await db
      .insert(adminReviewQueueNoticeTable)
      .values({ scope, active: false, pendingCount: 0 })
      .onConflictDoUpdate({
        target: adminReviewQueueNoticeTable.scope,
        set: { active: false, pendingCount: 0, updatedAt: new Date() },
      });
    return { pending, notified: false, recipients: 0 };
  }

  // Atomic claim: only the caller that flips active=false → true gets a row back.
  const claimed = await db
    .insert(adminReviewQueueNoticeTable)
    .values({ scope, active: true, pendingCount: pending, notifiedAt: new Date() })
    .onConflictDoUpdate({
      target: adminReviewQueueNoticeTable.scope,
      set: { active: true, pendingCount: pending, notifiedAt: new Date(), updatedAt: new Date() },
      setWhere: eq(adminReviewQueueNoticeTable.active, false),
    })
    .returning({ scope: adminReviewQueueNoticeTable.scope });

  if (!claimed.length) {
    // Already active: only refresh the count — no new notification.
    await db
      .update(adminReviewQueueNoticeTable)
      .set({ pendingCount: pending, updatedAt: new Date() })
      .where(eq(adminReviewQueueNoticeTable.scope, scope));
    return { pending, notified: false, recipients: 0 };
  }

  try {
    const recipients = await notifyAdmins(pending);
    return { pending, notified: true, recipients };
  } catch (err) {
    logger.warn({ err }, "admin review queue notification failed");
    // Release the claim so a later sync can retry instead of staying silent forever.
    await db
      .update(adminReviewQueueNoticeTable)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(adminReviewQueueNoticeTable.scope, scope));
    return { pending, notified: false, recipients: 0 };
  }
}
