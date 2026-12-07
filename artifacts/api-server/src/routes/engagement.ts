/**
 * Product social engagement — reactions, rating eligibility/distribution,
 * aggregated counters. Reuses comments + reviews tables.
 */
import { Router } from "express";
import {
  db,
  listingsTable,
  listingReactionsTable,
  reviewsTable,
  commentsTable,
  transactionsTable,
  usersTable,
  notificationsTable,
} from "@workspace/db";
import { and, avg, count, desc, eq, inArray, sql } from "drizzle-orm";
import { requireAuth, optionalAuth, requireNotRestricted } from "../middlewares/auth";
import {
  ensureListingReactionsSchema,
  isMissingRelationError,
} from "../lib/listingReactionsSchema";

const router = Router();

async function refreshListingReactionCounts(listingId: number) {
  const [likes] = await db
    .select({ c: count() })
    .from(listingReactionsTable)
    .where(and(eq(listingReactionsTable.listingId, listingId), eq(listingReactionsTable.reaction, "like")));
  const [dislikes] = await db
    .select({ c: count() })
    .from(listingReactionsTable)
    .where(and(eq(listingReactionsTable.listingId, listingId), eq(listingReactionsTable.reaction, "dislike")));
  const likeCount = Number(likes?.c ?? 0);
  const dislikeCount = Number(dislikes?.c ?? 0);
  // Raw SQL — listings Drizzle schema intentionally omits these columns until
  // production migrations are proven applied (missing cols = catalog 500s).
  try {
    await db.execute(sql`
      UPDATE listings
      SET like_count = ${likeCount}, dislike_count = ${dislikeCount}
      WHERE id = ${listingId}
    `);
  } catch {
    /* columns may still be missing — reaction rows still persist */
  }
  return { likeCount, dislikeCount };
}

async function refreshListingRatingAggregates(listingId: number) {
  const [agg] = await db
    .select({
      avg: avg(reviewsTable.rating),
      c: count(),
    })
    .from(reviewsTable)
    .where(
      and(
        eq(reviewsTable.listingId, listingId),
        eq(reviewsTable.isVerifiedPurchase, true),
      ),
    );
  const ratingAvg = parseFloat(String(agg?.avg ?? 0)) || 0;
  const ratingCount = Number(agg?.c ?? 0);
  try {
    await db.execute(sql`
      UPDATE listings
      SET rating_avg = ${ratingAvg}, rating_count = ${ratingCount}
      WHERE id = ${listingId}
    `);
  } catch {
    /* optional aggregate columns */
  }
  return { ratingAvg, ratingCount };
}

async function refreshListingCommentCount(listingId: number) {
  const [row] = await db
    .select({ c: count() })
    .from(commentsTable)
    .where(and(eq(commentsTable.listingId, listingId), eq(commentsTable.isDeleted, false)));
  const commentCount = Number(row?.c ?? 0);
  try {
    await db.execute(sql`
      UPDATE listings SET comment_count = ${commentCount} WHERE id = ${listingId}
    `);
  } catch {
    /* optional aggregate columns */
  }
  return commentCount;
}

async function readListingEngagementAggregates(listingId: number): Promise<{
  id: number;
  sellerId: number;
  favoriteCount: number;
  likeCount: number;
  dislikeCount: number;
  commentCount: number;
  ratingAvg: number;
  ratingCount: number;
} | null> {
  const [base] = await db
    .select({
      id: listingsTable.id,
      sellerId: listingsTable.sellerId,
      favoriteCount: listingsTable.favoriteCount,
    })
    .from(listingsTable)
    .where(eq(listingsTable.id, listingId));
  if (!base) return null;
  try {
    const rows = await db.execute(sql`
      SELECT
        coalesce(like_count, 0)::int AS "likeCount",
        coalesce(dislike_count, 0)::int AS "dislikeCount",
        coalesce(comment_count, 0)::int AS "commentCount",
        coalesce(rating_avg, 0)::float AS "ratingAvg",
        coalesce(rating_count, 0)::int AS "ratingCount"
      FROM listings
      WHERE id = ${listingId}
      LIMIT 1
    `);
    const row = (rows as any)?.rows?.[0] ?? (Array.isArray(rows) ? rows[0] : null);
    return {
      ...base,
      likeCount: Number(row?.likeCount ?? 0),
      dislikeCount: Number(row?.dislikeCount ?? 0),
      commentCount: Number(row?.commentCount ?? 0),
      ratingAvg: Number(row?.ratingAvg ?? 0),
      ratingCount: Number(row?.ratingCount ?? 0),
    };
  } catch {
    return {
      ...base,
      likeCount: 0,
      dislikeCount: 0,
      commentCount: 0,
      ratingAvg: 0,
      ratingCount: 0,
    };
  }
}

function formatCompact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}

/** GET /api/listings/:id/engagement */
router.get("/listings/:id/engagement", optionalAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.id), 10);
  if (!listingId) {
    res.status(400).json({ error: "Invalid listing" });
    return;
  }

  let listing: Awaited<ReturnType<typeof readListingEngagementAggregates>>;
  try {
    listing = await readListingEngagementAggregates(listingId);
  } catch (err: any) {
    req.log?.error?.({ err }, "GET LISTING ENGAGEMENT ERROR");
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  if (!listing) {
    res.status(404).json({ error: "Listing not found" });
    return;
  }

  let myReaction: string | null = null;
  let myRating: number | null = null;
  let canRate = false;

  if (req.userId) {
    try {
      const [rx] = await db
        .select({ reaction: listingReactionsTable.reaction })
        .from(listingReactionsTable)
        .where(
          and(
            eq(listingReactionsTable.listingId, listingId),
            eq(listingReactionsTable.userId, req.userId),
          ),
        );
      myReaction = rx?.reaction ?? null;
    } catch (err) {
      if (isMissingRelationError(err)) {
        try {
          await ensureListingReactionsSchema();
        } catch (ensureErr) {
          req.log?.warn?.({ err: ensureErr }, "listing_reactions self-heal failed on GET");
        }
        myReaction = null;
      } else {
        throw err;
      }
    }

    const [existing] = await db
      .select({ rating: reviewsTable.rating, id: reviewsTable.id })
      .from(reviewsTable)
      .where(
        and(eq(reviewsTable.listingId, listingId), eq(reviewsTable.reviewerId, req.userId)),
      )
      .limit(1);
    myRating = existing?.rating ?? null;

    if (Number(req.userId) !== Number(listing.sellerId)) {
      const [purchase] = await db
        .select({ id: transactionsTable.id })
        .from(transactionsTable)
        .where(
          and(
            eq(transactionsTable.userId, req.userId),
            eq(transactionsTable.listingId, listingId),
            eq(transactionsTable.paymentStatus, "completed"),
            inArray(transactionsTable.orderStatus, ["delivered", "completed"]),
          ),
        )
        .limit(1);
      canRate = !!purchase;
    }
  }

  // Star distribution (verified only)
  const distRows = await db
    .select({ rating: reviewsTable.rating, c: count() })
    .from(reviewsTable)
    .where(
      and(eq(reviewsTable.listingId, listingId), eq(reviewsTable.isVerifiedPurchase, true)),
    )
    .groupBy(reviewsTable.rating);

  const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let totalVerified = 0;
  for (const r of distRows) {
    const key = String(r.rating);
    if (distribution[key] !== undefined) {
      distribution[key] = Number(r.c);
      totalVerified += Number(r.c);
    }
  }
  const distributionPct: Record<string, number> = {};
  for (const k of Object.keys(distribution)) {
    distributionPct[k] =
      totalVerified > 0 ? Math.round((distribution[k] / totalVerified) * 1000) / 10 : 0;
  }

  res.set("Cache-Control", "no-store");
  res.json({
    listingId,
    likeCount: listing.likeCount,
    dislikeCount: listing.dislikeCount,
    commentCount: listing.commentCount,
    favoriteCount: listing.favoriteCount,
    ratingAvg: listing.ratingAvg,
    ratingCount: listing.ratingCount,
    likeCountLabel: formatCompact(listing.likeCount),
    dislikeCountLabel: formatCompact(listing.dislikeCount),
    commentCountLabel: formatCompact(listing.commentCount),
    myReaction,
    myRating,
    canRate,
    distribution,
    distributionPct,
  });
});

async function applyListingReaction(opts: {
  listingId: number;
  userId: number;
  sellerId: number;
  reaction: "like" | "dislike" | null;
}): Promise<{ likeCount: number; dislikeCount: number }> {
  const { listingId, userId, sellerId, reaction } = opts;
  const [existing] = await db
    .select()
    .from(listingReactionsTable)
    .where(
      and(eq(listingReactionsTable.listingId, listingId), eq(listingReactionsTable.userId, userId)),
    );

  if (reaction === null) {
    if (existing) {
      await db.delete(listingReactionsTable).where(eq(listingReactionsTable.id, existing.id));
    }
  } else if (existing) {
    await db
      .update(listingReactionsTable)
      .set({ reaction, updatedAt: new Date() })
      .where(eq(listingReactionsTable.id, existing.id));
  } else {
    await db.insert(listingReactionsTable).values({ listingId, userId, reaction });
    if (reaction === "like" && sellerId !== userId) {
      try {
        await db.insert(notificationsTable).values({
          userId: sellerId,
          actorId: userId,
          type: "like",
          listingId,
          message: "liked your listing",
        });
      } catch {
        /* non-fatal / dedupe */
      }
    }
  }

  return refreshListingReactionCounts(listingId);
}

/** POST /api/listings/:id/reactions  body: { reaction: "like"|"dislike"|null } */
router.post(
  "/listings/:id/reactions",
  requireAuth,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const listingId = parseInt(String(req.params.id), 10);
    if (!listingId) {
      res.status(400).json({ error: "Invalid listing" });
      return;
    }
    const reaction = (req.body?.reaction ?? null) as string | null;
    if (reaction !== null && reaction !== "like" && reaction !== "dislike") {
      res.status(400).json({ error: "reaction must be like, dislike, or null" });
      return;
    }

    try {
      const [listing] = await db
        .select({ id: listingsTable.id, sellerId: listingsTable.sellerId, title: listingsTable.title })
        .from(listingsTable)
        .where(eq(listingsTable.id, listingId));
      if (!listing) {
        res.status(404).json({ error: "Listing not found" });
        return;
      }

      const userId = req.userId!;
      const applyOnce = () =>
        applyListingReaction({
          listingId,
          userId,
          sellerId: listing.sellerId,
          reaction: reaction as "like" | "dislike" | null,
        });

      let counts: { likeCount: number; dislikeCount: number };
      try {
        counts = await applyOnce();
      } catch (err) {
        if (!isMissingRelationError(err)) throw err;
        // Self-heal missing listing_reactions (startup migration is non-fatal).
        await ensureListingReactionsSchema();
        counts = await applyOnce();
      }

      res.json({
        myReaction: reaction,
        ...counts,
        likeCountLabel: formatCompact(counts.likeCount),
        dislikeCountLabel: formatCompact(counts.dislikeCount),
      });
    } catch (err) {
      req.log?.error?.({ err, listingId }, "POST LISTING REACTION ERROR");
      const missing = isMissingRelationError(err);
      res.status(500).json({
        error: missing
          ? "Likes are temporarily unavailable. Please try again."
          : "Could not update reaction. Please try again.",
        code: missing ? "LISTING_REACTIONS_SCHEMA_MISSING" : "LISTING_REACTION_FAILED",
      });
    }
  },
);

/** GET /api/listings/:id/ratings — verified purchase ratings list + distribution */
router.get("/listings/:id/ratings", optionalAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(String(req.params.id), 10);
  if (!listingId) {
    res.status(400).json({ error: "Invalid listing" });
    return;
  }
  const rows = await db
    .select({
      id: reviewsTable.id,
      rating: reviewsTable.rating,
      comment: reviewsTable.comment,
      isVerifiedPurchase: reviewsTable.isVerifiedPurchase,
      createdAt: reviewsTable.createdAt,
      reviewerId: reviewsTable.reviewerId,
      reviewerName: usersTable.name,
      reviewerAvatar: usersTable.avatar,
    })
    .from(reviewsTable)
    .leftJoin(usersTable, eq(reviewsTable.reviewerId, usersTable.id))
    .where(
      and(eq(reviewsTable.listingId, listingId), eq(reviewsTable.isVerifiedPurchase, true)),
    )
    .orderBy(desc(reviewsTable.createdAt))
    .limit(50);

  const agg = await refreshListingRatingAggregates(listingId);
  res.json({ ...agg, ratings: rows });
});

/** POST /api/listings/:id/ratings — verified purchase only; upsert */
router.post(
  "/listings/:id/ratings",
  requireAuth,
  requireNotRestricted,
  async (req, res): Promise<void> => {
    const listingId = parseInt(String(req.params.id), 10);
    if (!listingId) {
      res.status(400).json({ error: "Invalid listing" });
      return;
    }
    const rating = Number(req.body?.rating);
    const comment = String(req.body?.comment ?? "").trim();
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: "Rating must be 1-5" });
      return;
    }

    const [listing] = await db
      .select({ id: listingsTable.id, sellerId: listingsTable.sellerId })
      .from(listingsTable)
      .where(eq(listingsTable.id, listingId));
    if (!listing) {
      res.status(404).json({ error: "Listing not found" });
      return;
    }
    if (listing.sellerId === req.userId) {
      res.status(403).json({ error: "Sellers cannot rate their own products" });
      return;
    }

    const [purchase] = await db
      .select({ id: transactionsTable.id })
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.userId, req.userId!),
          eq(transactionsTable.listingId, listingId),
          eq(transactionsTable.paymentStatus, "completed"),
          inArray(transactionsTable.orderStatus, ["delivered", "completed"]),
        ),
      )
      .limit(1);
    if (!purchase) {
      res.status(403).json({
        error: "Only customers with a delivered purchase can rate this product",
      });
      return;
    }

    const [existing] = await db
      .select()
      .from(reviewsTable)
      .where(
        and(eq(reviewsTable.listingId, listingId), eq(reviewsTable.reviewerId, req.userId!)),
      )
      .limit(1);

    let review;
    if (existing) {
      [review] = await db
        .update(reviewsTable)
        .set({
          rating,
          comment: comment || existing.comment,
          isVerifiedPurchase: true,
          updatedAt: new Date(),
        })
        .where(eq(reviewsTable.id, existing.id))
        .returning();
    } else {
      [review] = await db
        .insert(reviewsTable)
        .values({
          reviewerId: req.userId!,
          sellerId: listing.sellerId,
          listingId,
          rating,
          comment: comment || "Verified purchase rating",
          isVerifiedPurchase: true,
        })
        .returning();
    }

    // Refresh seller + listing aggregates
    const ratingResult = await db
      .select({ avg: avg(reviewsTable.rating), c: count() })
      .from(reviewsTable)
      .where(eq(reviewsTable.sellerId, listing.sellerId));
    await db
      .update(usersTable)
      .set({
        rating: parseFloat(String(ratingResult[0]?.avg ?? 0)) || 0,
        reviewCount: Number(ratingResult[0]?.c ?? 0),
      })
      .where(eq(usersTable.id, listing.sellerId));

    const listingAgg = await refreshListingRatingAggregates(listingId);
    res.status(existing ? 200 : 201).json({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      isVerifiedPurchase: true,
      ...listingAgg,
    });
  },
);

export {
  refreshListingReactionCounts,
  refreshListingRatingAggregates,
  refreshListingCommentCount,
  formatCompact,
};
export default router;
