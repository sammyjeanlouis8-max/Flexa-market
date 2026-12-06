import { Router } from "express";
import { db, reviewsTable, usersTable, transactionsTable } from "@workspace/db";
import { eq, avg, and, or, inArray, sql } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { CreateReviewBody } from "@workspace/api-zod";

const router = Router();

const REVIEWABLE_ORDER_STATUSES = ["delivered", "completed"] as const;

router.post("/reviews", requireAuth, async (req, res): Promise<void> => {
  const parsed = CreateReviewBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  if (parsed.data.rating < 1 || parsed.data.rating > 5) { res.status(400).json({ error: "Rating must be 1-5" }); return; }

  const listingId = parsed.data.listingId;
  if (listingId == null || !Number.isFinite(listingId) || listingId <= 0) {
    res.status(400).json({
      error: "listingId is required",
      code: "REVIEW_LISTING_REQUIRED",
    });
    return;
  }

  // Pro Max: only buyers with a paid + delivered/completed (or escrow-released) order may review.
  const [purchase] = await db
    .select({
      id: transactionsTable.id,
      sellerUserId: transactionsTable.sellerUserId,
      orderStatus: transactionsTable.orderStatus,
      escrowReleased: transactionsTable.escrowReleased,
      deliveredAt: transactionsTable.deliveredAt,
    })
    .from(transactionsTable)
    .where(
      and(
        eq(transactionsTable.userId, req.userId!),
        eq(transactionsTable.listingId, listingId),
        eq(transactionsTable.type, "purchase"),
        eq(transactionsTable.paymentStatus, "completed"),
        or(
          inArray(transactionsTable.orderStatus, [...REVIEWABLE_ORDER_STATUSES]),
          eq(transactionsTable.escrowReleased, true),
          sql`${transactionsTable.deliveredAt} IS NOT NULL`,
        ),
      ),
    )
    .limit(1);

  if (!purchase) {
    res.status(403).json({
      error: "Review requires a delivered purchase for this listing",
      code: "REVIEW_PURCHASE_REQUIRED",
    });
    return;
  }

  if (
    purchase.sellerUserId != null &&
    purchase.sellerUserId !== parsed.data.sellerId
  ) {
    res.status(400).json({
      error: "sellerId does not match the purchased listing seller",
      code: "REVIEW_SELLER_MISMATCH",
    });
    return;
  }

  try {
    const [review] = await db.insert(reviewsTable).values({
      reviewerId: req.userId!,
      sellerId: parsed.data.sellerId,
      listingId,
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      isVerifiedPurchase: true,
    }).returning();

    const ratingResult = await db
      .select({ avg: avg(reviewsTable.rating) })
      .from(reviewsTable)
      .where(eq(reviewsTable.sellerId, parsed.data.sellerId));
    const newRating = parseFloat(String(ratingResult[0]?.avg ?? 0));
    const reviewCount = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(reviewsTable)
      .where(eq(reviewsTable.sellerId, parsed.data.sellerId));
    await db
      .update(usersTable)
      .set({ rating: newRating, reviewCount: Number(reviewCount[0]?.count ?? 0) })
      .where(eq(usersTable.id, parsed.data.sellerId));

    const [reviewer] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!));
    res.status(201).json({
      id: review.id,
      reviewerId: review.reviewerId,
      reviewerName: reviewer.name,
      reviewerAvatar: reviewer.avatar ?? null,
      sellerId: review.sellerId,
      listingId: review.listingId ?? null,
      rating: review.rating,
      comment: review.comment,
      isVerifiedPurchase: review.isVerifiedPurchase,
      createdAt: review.createdAt.toISOString(),
    });
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err);
    if (/reviews_reviewer_listing_uidx|unique/i.test(msg)) {
      res.status(409).json({
        error: "You already reviewed this listing",
        code: "REVIEW_DUPLICATE",
      });
      return;
    }
    throw err;
  }
});

export default router;
