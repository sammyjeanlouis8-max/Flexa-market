/**
 * Sweep Market listings still `pending` once `auto_approve_at` is due.
 * Runs a rapid AI (+ rules) re-analysis, then:
 *  - clear high-risk → reject
 *  - otherwise → approve + notify seller via Message System
 */
import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import { db, listingsTable, categoriesTable, usersTable } from "@workspace/db";
import { logger } from "./logger";
import { moderateListing } from "./moderation";
import { assertCanActivateMarketListing } from "./marketQuota";
import { notifySellerListingModeration } from "./listingModerationNotify";
import { listingAiReviewNow } from "./listingAiAutoReview";

const BATCH_LIMIT = 25;
const HIGH_REJECT_CONFIDENCE = 0.7;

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

async function approveListingRow(listing: typeof listingsTable.$inferSelect): Promise<"approved" | "skipped_quota" | "race"> {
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
    // Push the clock out so we retry after the seller frees a slot (or admin acts).
    await db
      .update(listingsTable)
      .set({
        autoApproveAt: new Date(listingAiReviewNow().getTime() + 30 * 60 * 1000),
        moderationReason: "AI review passed — waiting for Market listing quota.",
        updatedAt: new Date(),
      } as any)
      .where(and(
        eq(listingsTable.id, listing.id),
        eq(listingsTable.moderationStatus, "pending"),
      ));
    return "skipped_quota";
  }

  const now = listingAiReviewNow();
  const updated = await db
    .update(listingsTable)
    .set({
      moderationStatus: "approved",
      moderationRiskLevel: "low",
      moderationReason: "Approved by AI rapid review",
      moderationSource: "ai",
      moderatedAt: now,
      moderatedBy: null,
      eligibilityClass: "allowed",
      lifecycleStatus: "published",
      status: "available",
      rejectionCode: null,
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(listingsTable.id, listing.id),
      eq(listingsTable.moderationStatus, "pending"),
    ))
    .returning({ id: listingsTable.id });

  if (!updated.length) return "race";

  await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.categoryId));
  if (listing.subcategoryId) {
    await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.subcategoryId));
  }
  await db.update(usersTable).set({ listingCount: sql`${usersTable.listingCount} + 1` }).where(eq(usersTable.id, listing.sellerId));

  void notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: listing.id,
    listingTitle: listing.title,
    event: "approved",
  });
  return "approved";
}

async function rejectListingRow(
  listing: typeof listingsTable.$inferSelect,
  reason: string,
  flags: string[],
  confidence: number,
): Promise<"rejected" | "race"> {
  const now = listingAiReviewNow();
  const updated = await db
    .update(listingsTable)
    .set({
      moderationStatus: "rejected",
      moderationRiskLevel: "high",
      moderationReason: reason || "Rejected by AI rapid review",
      moderationConfidence: confidence,
      moderationFlags: flags,
      moderationSource: "ai",
      moderatedAt: now,
      moderatedBy: null,
      eligibilityClass: "prohibited",
      lifecycleStatus: "rejected",
      status: "removed",
      rejectionCode: "PROHIBITED_ILLEGAL",
      autoApproveAt: null,
      updatedAt: now,
    } as any)
    .where(and(
      eq(listingsTable.id, listing.id),
      eq(listingsTable.moderationStatus, "pending"),
    ))
    .returning({ id: listingsTable.id });

  if (!updated.length) return "race";

  void notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: listing.id,
    listingTitle: listing.title,
    event: "rejected",
    reason,
  });
  return "rejected";
}

export async function sweepListingAiAutoReviews(): Promise<{
  scanned: number;
  approved: number;
  rejected: number;
  skippedQuota: number;
  races: number;
}> {
  const now = listingAiReviewNow();
  const due = await db
    .select()
    .from(listingsTable)
    .where(and(
      eq(listingsTable.moderationStatus, "pending"),
      isNotNull(listingsTable.autoApproveAt),
      lte(listingsTable.autoApproveAt, now),
    ))
    .limit(BATCH_LIMIT);

  let approved = 0;
  let rejected = 0;
  let skippedQuota = 0;
  let races = 0;

  for (const listing of due) {
    try {
      const analysis = await moderateListing({
        title: listing.title || "",
        description: listing.description || "",
        imageUrls: absoluteImageUrls(listing.images),
      });

      const shouldReject =
        analysis.decision === "rejected" &&
        analysis.confidence >= HIGH_REJECT_CONFIDENCE;

      if (shouldReject) {
        const result = await rejectListingRow(
          listing,
          analysis.reason,
          analysis.flags,
          analysis.confidence,
        );
        if (result === "rejected") rejected += 1;
        else races += 1;
        continue;
      }

      // After the 5–10 min window: approve anything that is not a clear high-risk reject.
      const result = await approveListingRow(listing);
      if (result === "approved") approved += 1;
      else if (result === "skipped_quota") skippedQuota += 1;
      else races += 1;
    } catch (err) {
      logger.warn({ err, listingId: listing.id }, "listing AI auto-review item failed");
    }
  }

  if (due.length > 0) {
    logger.info(
      { scanned: due.length, approved, rejected, skippedQuota, races },
      "listing AI auto-review sweep",
    );
  }

  return { scanned: due.length, approved, rejected, skippedQuota, races };
}
