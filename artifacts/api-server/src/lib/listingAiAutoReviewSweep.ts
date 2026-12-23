/**
 * Sweep Market listings still `pending` once `auto_approve_at` is due.
 *
 * Decision rules (no false rejections, never "approve because time elapsed"):
 *  - AI PASS (and no keyword concern)            → approve
 *  - REJECTED (clear visual evidence, validated)  → reject
 *  - MANUAL_REVIEW / keyword-only / ambiguity     → stop the clock, queue for a human
 *  - Technical failure                            → bounded exponential retry, then manual review
 *    (never auto-reject, never auto-approve)
 *
 * Every write is guarded by (moderation_status = 'pending' AND content hash unchanged), so a
 * stale AI result cannot overwrite an admin decision or newer seller content.
 */
import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { db, listingsTable, categoriesTable, usersTable } from "@workspace/db";
import { logger } from "./logger";
import { moderateListing } from "./moderation";
import { assertCanActivateMarketListing } from "./marketQuota";
import { notifySellerListingModeration } from "./listingModerationNotify";
import { listingAiReviewNow } from "./listingAiAutoReview";
import { nextAfterTechnicalFailure } from "./aiModerationVerdict";
import { recordListingModerationEvent, LISTING_CONTENT_HASH_SQL } from "./listingModerationEvents";
import { syncAdminReviewQueueNotice } from "./adminReviewQueueNotice";

const BATCH_LIMIT = 25;

type ListingRow = typeof listingsTable.$inferSelect;

function absoluteImageUrls(images: unknown): string[] {
  const base = (
    process.env.PUBLIC_BASE_URL ||
    process.env.PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://flexamarket.com"
  ).replace(/\/$/, "");
  const list = Array.isArray(images) ? images : [];
  return list
    .map((u) => String(u || "").trim())
    .filter(Boolean)
    .map((u) => (/^https?:\/\//i.test(u) ? u : `${base}${u.startsWith("/") ? "" : "/"}${u}`));
}

/** WHERE clause shared by every AI write: still pending + content unchanged since analysis. */
function guard(listingId: number, contentHash: string) {
  return and(
    eq(listingsTable.id, listingId),
    eq(listingsTable.moderationStatus, "pending"),
    sql`${LISTING_CONTENT_HASH_SQL} = ${contentHash}`,
  );
}

async function approveListingRow(
  listing: ListingRow,
  contentHash: string,
): Promise<"approved" | "skipped_quota" | "race"> {
  const quota = await assertCanActivateMarketListing({
    sellerId: listing.sellerId,
    lang: "en",
    alreadyActive: false,
  });
  if (!quota.ok) {
    logger.warn(
      { listingId: listing.id, sellerId: listing.sellerId, body: quota.body },
      "listing AI auto-approve skipped — market quota",
    );
    await db
      .update(listingsTable)
      .set({
        autoApproveAt: new Date(listingAiReviewNow().getTime() + 30 * 60 * 1000),
        moderationReason: "AI review passed — waiting for Market listing quota.",
        updatedAt: new Date(),
      } as any)
      .where(guard(listing.id, contentHash));
    return "skipped_quota";
  }

  const now = listingAiReviewNow();
  const updated = await db
    .update(listingsTable)
    .set({
      moderationStatus: "approved",
      moderationRiskLevel: "low",
      moderationReason: "Approved by AI review (no issue found)",
      moderationSource: "ai",
      moderatedAt: now,
      moderatedBy: null,
      eligibilityClass: "allowed",
      lifecycleStatus: "published",
      status: "available",
      rejectionCode: null,
      autoApproveAt: null,
      aiReviewState: null,
      aiReviewNextAt: null,
      updatedAt: now,
    } as any)
    .where(guard(listing.id, contentHash))
    .returning({ id: listingsTable.id });

  if (!updated.length) return "race";

  await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.categoryId));
  if (listing.subcategoryId) {
    await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.subcategoryId));
  }
  await db.update(usersTable).set({ listingCount: sql`${usersTable.listingCount} + 1` }).where(eq(usersTable.id, listing.sellerId));

  await recordListingModerationEvent({ listingId: listing.id, event: "ai_pass" });
  void notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: listing.id,
    listingTitle: listing.title,
    event: "approved",
  });
  return "approved";
}

async function rejectListingRow(
  listing: ListingRow,
  contentHash: string,
  analysis: Awaited<ReturnType<typeof moderateListing>>,
): Promise<"rejected" | "race"> {
  const now = listingAiReviewNow();
  const updated = await db
    .update(listingsTable)
    .set({
      moderationStatus: "rejected",
      moderationRiskLevel: "high",
      moderationReason: analysis.reason || "Rejected by AI review (clear violation)",
      moderationConfidence: analysis.confidence,
      moderationFlags: analysis.flags,
      moderationSource: "ai",
      moderatedAt: now,
      moderatedBy: null,
      eligibilityClass: "prohibited",
      lifecycleStatus: "rejected",
      status: "removed",
      rejectionCode: "PROHIBITED_ILLEGAL",
      autoApproveAt: null,
      aiReviewState: null,
      aiReviewNextAt: null,
      aiReviewResult: {
        category: analysis.aiCategory ?? null,
        evidence: analysis.aiEvidence ?? [],
        flaggedImages: analysis.aiFlaggedImages ?? [],
        provider: analysis.aiProvider ?? null,
      },
      updatedAt: now,
    } as any)
    .where(guard(listing.id, contentHash))
    .returning({ id: listingsTable.id });

  if (!updated.length) return "race";

  await recordListingModerationEvent({
    listingId: listing.id,
    event: "ai_rejected",
    reason: analysis.reason,
    details: { category: analysis.aiCategory, evidence: analysis.aiEvidence, flaggedImages: analysis.aiFlaggedImages },
  });
  void notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: listing.id,
    listingTitle: listing.title,
    event: "rejected",
    reason: analysis.reason,
  });
  return "rejected";
}

/** Stop the clock and queue the listing for a human. No rejection, no penalty. */
async function queueForManualReview(
  listing: ListingRow,
  contentHash: string,
  opts: {
    reason: string;
    attempts: number;
    event: "ai_manual_review" | "ai_technical_manual_review";
    result: Record<string, unknown>;
  },
): Promise<"manual_review" | "race"> {
  const now = listingAiReviewNow();
  const updated = await db
    .update(listingsTable)
    .set({
      aiReviewState: "manual_review",
      aiReviewAttempts: opts.attempts,
      aiReviewNextAt: null,
      aiReviewResult: opts.result,
      autoApproveAt: null,
      moderationReason: opts.reason,
      moderationSource: "ai",
      lifecycleStatus: "pending_review",
      updatedAt: now,
    } as any)
    .where(guard(listing.id, contentHash))
    .returning({ id: listingsTable.id });
  if (!updated.length) return "race";

  await recordListingModerationEvent({
    listingId: listing.id,
    event: opts.event,
    reason: opts.reason,
    details: opts.result,
  });
  void notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: listing.id,
    listingTitle: listing.title,
    event: "manual_review",
  });
  return "manual_review";
}

async function scheduleTechnicalRetry(
  listing: ListingRow,
  contentHash: string,
  retryAt: Date,
  attempts: number,
  kind: string,
): Promise<"retry" | "race"> {
  const updated = await db
    .update(listingsTable)
    .set({
      aiReviewState: "technical_retry",
      aiReviewAttempts: attempts,
      aiReviewNextAt: retryAt,
      autoApproveAt: retryAt,
      updatedAt: listingAiReviewNow(),
    } as any)
    .where(guard(listing.id, contentHash))
    .returning({ id: listingsTable.id });
  if (!updated.length) return "race";
  await recordListingModerationEvent({
    listingId: listing.id,
    event: "ai_technical_retry",
    details: { kind, attempts, retryAt: retryAt.toISOString() },
  });
  return "retry";
}

export async function sweepListingAiAutoReviews(): Promise<{
  scanned: number;
  approved: number;
  rejected: number;
  manualReview: number;
  retried: number;
  skippedQuota: number;
  races: number;
}> {
  const now = listingAiReviewNow();
  const due = await db
    .select({ listing: listingsTable, contentHash: sql<string>`${LISTING_CONTENT_HASH_SQL}` })
    .from(listingsTable)
    .where(and(
      eq(listingsTable.moderationStatus, "pending"),
      isNotNull(listingsTable.autoApproveAt),
      lte(listingsTable.autoApproveAt, now),
      // Items already waiting for a human are never re-swept or auto-decided.
      sql`${listingsTable.aiReviewState} IS DISTINCT FROM 'manual_review'`,
    ))
    .limit(BATCH_LIMIT);

  let approved = 0;
  let rejected = 0;
  let manualReview = 0;
  let retried = 0;
  let skippedQuota = 0;
  let races = 0;

  for (const { listing, contentHash } of due) {
    try {
      const analysis = await moderateListing({
        title: listing.title || "",
        description: listing.description || "",
        imageUrls: absoluteImageUrls(listing.images),
      });

      if (analysis.technicalError) {
        const next = nextAfterTechnicalFailure(listing.aiReviewAttempts ?? 0, listingAiReviewNow());
        if (next.action === "retry") {
          const r = await scheduleTechnicalRetry(listing, contentHash, next.retryAt, next.attempts, analysis.technicalKind ?? "unknown");
          if (r === "retry") retried += 1; else races += 1;
        } else {
          const r = await queueForManualReview(listing, contentHash, {
            reason: "AI verification could not complete — waiting for a human reviewer.",
            attempts: next.attempts,
            event: "ai_technical_manual_review",
            result: { kind: analysis.technicalKind ?? "unknown", attempts: next.attempts },
          });
          if (r === "manual_review") manualReview += 1; else races += 1;
        }
        continue;
      }

      if (analysis.decision === "rejected") {
        const r = await rejectListingRow(listing, contentHash, analysis);
        if (r === "rejected") rejected += 1; else races += 1;
        continue;
      }

      if (analysis.decision === "pending" || analysis.aiOutcome !== "PASS") {
        const r = await queueForManualReview(listing, contentHash, {
          reason: analysis.reason || "Needs a human decision.",
          attempts: listing.aiReviewAttempts ?? 0,
          event: "ai_manual_review",
          result: {
            category: analysis.aiCategory ?? null,
            evidence: analysis.aiEvidence ?? [],
            flaggedImages: analysis.aiFlaggedImages ?? [],
            flags: analysis.flags,
            provider: analysis.aiProvider ?? null,
            explanation: analysis.reason,
          },
        });
        if (r === "manual_review") manualReview += 1; else races += 1;
        continue;
      }

      // Only an explicit AI PASS approves — never elapsed time alone.
      const r = await approveListingRow(listing, contentHash);
      if (r === "approved") approved += 1;
      else if (r === "skipped_quota") skippedQuota += 1;
      else races += 1;
    } catch (err) {
      logger.warn({ err, listingId: listing.id }, "listing AI auto-review item failed");
    }
  }

  if (manualReview > 0) {
    try {
      await syncAdminReviewQueueNotice();
    } catch (err) {
      logger.warn({ err }, "admin review queue notice sync failed");
    }
  }

  if (due.length > 0) {
    logger.info(
      { scanned: due.length, approved, rejected, manualReview, retried, skippedQuota, races },
      "listing AI auto-review sweep",
    );
  }

  return { scanned: due.length, approved, rejected, manualReview, retried, skippedQuota, races };
}
