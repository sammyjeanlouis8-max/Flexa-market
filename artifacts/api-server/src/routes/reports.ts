import { listingThumbnail } from "../lib/adminPreviews";
import { getRole } from "../middlewares/auth";
const musicReport = (type: string) => /^(music(_track|_comment)?|track)$/i.test(type);
import { musicEnabled, musicUnavailable } from "../lib/musicFeature";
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

async function digitalSeller(id: number) {
  const result = await db.execute(sql`SELECT seller_id FROM digital_service_listings WHERE id = ${id}`);
  const sellerId = Number(result.rows[0]?.seller_id);
  if (!sellerId) return undefined;
  const [seller] = await db.select().from(usersTable).where(eq(usersTable.id, sellerId));
  return seller;
}

router.post("/reports", requireAuth, async (req, res): Promise<void> => {
  const body = req.body as { targetType?: string; targetId?: number; reason?: string };
  const rawType = String(body?.targetType || "");
  // Allow comment/music_comment/music_track reports even if zod enum lags — still validate shape.
  const isCommentReport = COMMENT_REPORT_TYPES.has(rawType);
  if (!musicEnabled() && musicReport(rawType)) return musicUnavailable(res);
  const isMusicTrackReport = MUSIC_TRACK_REPORT_TYPES.has(rawType);
  const isJobReport = rawType === "job" || rawType === "jobs";
  const isDigital = rawType === "digital_listing";
  let provider: typeof usersTable.$inferSelect | undefined;
  if (isDigital) {
    if (!Number.isSafeInteger(body.targetId) || Number(body.targetId) <= 0 ||
      typeof body.reason !== "string" || !body.reason.trim() || body.reason.length > 500) {
      res.status(400).json({ error: "Invalid digital service report" });
      return;
    }
    provider = await digitalSeller(body.targetId!);
    if (!provider || provider.id === req.userId) {
      res.status(400).json({ error: "Invalid digital service" });
      return;
    }
  }
  const parsed = isDigital || isCommentReport || isMusicTrackReport || isJobReport
    ? {
        success: true as const,
        data: {
          targetType: isMusicTrackReport ? "music_track" : isJobReport ? "job" : String(body.targetType),
          targetId: Number(body.targetId),
          reason: String(body.reason || "").trim() || (isMusicTrackReport ? "Other violations" : isJobReport ? "Reported job" : "Reported comment"),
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
  if (isDigital) target = provider;
  else if (report.targetType === "user") [target] = await db.select().from(usersTable).where(eq(usersTable.id, report.targetId));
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
    if (musicReport(r.reports.targetType) && !["admin", "superadmin"].includes(getRole(req.user))) continue;
    let visible = false;
    let targetName: string | null = null;
    let targetImage: string | null = null;
    if (r.reports.targetType === "digital_listing") {
      const provider = await digitalSeller(r.reports.targetId);
      visible = !!req.user!.isSuperAdmin || (!!provider && userInAdminScope(req.user!, provider));
    } else if (r.reports.targetType === "user") {
      const [target] = await db.select().from(usersTable).where(eq(usersTable.id, r.reports.targetId));
      visible = !!target && userInAdminScope(req.user!, target);
      targetName = target?.name ?? null;
      targetImage = target?.avatar ?? null;
    } else if (r.reports.targetType === "listing") {
      const [target] = await db.select().from(listingsTable).where(eq(listingsTable.id, r.reports.targetId));
      // Fail closed when a listing target has no geography or was deleted.
      visible = !!target && (!!req.user!.isSuperAdmin || (!!target.country && userInAdminScope(req.user!, { ...req.user!, country: target.country, location: target.city })));
      targetName = target?.title ?? null;
      targetImage = target ? listingThumbnail(target) : null;
    } else if (r.reports.targetType === "music_track" || COMMENT_REPORT_TYPES.has(r.reports.targetType)) {
      // Music / comment reports: Super Admin sees all; others use reporter geography.
      visible = !!req.user!.isSuperAdmin || (!!r.users && userInAdminScope(req.user!, r.users));
    } else {
      // Historical non-targeted records retain reporter scoping only.
      visible = !!r.users && userInAdminScope(req.user!, r.users);
    }
    if (!visible) continue;
    reports.push({
    id: r.reports.id, reporterId: r.reports.reporterId, reporterName: r.users?.name ?? "Unknown",
    reporterAvatar: r.users?.avatar ?? null, targetName, targetImage,
    targetType: r.reports.targetType, targetId: r.reports.targetId, reason: r.reports.reason,
    status: r.reports.status, priority: r.reports.priority, assignedAdminId: r.reports.assignedAdminId, createdAt: r.reports.createdAt.toISOString(),
    });
  }
  const typeFilter = String(req.query.targetType || "").trim();
  const filtered = typeFilter
    ? reports.filter((r) => r.targetType === typeFilter)
    : reports;
  res.json(filtered);
});

/** PATCH /api/admin/reports/:id — moderation status (pending → reviewing → resolved/rejected/taken_down) */
router.patch("/admin/reports/:id", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || "").trim();
  const allowed = new Set(["pending", "open", "reviewing", "resolved", "rejected", "taken_down", "appealed"]);
  if (!id || !allowed.has(status)) {
    res.status(400).json({ error: "Valid id and status required" });
    return;
  }
  const [existing] = await db.select().from(reportsTable).where(eq(reportsTable.id, id)).limit(1);
  if (!existing) {
    res.status(404).json({ error: "Report not found" });
    return;
  }
  if (musicReport(existing.targetType)) {
    if (!["admin", "superadmin"].includes(getRole(req.user))) {
      res.sendStatus(403);
      return;
    }
    if (!musicEnabled()) return musicUnavailable(res);
  }
  const [updated] = await db
    .update(reportsTable)
    .set({
      status,
      assignedAdminId: req.userId!,
    } as any)
    .where(eq(reportsTable.id, id))
    .returning();

  // Takedown: deactivate music track when copyright/unauthorized report is upheld.
  if (status === "taken_down" && existing.targetType === "music_track") {
    try {
      await db.execute(sql`
        UPDATE music_tracks
        SET is_active = FALSE, copyright_status = 'dmca', updated_at = NOW()
        WHERE id = ${existing.targetId}
      `);
      const artistRows = await db.execute(sql`
        SELECT artist_user_id, title FROM music_tracks WHERE id = ${existing.targetId} LIMIT 1
      `);
      const row = (artistRows as any)?.rows?.[0] ?? (Array.isArray(artistRows) ? (artistRows as any)[0] : null);
      const artistId = Number(row?.artist_user_id || 0);
      if (artistId) {
        await db.insert(notificationsTable).values({
          userId: artistId,
          actorId: req.userId!,
          type: "music_track_takedown",
          message: `Your track "${String(row?.title || existing.targetId)}" was taken down after a moderation review. You may appeal.`,
        }).catch(() => {});
      }
    } catch {
      /* non-fatal — status still updated */
    }
  }

  // Appeal accepted → restore track if previously taken down for this report.
  if (status === "appealed" && existing.targetType === "music_track") {
    try {
      await db.execute(sql`
        UPDATE music_tracks
        SET is_active = TRUE, copyright_status = 'unverified', updated_at = NOW()
        WHERE id = ${existing.targetId} AND copyright_status = 'dmca'
      `);
    } catch {
      /* */
    }
  }

  res.json({
    ok: true,
    report: {
      id: updated.id,
      status: updated.status,
      targetType: updated.targetType,
      targetId: updated.targetId,
    },
  });
});

export default router;
