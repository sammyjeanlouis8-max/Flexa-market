import { musicEnabled } from "../lib/musicFeature";
import { Router } from "express";
import { db, notificationsTable, usersTable, listingsTable } from "@workspace/db";
import { eq, desc, and, sql } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { publicDisplayName } from "../lib/publicDisplayName";
import { resolveAndOpenNotification } from "../lib/notificationDestination";

const router = Router();
const visibleNotifications = () => musicEnabled() ? undefined :
  sql`(${notificationsTable.type}::text !~* '^music' AND coalesce(${notificationsTable.message}, '') !~* 'Flexa Music|/music/|^🎵 (Plan Artis|Yon moun achte chante)')`;

// GET /api/notifications — auth user's notifications
router.get("/notifications", requireAuth, async (req, res): Promise<void> => {
  const rows = await db
    .select({
      id: notificationsTable.id,
      type: notificationsTable.type,
      isRead: notificationsTable.isRead,
      listingId: notificationsTable.listingId,
      referenceId: notificationsTable.referenceId,
      commentId: notificationsTable.commentId,
      actorId: notificationsTable.actorId,
      message: notificationsTable.message,
      createdAt: notificationsTable.createdAt,
      actorName: usersTable.name,
      actorAvatar: usersTable.avatar,
      listingTitle: listingsTable.title,
      listingImage: listingsTable.images,
    })
    .from(notificationsTable)
    .leftJoin(usersTable, eq(notificationsTable.actorId, usersTable.id))
    .leftJoin(listingsTable, eq(notificationsTable.listingId, listingsTable.id))
    .where(and(visibleNotifications(), eq(notificationsTable.userId, req.userId!)))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(50);

  res.json(rows.map(r => ({
    id: r.id,
    type: r.type,
    isRead: r.isRead,
    listingId: r.listingId,
    referenceId: r.referenceId,
    commentId: r.commentId,
    actorId: r.actorId ?? null,
    message: r.message ?? null,
    createdAt: r.createdAt.toISOString(),
    actorName: publicDisplayName(r.actorName, "Someone"),
    actorAvatar: r.actorAvatar,
    listingTitle: r.listingTitle,
    listingImage: (r.listingImage as string[] | null)?.[0] ?? null,
  })));
});

// GET /api/notifications/unread-count
router.get("/notifications/unread-count", requireAuth, async (req, res): Promise<void> => {
  const rows = await db.select().from(notificationsTable)
    .where(and(visibleNotifications(), eq(notificationsTable.userId, req.userId!), eq(notificationsTable.isRead, false)));
  res.json({ count: rows.length });
});

// POST /api/notifications/read-all
router.post("/notifications/read-all", requireAuth, async (req, res): Promise<void> => {
  await db.update(notificationsTable).set({ isRead: true })
    .where(and(eq(notificationsTable.userId, req.userId!), eq(notificationsTable.isRead, false)));
  res.json({ message: "All marked as read" });
});

/**
 * POST /api/notifications/open
 * Resolve a push or in-app notification to an authorized native destination.
 * Ownership, role, and country isolation are enforced server-side.
 * Marks only the opened notification as read.
 */
router.post("/notifications/open", requireAuth, async (req, res): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Unauthorized", errorCode: "expired" });
    return;
  }
  const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
  try {
    const result = await resolveAndOpenNotification({
      user: req.user,
      payload: body,
      markRead: body.markRead !== false,
    });
    if (!result.ok) {
      const status =
        result.errorCode === "wrong_account" || result.errorCode === "forbidden" || result.errorCode === "country_mismatch"
          ? 403
          : result.errorCode === "invalid" || result.errorCode === "unsupported"
            ? 400
            : 404;
      res.status(status).json({
        ok: false,
        errorCode: result.errorCode,
        notificationId: result.notificationId,
      });
      return;
    }
    res.json(result);
  } catch {
    res.status(503).json({ ok: false, errorCode: "unavailable" });
  }
});

// POST /api/notifications/:id/read
router.post("/notifications/:id/read", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  await db.update(notificationsTable).set({ isRead: true })
    .where(and(eq(notificationsTable.id, id), eq(notificationsTable.userId, req.userId!)));
  res.json({ message: "Marked as read" });
});

// GET /api/notifications/:id — single notification for details page (after static paths)
router.get("/notifications/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(String(req.params.id), 10);
  if (!Number.isFinite(id) || id <= 0) {
    res.status(400).json({ error: "Invalid notification id" });
    return;
  }
  const [r] = await db
    .select({
      id: notificationsTable.id,
      type: notificationsTable.type,
      isRead: notificationsTable.isRead,
      listingId: notificationsTable.listingId,
      referenceId: notificationsTable.referenceId,
      commentId: notificationsTable.commentId,
      actorId: notificationsTable.actorId,
      message: notificationsTable.message,
      createdAt: notificationsTable.createdAt,
      actorName: usersTable.name,
      actorAvatar: usersTable.avatar,
      listingTitle: listingsTable.title,
      listingImage: listingsTable.images,
    })
    .from(notificationsTable)
    .leftJoin(usersTable, eq(notificationsTable.actorId, usersTable.id))
    .leftJoin(listingsTable, eq(notificationsTable.listingId, listingsTable.id))
    .where(and(eq(notificationsTable.id, id), eq(notificationsTable.userId, req.userId!)))
    .limit(1);
  if (!r) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({
    id: r.id,
    type: r.type,
    isRead: r.isRead,
    listingId: r.listingId,
    referenceId: r.referenceId,
    commentId: r.commentId,
    actorId: r.actorId ?? null,
    message: r.message ?? null,
    createdAt: r.createdAt.toISOString(),
    actorName: publicDisplayName(r.actorName, "Someone"),
    actorAvatar: r.actorAvatar,
    listingTitle: r.listingTitle,
    listingImage: (r.listingImage as string[] | null)?.[0] ?? null,
  });
});

/**
 * POST /api/notifications/video-ready
 * Client confirms a chunked video upload finished. Creates an in-app
 * notification for the bell only (no push / no Dynamic Island alert).
 * Idempotent per user+message fingerprint (best-effort duplicate suppression).
 */
router.post("/notifications/video-ready", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const fileName = typeof req.body?.fileName === "string" ? req.body.fileName.trim().slice(0, 120) : "";
  const message = fileName
    ? `Your video "${fileName}" has finished uploading and is ready to use. Open My Drafts to continue.`
    : "Your video has finished uploading and is ready to use. Open My Drafts to continue.";

  // Best-effort dedupe: skip if an identical unread video_ready exists recently.
  const recent = await db
    .select({ id: notificationsTable.id })
    .from(notificationsTable)
    .where(and(
      eq(notificationsTable.userId, userId),
      eq(notificationsTable.type, "video_ready"),
      eq(notificationsTable.isRead, false),
      eq(notificationsTable.message, message),
    ))
    .limit(1);
  if (recent.length > 0) {
    res.json({ ok: true, duplicate: true, id: recent[0]!.id });
    return;
  }

  // In-app bell only — intentionally does NOT call sendPushToUser.
  const [row] = await db.insert(notificationsTable).values({
    userId,
    actorId: userId,
    type: "video_ready",
    message,
    isRead: false,
  }).returning({ id: notificationsTable.id });

  res.json({ ok: true, id: row?.id ?? null });
});

export default router;
