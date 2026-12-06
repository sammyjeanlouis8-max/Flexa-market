import { Router } from "express";
import {
  db,
  commentsTable,
  usersTable,
  listingsTable,
  notificationsTable,
  commentLikesTable,
  commentReactionsTable,
  transactionsTable,
} from "@workspace/db";
import { eq, isNull, and, desc, count, sql, inArray } from "drizzle-orm";
import { requireAuth, optionalAuth, requireNotRestricted } from "../middlewares/auth";
import { emitNewListingComment } from "../lib/socketServer";

const router = Router();

const MAX_COMMENT_LENGTH = 1000;

// ─── Rate limit helper (simple in-memory: 10 comments/user/hour) ──────────────
const commentLog = new Map<number, number[]>();
function checkRateLimit(userId: number): boolean {
  const now = Date.now();
  const times = (commentLog.get(userId) ?? []).filter((t) => now - t < 3_600_000);
  if (times.length >= 10) return false;
  times.push(now);
  commentLog.set(userId, times);
  return true;
}

async function verifiedBuyerIdsForListing(listingId: number, userIds: number[]): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  try {
    const rows = await db
      .select({ buyerId: transactionsTable.userId })
      .from(transactionsTable)
      .where(
        and(
          eq(transactionsTable.listingId, listingId),
          inArray(transactionsTable.userId, userIds),
          eq(transactionsTable.paymentStatus, "completed"),
          inArray(transactionsTable.orderStatus, ["delivered", "completed"]),
        ),
      );
    return new Set(rows.map((r) => r.buyerId).filter((id): id is number => typeof id === "number"));
  } catch {
    return new Set();
  }
}

/** Optional edit metadata — columns may be missing until migration applies. */
async function loadCommentEditMeta(
  ids: number[],
): Promise<Map<number, { isEdited: boolean; editedAt: string | null; updatedAt: string | null }>> {
  const map = new Map<number, { isEdited: boolean; editedAt: string | null; updatedAt: string | null }>();
  if (!ids.length) return map;
  try {
    const idList = sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    );
    const result = await db.execute(sql`
      SELECT id,
             coalesce(is_edited, false) AS "isEdited",
             edited_at AS "editedAt",
             updated_at AS "updatedAt"
      FROM comments
      WHERE id IN (${idList})
    `);
    const rows = (result as any)?.rows ?? (Array.isArray(result) ? result : []);
    for (const r of rows) {
      map.set(Number(r.id), {
        isEdited: !!r.isEdited,
        editedAt: r.editedAt ? new Date(r.editedAt).toISOString() : null,
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
      });
    }
  } catch {
    /* columns not present yet */
  }
  return map;
}

function mapCommentRow(
  r: {
    id: number;
    content: string;
    parentId: number | null;
    isDeleted: boolean;
    createdAt: Date;
    userId: number;
    userName: string | null;
    userAvatar: string | null;
    userIsVerified: boolean | null;
    isEdited?: boolean | null;
    editedAt?: string | Date | null;
    updatedAt?: string | Date | null;
  },
  extras: { likeCount: number; isLikedByMe: boolean; isVerifiedBuyer: boolean },
) {
  return {
    id: r.id,
    content: r.isDeleted ? "[deleted]" : r.content,
    parentId: r.parentId,
    isDeleted: r.isDeleted,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
    updatedAt:
      r.updatedAt instanceof Date ? r.updatedAt.toISOString() : (r.updatedAt as string | null) ?? null,
    editedAt: r.editedAt instanceof Date ? r.editedAt.toISOString() : (r.editedAt as string | null) ?? null,
    isEdited: !!r.isEdited,
    userId: r.userId,
    userName: r.userName,
    userAvatar: r.userAvatar,
    userIsVerified: !!r.userIsVerified,
    isVerifiedBuyer: extras.isVerifiedBuyer,
    likeCount: extras.likeCount,
    isLikedByMe: extras.isLikedByMe,
    isLiked: extras.isLikedByMe,
  };
}

// GET /api/listings/:id/comments?sort=newest|oldest|liked&limit=&offset=
router.get("/listings/:id/comments", optionalAuth, async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id as string, 10);
  if (!listingId) {
    res.status(400).json({ error: "Invalid listing" });
    return;
  }
  const sort = String(req.query.sort || "newest");
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || "20"), 10) || 20));
  const offset = Math.max(0, parseInt(String(req.query.offset || "0"), 10) || 0);

  const whereListing = req.userId
    ? and(
        eq(commentsTable.listingId, listingId),
        sql`NOT EXISTS (SELECT 1 FROM user_blocks ub WHERE ub.blocker_id = ${req.userId} AND ub.blocked_id = ${commentsTable.userId})`,
      )
    : eq(commentsTable.listingId, listingId);

  try {
    const [totalRow] = await db
      .select({ c: count() })
      .from(commentsTable)
      .where(
        and(eq(commentsTable.listingId, listingId), eq(commentsTable.isDeleted, false), isNull(commentsTable.parentId)),
      );
    const total = Number(totalRow?.c ?? 0);

    // Base columns only via Drizzle — never SELECT is_edited/edited_at/updated_at here.
    const rows = await db
      .select({
        id: commentsTable.id,
        content: commentsTable.content,
        parentId: commentsTable.parentId,
        isDeleted: commentsTable.isDeleted,
        createdAt: commentsTable.createdAt,
        userId: commentsTable.userId,
        userName: usersTable.name,
        userAvatar: usersTable.avatar,
        userIsVerified: usersTable.isVerified,
      })
      .from(commentsTable)
      .leftJoin(usersTable, eq(commentsTable.userId, usersTable.id))
      .where(whereListing)
      .orderBy(sort === "oldest" ? commentsTable.createdAt : desc(commentsTable.createdAt))
      .limit(limit)
      .offset(offset);

    const allIds = rows.map((r) => r.id);
    const authorIds = [...new Set(rows.map((r) => r.userId))];
    const editMeta = await loadCommentEditMeta(allIds);

    const likeCounts = allIds.length
      ? await db
          .select({ commentId: commentLikesTable.commentId, cnt: count() })
          .from(commentLikesTable)
          .where(inArray(commentLikesTable.commentId, allIds))
          .groupBy(commentLikesTable.commentId)
      : [];
    const likeCountMap = new Map(likeCounts.map((l) => [l.commentId, Number(l.cnt)]));

    let userLikedSet = new Set<number>();
    if (req.userId && allIds.length) {
      const userLikes = await db
        .select({ commentId: commentLikesTable.commentId })
        .from(commentLikesTable)
        .where(and(eq(commentLikesTable.userId, req.userId), inArray(commentLikesTable.commentId, allIds)));
      userLikedSet = new Set(userLikes.map((l) => l.commentId));
    }

    const verifiedBuyers = await verifiedBuyerIdsForListing(listingId, authorIds);

    const topLevel = rows.filter((r) => !r.parentId);
    const replies = rows.filter((r) => r.parentId);

    const enrich = (r: (typeof rows)[0]) => {
      const meta = editMeta.get(r.id);
      return mapCommentRow(
        {
          ...r,
          isEdited: meta?.isEdited ?? false,
          editedAt: meta?.editedAt ?? null,
          updatedAt: meta?.updatedAt ?? null,
        },
        {
          likeCount: likeCountMap.get(r.id) ?? 0,
          isLikedByMe: userLikedSet.has(r.id),
          isVerifiedBuyer: verifiedBuyers.has(r.userId),
        },
      );
    };

    let nested = topLevel.map((c) => ({
      ...enrich(c),
      replies: replies.filter((r) => r.parentId === c.id).map(enrich),
    }));

    if (sort === "liked") {
      nested = [...nested].sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0));
    }

    const hasMore = offset + nested.length < total;

    res.set("Cache-Control", "no-store");
    res.json({
      comments: nested,
      total,
      limit,
      offset,
      hasMore,
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "GET LISTING COMMENTS ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/listings/:id/comments
router.post("/listings/:id/comments", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const listingId = parseInt(req.params.id as string, 10);
  if (!listingId) {
    res.status(400).json({ error: "Invalid listing" });
    return;
  }

  const { content, parentId } = req.body as { content: string; parentId?: number };
  if (!content || !content.trim()) {
    res.status(400).json({ error: "Comment cannot be empty" });
    return;
  }
  if (content.trim().length > MAX_COMMENT_LENGTH) {
    res.status(400).json({ error: `Comment too long (max ${MAX_COMMENT_LENGTH} chars)` });
    return;
  }

  const lower = content.trim().toLowerCase();
  const blockedPatterns = [
    /bit\.ly\//i,
    /free\s*money/i,
    /whatsapp\s*\+?\d{8,}/i,
    /(crypto|bitcoin|usdt)\s*(giveaway|double)/i,
  ];
  if (blockedPatterns.some((re) => re.test(lower))) {
    res.status(400).json({ error: "Comment blocked by moderation. Remove promotional or suspicious links." });
    return;
  }

  if (!checkRateLimit(req.userId!)) {
    res.status(429).json({ error: "You're commenting too fast. Please wait a moment." });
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

    if (parentId) {
      const [parent] = await db
        .select({ id: commentsTable.id })
        .from(commentsTable)
        .where(and(eq(commentsTable.id, parentId), eq(commentsTable.listingId, listingId)));
      if (!parent) {
        res.status(400).json({ error: "Parent comment not found" });
        return;
      }
    }

    // Insert + return only base columns (edit metadata omitted from Drizzle schema).
    const [comment] = await db
      .insert(commentsTable)
      .values({
        listingId,
        userId: req.userId!,
        content: content.trim(),
        parentId: parentId ?? null,
      })
      .returning({
        id: commentsTable.id,
        content: commentsTable.content,
        parentId: commentsTable.parentId,
        isDeleted: commentsTable.isDeleted,
        createdAt: commentsTable.createdAt,
        userId: commentsTable.userId,
      });

    const [actor] = await db
      .select({ name: usersTable.name, avatar: usersTable.avatar, isVerified: usersTable.isVerified })
      .from(usersTable)
      .where(eq(usersTable.id, req.userId!));

    if (!parentId && listing.sellerId !== req.userId) {
      await db
        .insert(notificationsTable)
        .values({
          userId: listing.sellerId,
          actorId: req.userId!,
          type: "comment",
          listingId: listing.id,
          commentId: comment.id,
          message: "commented on your listing",
        })
        .catch(() => {});
    }

    if (parentId) {
      const [parent] = await db
        .select({ userId: commentsTable.userId })
        .from(commentsTable)
        .where(eq(commentsTable.id, parentId));
      if (parent && parent.userId !== req.userId) {
        const isSellerReply = listing.sellerId === req.userId;
        await db
          .insert(notificationsTable)
          .values({
            userId: parent.userId,
            actorId: req.userId!,
            type: isSellerReply ? "seller_comment_reply" : "comment_reply",
            listingId: listing.id,
            commentId: comment.id,
            message: isSellerReply ? "Seller replied to your comment" : "replied to your comment",
          })
          .catch(() => {});
      }
    }

    const verified = await verifiedBuyerIdsForListing(listingId, [req.userId!]);
    const payload = {
      id: comment.id,
      content: comment.content,
      parentId: comment.parentId,
      isDeleted: false,
      isEdited: false,
      createdAt: comment.createdAt.toISOString(),
      userId: req.userId!,
      userName: actor?.name ?? null,
      userAvatar: actor?.avatar ?? null,
      userIsVerified: !!actor?.isVerified,
      isVerifiedBuyer: verified.has(req.userId!),
      listingId,
      likeCount: 0,
      isLikedByMe: false,
      isLiked: false,
      replies: [],
    };

    emitNewListingComment(listingId, payload);

    try {
      const { refreshListingCommentCount } = await import("./engagement");
      await refreshListingCommentCount(listingId);
    } catch {
      /* non-fatal */
    }

    res.status(201).json(payload);
  } catch (err: any) {
    req.log?.error?.({ err }, "POST LISTING COMMENT ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

// PATCH /api/comments/:id  — owner only (edit content)
router.patch("/comments/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const { content } = req.body as { content: string };
  if (!content?.trim()) {
    res.status(400).json({ error: "Content required" });
    return;
  }
  if (content.trim().length > MAX_COMMENT_LENGTH) {
    res.status(400).json({ error: "Comment too long" });
    return;
  }

  try {
    const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, id));
    if (!comment) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }
    if (comment.isDeleted) {
      res.status(400).json({ error: "Cannot edit deleted comment" });
      return;
    }
    if (comment.userId !== req.userId) {
      res.status(403).json({ error: "Not allowed" });
      return;
    }

    const trimmed = content.trim();
    // Prefer writing edit metadata when columns exist; fall back to content-only.
    try {
      await db.execute(sql`
        UPDATE comments
        SET content = ${trimmed},
            is_edited = TRUE,
            edited_at = NOW(),
            updated_at = NOW()
        WHERE id = ${id}
      `);
    } catch {
      await db.update(commentsTable).set({ content: trimmed }).where(eq(commentsTable.id, id));
    }

    const meta = await loadCommentEditMeta([id]);
    const m = meta.get(id);
    res.json({
      id,
      content: trimmed,
      isEdited: m?.isEdited ?? true,
      editedAt: m?.editedAt ?? new Date().toISOString(),
      updatedAt: m?.updatedAt ?? new Date().toISOString(),
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "PATCH COMMENT ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/comments/:id  — owner or admin only (sellers may reply, not delete criticism)
router.delete("/comments/:id", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  try {
    const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, id));
    if (!comment) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }

    const allowed = comment.userId === req.userId || !!req.user?.isAdmin;
    if (!allowed) {
      res.status(403).json({ error: "Sellers cannot delete customer comments. Report abuse instead." });
      return;
    }

    await db.update(commentsTable).set({ isDeleted: true, content: "" }).where(eq(commentsTable.id, id));
    try {
      const { refreshListingCommentCount } = await import("./engagement");
      await refreshListingCommentCount(comment.listingId);
    } catch {
      /* non-fatal */
    }
    res.json({ message: "Comment deleted" });
  } catch (err: any) {
    req.log?.error?.({ err }, "DELETE COMMENT ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** POST /api/comments/:id/reactions — like XOR dislike on a product comment */
router.post("/comments/:id/reactions", requireAuth, requireNotRestricted, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  const reaction = (req.body?.reaction ?? null) as string | null;
  if (reaction !== null && reaction !== "like" && reaction !== "dislike") {
    res.status(400).json({ error: "reaction must be like, dislike, or null" });
    return;
  }
  try {
    const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, id));
    if (!comment || comment.isDeleted) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }

    const [existing] = await db
      .select()
      .from(commentReactionsTable)
      .where(and(eq(commentReactionsTable.commentId, id), eq(commentReactionsTable.userId, req.userId!)));

    if (reaction === null) {
      if (existing) await db.delete(commentReactionsTable).where(eq(commentReactionsTable.id, existing.id));
    } else if (existing) {
      await db.update(commentReactionsTable).set({ reaction }).where(eq(commentReactionsTable.id, existing.id));
    } else {
      await db.insert(commentReactionsTable).values({ commentId: id, userId: req.userId!, reaction });
      if (reaction === "like" && comment.userId !== req.userId) {
        await db
          .insert(notificationsTable)
          .values({
            userId: comment.userId,
            actorId: req.userId!,
            type: "comment_like",
            listingId: comment.listingId,
            commentId: id,
            message: "liked your comment",
          })
          .catch(() => {});
      }
    }

    if (reaction === "like") {
      const [liked] = await db
        .select()
        .from(commentLikesTable)
        .where(and(eq(commentLikesTable.commentId, id), eq(commentLikesTable.userId, req.userId!)));
      if (!liked) await db.insert(commentLikesTable).values({ commentId: id, userId: req.userId! });
    } else {
      await db
        .delete(commentLikesTable)
        .where(and(eq(commentLikesTable.commentId, id), eq(commentLikesTable.userId, req.userId!)));
    }

    const [likes] = await db
      .select({ c: count() })
      .from(commentReactionsTable)
      .where(and(eq(commentReactionsTable.commentId, id), eq(commentReactionsTable.reaction, "like")));
    const [dislikes] = await db
      .select({ c: count() })
      .from(commentReactionsTable)
      .where(and(eq(commentReactionsTable.commentId, id), eq(commentReactionsTable.reaction, "dislike")));

    res.json({
      myReaction: reaction,
      likeCount: Number(likes?.c ?? 0),
      dislikeCount: Number(dislikes?.c ?? 0),
      isLikedByMe: reaction === "like",
      isLiked: reaction === "like",
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "COMMENT REACTION ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

// POST /api/comments/:id/like  — toggle like on a comment
router.post("/comments/:id/like", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  try {
    const [comment] = await db.select().from(commentsTable).where(eq(commentsTable.id, id));
    if (!comment || comment.isDeleted) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }

    const [existing] = await db
      .select()
      .from(commentLikesTable)
      .where(and(eq(commentLikesTable.commentId, id), eq(commentLikesTable.userId, req.userId!)));

    if (!existing) {
      await db.insert(commentLikesTable).values({ commentId: id, userId: req.userId! });
      if (comment.userId !== req.userId) {
        await db
          .insert(notificationsTable)
          .values({
            userId: comment.userId,
            actorId: req.userId!,
            type: "comment_like",
            listingId: comment.listingId,
            commentId: id,
          })
          .catch(() => {});
      }
    }

    const [{ cnt }] = await db.select({ cnt: count() }).from(commentLikesTable).where(eq(commentLikesTable.commentId, id));
    res.json({ likeCount: Number(cnt), isLikedByMe: true, isLiked: true });
  } catch (err: any) {
    req.log?.error?.({ err }, "COMMENT LIKE ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

// DELETE /api/comments/:id/like  — unlike a comment
router.delete("/comments/:id/like", requireAuth, async (req, res): Promise<void> => {
  const id = parseInt(req.params.id as string, 10);
  try {
    await db
      .delete(commentLikesTable)
      .where(and(eq(commentLikesTable.commentId, id), eq(commentLikesTable.userId, req.userId!)));

    const [{ cnt }] = await db.select({ cnt: count() }).from(commentLikesTable).where(eq(commentLikesTable.commentId, id));
    res.json({ likeCount: Number(cnt), isLikedByMe: false, isLiked: false });
  } catch (err: any) {
    req.log?.error?.({ err }, "COMMENT UNLIKE ERROR");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
