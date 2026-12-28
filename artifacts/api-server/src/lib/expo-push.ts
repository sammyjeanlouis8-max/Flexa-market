import { db, expoPushTokensTable, usersTable, notificationsTable } from "@workspace/db";
import { and, eq, ne } from "drizzle-orm";
import { logger } from "./logger";
import { sendApnsToTokensWithResults, type ApnsPayload } from "./apns";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export type ExpoPushPayload = {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  badge?: number;
  channelId?: string;
  /** Expo delivery priority: "default" | "normal" | "high" */
  priority?: "default" | "normal" | "high";
  /** Seconds before Expo drops an undelivered notification (max 2419200) */
  ttl?: number;
};

export type PushSendSummary = {
  devicesFound: number;
  attemptedDevices: number;
  acceptedDevices: number;
  failedDevices: number;
  skippedByPreference: boolean;
};

function isExpoPushToken(token: string): boolean {
  return (
    token.startsWith("ExponentPushToken[") ||
    token.startsWith("ExpoPushToken[")
  );
}

/** Raw APNs device tokens are stored with an "apns:" prefix. */
export function isApnsToken(token: string): boolean {
  return token.startsWith("apns:");
}

/** Keep the newest token of each kind for one install. Rows without a device id stay eligible. */
export function newestPushRowsPerDevice<T extends { token: string; deviceId?: string | null; updatedAt?: Date | string | null }>(
  rows: T[],
): T[] {
  const newest = new Map<string, T>();
  const unbound: T[] = [];
  for (const row of rows) {
    if (!row.deviceId) {
      unbound.push(row);
      continue;
    }
    const key = `${row.deviceId}:${isApnsToken(row.token) ? "apns" : "expo"}`;
    const previous = newest.get(key);
    const rowTime = row.updatedAt ? new Date(row.updatedAt).getTime() : 0;
    const previousTime = previous?.updatedAt ? new Date(previous.updatedAt).getTime() : 0;
    if (!previous || rowTime >= previousTime) newest.set(key, row);
  }
  return [...unbound, ...newest.values()];
}

/** Pair each successful Expo ticket with the token at the same send index. */
export function expoReceiptTargets(
  tickets: Array<{ status?: string; id?: string } | null | undefined>,
  tokens: string[],
): { ticketIds: string[]; tokens: string[] } {
  const ticketIds: string[] = [];
  const mapped: string[] = [];
  for (let i = 0; i < tickets.length; i++) {
    const ticket = tickets[i];
    if (ticket?.status === "ok" && ticket.id && tokens[i]) {
      ticketIds.push(ticket.id);
      mapped.push(tokens[i]);
    }
  }
  return { ticketIds, tokens: mapped };
}

/**
 * Send an Expo push notification to every device a user has registered.
 * Prunes dead tokens (DeviceNotRegistered). Never throws — errors are
 * logged only, so a push failure never blocks the request that triggered it.
 */
export async function sendExpoPushToUser(
  userId: number,
  payload: ExpoPushPayload,
): Promise<PushSendSummary> {
  const summary: PushSendSummary = {
    devicesFound: 0,
    attemptedDevices: 0,
    acceptedDevices: 0,
    failedDevices: 0,
    skippedByPreference: false,
  };
  try {
    const rows = await db
      .select()
      .from(expoPushTokensTable)
      .where(eq(expoPushTokensTable.userId, userId));

    summary.devicesFound = rows.length;
    if (rows.length === 0) return summary;

    const [user] = await db
      .select({ notifyPush: usersTable.notifyPush })
      .from(usersTable)
      .where(eq(usersTable.id, userId));

    if (user && user.notifyPush === false) {
      summary.skippedByPreference = true;
      return summary;
    }

    // Badge: default to the user's unread notification count so the app
    // icon shows a number (like WhatsApp) on every push.
    let badge = payload.badge;
    if (badge === undefined) {
      try {
        const unread = await db
          .select({ id: notificationsTable.id })
          .from(notificationsTable)
          .where(and(eq(notificationsTable.userId, userId), eq(notificationsTable.isRead, false)));
        badge = unread.length;
      } catch {
        /* badge is cosmetic — never block the push */
      }
    }

    // Always stamp intended recipient so clients can refuse cross-account
    // leftovers without relying on client filtering alone.
    const securedData: Record<string, unknown> = {
      ...(payload.data ?? {}),
      intendedUserId: userId,
    };

    // Revalidate ownership immediately before dispatch: only tokens still
    // bound to this userId are eligible (account switch / logout may have
    // transferred or deleted rows between the initial select and send).
    // Never fall back to the stale first select — empty means do not send.
    const liveRows = await db
      .select()
      .from(expoPushTokensTable)
      .where(eq(expoPushTokensTable.userId, userId));
    const deliveryRows = newestPushRowsPerDevice(liveRows);
    summary.devicesFound = deliveryRows.length;
    if (deliveryRows.length === 0) return summary;

    // ── APNs (native Swift app) ────────────────────────────────────────────
    const apnsRows = deliveryRows.filter((r) => isApnsToken(r.token));
    const acceptedApnsDeviceIds = new Set<string>();
    if (apnsRows.length > 0) {
      const apnsPayload: ApnsPayload = {
        title: payload.title,
        body: payload.body,
        badge,
        sound: payload.sound ?? "default",
        data: securedData,
        collapseId: payload.channelId,
      };
      const rawTokens = apnsRows.map((r) => r.token.slice("apns:".length));
      const apnsResult = await sendApnsToTokensWithResults(rawTokens, apnsPayload);
      const accepted = new Set(apnsResult.acceptedTokens);
      for (const row of apnsRows) {
        if (row.deviceId && accepted.has(row.token.slice("apns:".length))) {
          acceptedApnsDeviceIds.add(row.deviceId);
        }
      }
      summary.attemptedDevices += apnsResult.attempted;
      summary.acceptedDevices += apnsResult.accepted;
      summary.failedDevices += apnsResult.failed;
      for (const t of apnsResult.dead) {
        await db.delete(expoPushTokensTable)
          .where(and(eq(expoPushTokensTable.token, `apns:${t}`), eq(expoPushTokensTable.userId, userId)))
          .catch(() => {});
      }
    }

    // ── Expo push (managed / React Native app) ─────────────────────────────
    // A managed iPhone can now register both APNs and Expo. Do not send a
    // second alert when APNs accepted the first; preserve Expo as a fallback.
    // The APNs request yielded, so re-check the remaining tokens' ownership.
    const expoRows = apnsRows.length
      ? newestPushRowsPerDevice(await db.select().from(expoPushTokensTable)
          .where(eq(expoPushTokensTable.userId, userId)))
      : deliveryRows;
    const validTokens = expoRows.filter((r) =>
      isExpoPushToken(r.token) && (!r.deviceId || !acceptedApnsDeviceIds.has(r.deviceId)),
    );
    if (validTokens.length === 0) return summary;

    const messages = validTokens.map((r) => ({
      to: r.token,
      title: payload.title,
      body: payload.body,
      data: securedData,
      sound: payload.sound ?? "default",
      badge,
      channelId: payload.channelId ?? "default",
      priority: payload.priority ?? "high",
      ...(payload.ttl !== undefined ? { ttl: payload.ttl } : {}),
    }));
    summary.attemptedDevices += messages.length;

    logger.info(
      { userId, tokenCount: messages.length },
      "[expo-push] Sending push notification",
    );

    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "Accept-encoding": "gzip, deflate",
      },
      body: JSON.stringify(messages),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      logger.warn(
        { status: res.status, userId, body },
        "[expo-push] HTTP error from Expo push service",
      );
      summary.failedDevices += messages.length;
      return summary;
    }

    const json: any = await res.json().catch(() => null);
    logger.info({ userId, expoResponse: json }, "[expo-push] Expo push send response");

    if (!json?.data) {
      summary.failedDevices += messages.length;
      return summary;
    }

    const toDelete: string[] = [];
    const receiptTargets = expoReceiptTargets(json.data, validTokens.map((r) => r.token));
    const ticketIds = receiptTargets.ticketIds;

    for (let i = 0; i < json.data.length; i++) {
      const ticket = json.data[i];
      if (ticket?.status === "ok" && ticket?.id) {
        summary.acceptedDevices += 1;
      } else if (ticket?.status === "error") {
        summary.failedDevices += 1;
        const errCode = ticket?.details?.error;
        logger.warn(
          { userId, errCode, ticketStatus: ticket?.status ?? null },
          "[expo-push] Ticket error from Expo",
        );
        if (errCode === "DeviceNotRegistered") {
          toDelete.push(validTokens[i].token);
        }
      } else {
        summary.failedDevices += 1;
      }
    }

    for (const token of toDelete) {
      await db
        .delete(expoPushTokensTable)
        .where(and(eq(expoPushTokensTable.token, token), eq(expoPushTokensTable.userId, userId)))
        .catch(() => {});
      logger.info(
        { userId },
        "[expo-push] Pruned dead token",
      );
    }

    // ── Async receipt check (3 min later) ────────────────────────────────────
    // Expo delivers tickets immediately, but the actual FCM/APNs delivery
    // status (e.g. InvalidRegistration, MessageRateExceeded) only appears
    // in receipts ~1-5 minutes later.  We check in the background so we
    // can log FCM-level failures without blocking the request.
    if (ticketIds.length > 0) {
      setTimeout(() => {
        checkExpoReceipts(ticketIds, receiptTargets.tokens, userId).catch(() => {});
      }, 3 * 60 * 1000);
    }
    return summary;
  } catch (err) {
    const uncounted = summary.attemptedDevices - summary.acceptedDevices - summary.failedDevices;
    if (uncounted > 0) summary.failedDevices += uncounted;
    logger.error({ err, userId }, "[expo-push] sendExpoPushToUser unexpected failure");
    return summary;
  }
}

const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

/**
 * Check Expo push receipts ~3 minutes after sending.
 * Receipts reveal FCM/APNs-level delivery errors (InvalidRegistration,
 * MessageRateExceeded, etc.) that are not visible in the initial ticket.
 */
async function checkExpoReceipts(
  ticketIds: string[],
  tokens: string[],
  userId: number,
): Promise<void> {
  try {
    const res = await fetch(EXPO_RECEIPTS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ ids: ticketIds }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status, userId }, "[expo-push] receipt HTTP error");
      return;
    }
    const json: any = await res.json().catch(() => null);
    if (!json?.data) return;

    const toDelete: string[] = [];
    for (const [id, receipt] of Object.entries(json.data as Record<string, any>)) {
      if (receipt?.status === "ok") {
        logger.info({ userId, ticketId: id }, "[expo-push] delivery confirmed");
      } else if (receipt?.status === "error") {
        const errCode = receipt?.details?.error;
        logger.error(
          { userId, ticketId: id, errCode, receipt },
          "[expo-push] delivery failed",
        );
        // Find the token that matches this ticket position
        const idx = ticketIds.indexOf(id);
        if (idx >= 0 && errCode === "DeviceNotRegistered") {
          toDelete.push(tokens[idx]);
        }
      }
    }

    for (const token of toDelete) {
      await db
        .delete(expoPushTokensTable)
        .where(and(eq(expoPushTokensTable.token, token), eq(expoPushTokensTable.userId, userId)))
        .catch(() => {});
      logger.info({ userId }, "[expo-push] Pruned dead token (receipt)");
    }
  } catch (err) {
    logger.warn({ err, userId }, "[expo-push] receipt check failed");
  }
}

export async function upsertExpoPushToken(opts: {
  userId: number;
  token: string;
  deviceId?: string | null;
  platform?: string | null;
}): Promise<void> {
  if (!isExpoPushToken(opts.token) && !isApnsToken(opts.token)) return;

  // Token refresh / reinstall / account switch on the same install:
  // retire tokens for this deviceId that belong to a *different* account.
  // Same-user multi-channel rows (Expo + APNs) on one install are preserved.
  // Other devices for the previous account are untouched (different deviceId).
  if (opts.deviceId) {
    await db
      .delete(expoPushTokensTable)
      .where(
        and(
          eq(expoPushTokensTable.deviceId, opts.deviceId),
          ne(expoPushTokensTable.userId, opts.userId),
        ),
      )
      .catch(() => {});
  }

  const existing = await db
    .select()
    .from(expoPushTokensTable)
    .where(eq(expoPushTokensTable.token, opts.token));

  if (existing.length > 0) {
    await db
      .update(expoPushTokensTable)
      .set({
        userId: opts.userId,
        deviceId: opts.deviceId ?? existing[0].deviceId ?? null,
        platform: opts.platform ?? null,
        updatedAt: new Date(),
      })
      .where(eq(expoPushTokensTable.token, opts.token));
  } else {
    await db.insert(expoPushTokensTable).values({
      userId: opts.userId,
      token: opts.token,
      deviceId: opts.deviceId ?? null,
      platform: opts.platform ?? null,
    });
  }

  // A rotated Expo or APNs token must replace the previous token for this
  // install. Leaving the old row sends the same alert twice.
  if (opts.deviceId) {
    const siblings = await db
      .select({ token: expoPushTokensTable.token })
      .from(expoPushTokensTable)
      .where(
        and(
          eq(expoPushTokensTable.userId, opts.userId),
          eq(expoPushTokensTable.deviceId, opts.deviceId),
        ),
      );
    const incomingApns = isApnsToken(opts.token);
    for (const sibling of siblings) {
      if (sibling.token === opts.token) continue;
      if (isApnsToken(sibling.token) !== incomingApns) continue;
      await db
        .delete(expoPushTokensTable)
        .where(and(
          eq(expoPushTokensTable.token, sibling.token),
          eq(expoPushTokensTable.userId, opts.userId),
          eq(expoPushTokensTable.deviceId, opts.deviceId),
        ))
        .catch(() => {});
    }
  }
}

/**
 * Delete a push token only when it belongs to `userId` (ownership check).
 * Optionally also clear all tokens for a deviceId owned by that user.
 * Returns number of rows removed.
 */
export async function deleteExpoPushToken(
  userId: number,
  token?: string | null,
  deviceId?: string | null,
): Promise<number> {
  let deleted = 0;
  if (typeof token === "string" && token.length > 0) {
    const result = await db
      .delete(expoPushTokensTable)
      .where(
        and(
          eq(expoPushTokensTable.userId, userId),
          eq(expoPushTokensTable.token, token),
        ),
      )
      .returning({ id: expoPushTokensTable.id });
    deleted += result.length;
  }
  if (typeof deviceId === "string" && deviceId.length >= 8) {
    const result = await db
      .delete(expoPushTokensTable)
      .where(
        and(
          eq(expoPushTokensTable.userId, userId),
          eq(expoPushTokensTable.deviceId, deviceId),
        ),
      )
      .returning({ id: expoPushTokensTable.id });
    deleted += result.length;
  }
  return deleted;
}

/**
 * Send a new-order alert to the seller AND their store manager (if one exists).
 * Covers both Expo (mobile) and web push so the manager is notified regardless
 * of which device they are on.
 * Use this in all purchase-completion paths so the manager is always in the loop.
 */
export async function sendNewOrderAlertsForSeller(
  sellerId: number,
  payload: ExpoPushPayload,
): Promise<void> {
  const url=String(payload.data?.url??"");
  const order=Number(/^\/orders\/(\d+)$/.exec(url)?.[1]);
  if(!Number.isSafeInteger(order)||order<=0)return;
  try {
    const {claimOrderPush}=await import("./handoffJobs");
    if(await claimOrderPush(sellerId,order)) {
      void sendExpoPushToUser(sellerId,payload);
      const {sendPushToUser}=await import("./push");
      void sendPushToUser(sellerId,{title:payload.title,body:payload.body,url,tag:"new-order-"+order});
    }
  }catch{logger.warn({order},"Could not claim new-order push");}

  // Look up store manager linked to this seller and notify them via both channels
  try {
    const [mgr] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.managedSellerId, sellerId))
      .limit(1);

    if (mgr) {
      const mgrPayload = { ...payload, title: `🏪 ${payload.title}` };

      // Expo push (mobile)
      void sendExpoPushToUser(mgr.id, mgrPayload);

      // Web push (browser / PWA) — lazy import to avoid circular dependency
      import("./push").then(({ sendPushToUser }) => {
        void sendPushToUser(mgr.id, {
          title: mgrPayload.title ?? "New Order",
          body: typeof mgrPayload.body === "string" ? mgrPayload.body : "",
          url: (mgrPayload.data as any)?.url ?? "/manager",
          tag: `mgr-order-${Date.now()}`,
        });
      }).catch(() => {});
    }
  } catch {
    // Non-fatal — manager lookup failure must never block order flow
  }
}
