import { adminLogsTable, db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { catalogFilter } from "./catalogScope";
import type { ModuleReviewQueueItem, ModuleReviewCounters } from "./modulePublicationReviewSweep";

type Decision = "reject" | "delete" | "approve";
const target = "digital_service_listing";
type Result = { ok: true } | { ok: false; status: number; error: string };
type Row = { id: number; seller_id: number; owner_country: string | null; title: string;
  status: string; cover_image: string | null; description: string | null; created_at: string | Date; details: string | null; created_at_log: string | Date | null; admin_id: number | null };
function iso(date: Date | string | null) {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function listDigitalCatalog(opts: { countries?: string[] | null; status?: string | null; limit: number }): Promise<ModuleReviewQueueItem[]> {
  if (opts.status === "under_review") return []; // Digital gigs do not use the timed publication queue.
  const filter = catalogFilter("digital_service_listings", opts.countries) ?? sql`true`;
  const status = opts.status === "approved" ? "published" : opts.status;
  const result = await db.execute(sql`
    SELECT digital_service_listings.id, seller_id, u.country AS owner_country, title,
      digital_service_listings.status, digital_service_listings.created_at,
      digital_service_listings.cover_image, digital_service_listings.description,
      log.details, log.created_at AS created_at_log, log.admin_id
    FROM digital_service_listings
    JOIN users u ON u.id = digital_service_listings.seller_id
    LEFT JOIN LATERAL (
      SELECT details, created_at, admin_id FROM admin_logs
      WHERE target_type = ${target} AND target_id = digital_service_listings.id
        AND action = 'digital_service_listing_reject'
      ORDER BY id DESC LIMIT 1
    ) log ON digital_service_listings.status = 'rejected'
    WHERE digital_service_listings.status <> 'deleted' AND ${filter}
      ${status ? sql`AND digital_service_listings.status = ${status}` : sql``}
    ORDER BY digital_service_listings.updated_at DESC, digital_service_listings.id DESC
    LIMIT ${opts.limit}
  `);
  return (result.rows as unknown as Row[]).map(r => ({
    module: "services", entityKind: "item", entityTable: "digital_service_listings",
    entityId: Number(r.id), parentEntityId: null, ownerId: Number(r.seller_id), country: r.owner_country,
    coverImage: r.cover_image, description: r.description,
    title: r.title, status: r.status === "published" ? "approved" : r.status,
    reviewSubmittedAt: iso(r.created_at), autoApproveAt: null,
    rejectionReason: r.details, rejectedAt: iso(r.created_at_log), rejectedBy: r.admin_id,
  }));
}

export async function countDigitalCatalog(opts: { countries?: string[] | null; from: Date | null; to: Date | null }): Promise<Omit<ModuleReviewCounters, "module">> {
  const filter = catalogFilter("digital_service_listings", opts.countries) ?? sql`true`;
  const result = await db.execute(sql`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE status = 'published')::int AS approved,
      count(*) FILTER (WHERE status = 'rejected')::int AS rejected
    FROM digital_service_listings
    WHERE status IN ('published','rejected') AND ${filter}
      ${opts.from ? sql`AND created_at >= ${opts.from}` : sql``}
      ${opts.to ? sql`AND created_at <= ${opts.to}` : sql``}
  `);
  const row = result.rows[0];
  return { totalSubmitted: Number(row?.total || 0), underReview: 0, approved: Number(row?.approved || 0), rejected: Number(row?.rejected || 0) };
}

/** Scope checked in the atomic update itself. Record the reason and actor in the same transaction.
 * Deleted gigs are soft-deleted to retain orders, packages and payment history. */
export async function moderateDigitalListing(input: {
  id: number; actor: number; decision: Decision; reason: string; countries: string[] | null;
}): Promise<Result> {
  const reason = input.reason.trim().slice(0, 2000);
  if (!Number.isSafeInteger(input.id) || input.id < 1 || !reason) return { ok: false, status: 400, error: "Invalid listing or reason" };
  const scope = catalogFilter("digital_service_listings", input.countries) ?? sql`true`;
  const transition = input.decision === "reject" ? sql`status IN ('draft','published','paused')`
    : input.decision === "delete" ? sql`status <> 'deleted'`
    : sql`status = 'rejected' AND length(trim(title)) >= 3 AND coalesce(trim(cover_image), '') <> ''
      AND EXISTS (SELECT 1 FROM users WHERE id = digital_service_listings.seller_id AND NOT is_banned)`;
  const next = input.decision === "reject" ? "rejected" : input.decision === "delete" ? "deleted" : "published";
  return db.transaction(async tx => {
    const result = await tx.execute(sql`UPDATE digital_service_listings
      SET status = ${next}, checkout_enabled = FALSE, updated_at = NOW()
      WHERE id = ${input.id} AND ${scope} AND ${transition} RETURNING id`);
    if (!result.rows.length) return { ok: false as const, status: 409, error: "Listing no longer eligible for this action" };
    await tx.insert(adminLogsTable).values({
      adminId: input.actor, action: `digital_service_listing_${input.decision}`,
      targetType: target, targetId: input.id, details: reason,
    });
    return { ok: true as const };
  });
}
