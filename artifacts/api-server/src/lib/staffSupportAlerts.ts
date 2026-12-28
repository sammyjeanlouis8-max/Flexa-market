import { db, notificationsTable } from "@workspace/db";
import { sql } from "drizzle-orm";
import { sendPushToUser } from "./push";
import { sendExpoPushToUser } from "./expo-push";
import { logger } from "./logger";

export const supportAlertBudgetSchema = `
CREATE TABLE IF NOT EXISTS staff_support_alert_budgets (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  emitted SMALLINT NOT NULL CHECK (emitted BETWEEN 0 AND 2)
);
`;

export function nextSupportAlertBudget(hasUnread: boolean, previous: number | null) {
  // Legacy unread notices had no counter: suppress until they are read.
  const emitted = hasUnread ? (previous ?? 2) : 0;
  return { allowPush: emitted < 2, emitted: Math.min(2, emitted + 1) };
}

type StaffAlert = {
  userId: number;
  actorId: number;
  threadId: number;
  type: "support" | "support_assignment";
  title: string;
  body: string;
};

/** Always retain the bell notification. Reserve at most two audible pushes
 * per recipient until all their support notices are read. Lock across workers. */
export async function notifyStaffSupport(alert: StaffAlert): Promise<void> {
  try {
    const { notice, allowPush } = await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(704901, ${alert.userId})`);
      const result = await tx.execute(sql`SELECT
        EXISTS(SELECT 1 FROM notifications WHERE user_id=${alert.userId}
          AND is_read=false AND type IN ('support','support_assignment')) AS has_unread,
        (SELECT emitted FROM staff_support_alert_budgets WHERE user_id=${alert.userId}) AS emitted`);
      const state = result.rows[0];
      const decision = nextSupportAlertBudget(state?.has_unread === true,
        state?.emitted == null ? null : Number(state.emitted));
      const [notice] = await tx.insert(notificationsTable).values({
        userId: alert.userId, actorId: alert.actorId, referenceId: alert.threadId,
        type: alert.type, message: alert.body,
      }).returning({ id: notificationsTable.id });
      await tx.execute(sql`INSERT INTO staff_support_alert_budgets(user_id, emitted)
        VALUES(${alert.userId}, ${decision.emitted})
        ON CONFLICT(user_id) DO UPDATE SET emitted=EXCLUDED.emitted`);
      return { notice, allowPush: decision.allowPush };
    });
    if (!allowPush) return;
    // Reuse the exact same transports, device tokens and existing channel as chat.
    const url = `/admin/live-support?thread=${alert.threadId}`;
    await Promise.all([
      sendPushToUser(alert.userId, { title: alert.title, body: alert.body, url, tag: `support-${alert.threadId}` }),
      sendExpoPushToUser(alert.userId, {
        title: alert.title, body: alert.body, sound: "default",
        channelId: "flexa-messages", priority: "high",
        data: { url, notificationId: notice.id, intendedUserId: alert.userId },
      }),
    ]);
  } catch (err) {
    logger.warn({ err, userId: alert.userId, threadId: alert.threadId }, "Staff support alert failed");
  }
}
