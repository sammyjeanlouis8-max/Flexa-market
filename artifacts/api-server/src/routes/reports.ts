import { Router } from "express";
import { db, listingsTable, notificationsTable, reportsTable, usersTable } from "@workspace/db";
import { and, eq, desc, inArray, sql } from "drizzle-orm";
import { hasRole, isAdminAccessSuspended, requireAuth, requireRole } from "../middlewares/auth";
import { CreateReportBody } from "@workspace/api-zod";
import { userInAdminScope } from "../lib/adminScope";

const router = Router();

const COMMENT_REPORT_TYPES = new Set(["comment", "music_comment", "listing_comment"]);
const MUSIC_TRACK_REPORT_TYPES = new Set(["music_track", "music", "track"]);

/** Allowed music report reasons (copyright + community). */
export const MUSIC_REPORT_REASONS = [
  "Copyright infringement",
  "Unauthorized music publication",
  "Inappropriate content",
  "Spam",
  "Misleading information",
  "Other violations",
] as const;

router.post("/reports", requireAuth, async (req, res): Promise<void> => {
  const body = req.body as { targetType?: string; targetId?: number; reason?: string };
  const rawType = String(body?.targetType || "");
  // Allow comment/music_comment/music_track reports even if zod enum lags — still validate shape.
  const isCommentReport = COMMENT_REPORT_TYPES.has(rawType);
  const isMusicTrackReport = MUSIC_TRACK_REPORT_TYPES.has(rawType);
  const parsed = isCommentReport || isMusicTrackReport
    ? {
        success: true as const,
        data: {
          targetType: isMusicTrackReport ? "music_track" : String(body.targetType),
          targetId: Number(body.targetId),
          reason: String(body.reason || "").trim() || (isMusicTrackReport ? "Other violations" : "Reported comment"),
        },
      }
    : CreateReportBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: (parsed as any).error?.message || "Invalid report" }); return; }
  if (!parsed.data.targetId || !parsed.data.reason) {
    res.status(400).json({ error: "targetId and reason required" });
    return;
  }

  // Duplicate prevention: same reporter + target + open/pending report within 24h.
  const [dup] = await db
    .select({ id: reportsTable.id })
    .from(reportsTable)
    .where(
      and(
        eq(reportsTable.reporterId, req.userId!),
        eq(reportsTable.targetType, parsed.data.targetType),
        eq(reportsTable.targetId, parsed.data.targetId),
        inArray(reportsTable.status, ["pending", "open", "reviewing"]),
        sql`${reportsTable.createdAt} > NOW() - INTERVAL '24 hours'`,
      ),
    )
    .limit(1);
  if (dup) {
    res.status(409).json({
      error: "You already reported this item. Moderators are reviewing it.",
      code: "REPORT_DUPLICATE",
      reportId: dup.id,
    });
    return;
  }

  const [report] = await db.insert(reportsTable).values({
    reporterId: req.userId!,
    ...parsed.data,
    priority: isMusicTrackReport && /copyright|unauthorized/i.test(parsed.data.reason) ? "high" : "normal",
  }).returning();
  // Staff recipients are computed from the target geography, not reporter geography.
  let target: typeof usersTable.$inferSelect | undefined;
  if (report.targetType === "user") [target] = await db.select().from(usersTable).where(eq(usersTable.id, report.targetId));
  else if (report.targetType === "listing") {
    const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, report.targetId));
    if (listing?.country) target = { ...(req.user!), country: listing.country, location: listing.city };
  } else if (COMMENT_REPORT_TYPES.has(report.targetType) || report.targetType === "music_track") {
    // Comment / music reports: notify in-scope moderators using reporter geography.
    target = req.user!;
  }
  if (target) {
    const staff = await db.select().from(usersTable);
    const recipients = staff.filter(s => hasRole(s, "moderator") && !s.isBanned && !isAdminAccessSuspended(s) && userInAdminScope(s, target!)).map(s => s.id);
    if (recipients.length) {
      await db.insert(notificationsTable).values(recipients.map(userId => ({
        userId,
        actorId: req.userId!,
        type: "report_new",
        message: report.targetType === "music_track"
          ? "A new music track report needs review"
          : "A new report needs review",
      }))).catch(() => {});
    }
  }

  // Artist notification for music_track reports (non-blocking).
  if (report.targetType === "music_track") {
    try {
      const artistRows = await db.execute(sql`
        SELECT artist_user_id FROM music_tracks WHERE id = ${report.targetId} LIMIT 1
      `);
      const artistId = Number((artistRows as any)?.rows?.[0]?.artist_user_id
        ?? (Array.isArray(artistRows) ? (artistRows as any)[0]?.artist_user_id : 0));
      if (artistId && artistId !== req.userId) {
        await db.insert(notificationsTable).values({
          userId: artistId,
          actorId: req.userId!,
          type: "music_track_reported",
          message: "Your track was reported and is under review",
        }).catch(() => {});
      }
    } catch {
      /* non-fatal */
    }
  }

  res.status(201).json({
    message: "Report submitted",
    reportId: report.id,
    status: report.status,
    targetType: report.targetType,
  });
});

router.get("/admin/reports", requireRole("moderator"), async (req, res): Promise<void> => {
  const rows = await db.select().from(reportsTable)
    .leftJoin(usersTable, eq(reportsTable.reporterId, usersTable.id))
    .orderBy(desc(reportsTable.createdAt));
  const reports: any[] = [];
  for (const r of rows) {
    let visible = false;
    if (r.reports.targetType === "user") {
      const [target] = await db.select().from(usersTable).where(eq(usersTable.id, r.reports.targetId));
      visible = !!target && userInAdminScope(req.user!, target);
    } else if (r.reports.targetType === "listing") {
      const [target] = await db.select().from(listingsTable).where(eq(listingsTable.id, r.reports.targetId));
      // Fail closed when a listing target has no geography or was deleted.
      visible = !!target && (!!req.user!.isSuperAdmin || (!!target.country && userInAdminScope(req.user!, { ...req.user!, country: target.country, location: target.city })));
    } else {
      // Historical non-targeted records retain reporter scoping only.
      visible = !!r.users && userInAdminScope(req.user!, r.users);
    }
    if (!visible) continue;
    reports.push({
    id: r.reports.id, reporterId: r.reports.reporterId, reporterName: r.users?.name ?? "Unknown",
    targetType: r.reports.targetType, targetId: r.reports.targetId, reason: r.reports.reason,
    status: r.reports.status, priority: r.reports.priority, assignedAdminId: r.reports.assignedAdminId, createdAt: r.reports.createdAt.toISOString(),
    });
  }
  res.json(reports);
});

export default router;
