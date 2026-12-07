/**
 * Unified Referral Program API — monetary commissions + points leaderboard.
 * Paths match product contract: /api/referral/me, /api/referral/top, payout.
 */
import { Router } from "express";
import {
  db,
  promoPurchaseCommissionsTable,
  referralPayoutsTable,
  usersTable,
  referralsTable,
} from "@workspace/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { requireAuth } from "../middlewares/auth";
import { getStripeClient } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import {
  commissionMinorOf,
  currentCycleMonth,
  effectiveCommissionStatus,
  fromMinor,
  loadAvailableCommissionRows,
  resolveReferralPayoutMode,
  sumCommissionBuckets,
} from "../lib/referralCommissions";
import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";

const router = Router();

const SITE = process.env.PUBLIC_BASE_URL || process.env.FRONTEND_URL || "https://flexamarket.com";

function inviteUrl(code: string | null | undefined): string {
  if (!code) return `${SITE}/auth/register`;
  return `${SITE}/auth/register?ref=${encodeURIComponent(code)}`;
}

/** GET /api/referral/me — dashboard payload for native + web ReferralScreen */
router.get("/referral/me", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
    const [me] = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        country: usersTable.country,
        referralCode: usersTable.referralCode,
        referralPoints: usersTable.referralPoints,
        referralCount: usersTable.referralCount,
        stripeAccountId: usersTable.stripeAccountId,
        stripeAccountStatus: usersTable.stripeAccountStatus,
      })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);

    if (!me) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const buckets = await sumCommissionBuckets(userId);
    const payoutMode = resolveReferralPayoutMode({
      country: me.country,
      stripeAccountId: me.stripeAccountId,
      stripeAccountStatus: me.stripeAccountStatus,
    });

    const rankResult = await db.execute<{ rank: string }>(
      sql`SELECT COUNT(*)::int AS rank FROM users WHERE referral_points > ${me.referralPoints ?? 0}`,
    );
    const rank = Number(rankResult.rows[0]?.rank ?? 0) + 1;

    const top = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        referralPoints: usersTable.referralPoints,
        referralCount: usersTable.referralCount,
      })
      .from(usersTable)
      .where(sql`${usersTable.referralPoints} > 0`)
      .orderBy(desc(usersTable.referralPoints), desc(usersTable.referralCount))
      .limit(10);

    // Qualified sales = unique buyers who generated a non-reversed commission
    const [buyerStats] = await db
      .select({
        total: sql<number>`count(distinct ${promoPurchaseCommissionsTable.buyerUserId})::int`,
      })
      .from(promoPurchaseCommissionsTable)
      .where(
        and(
          eq(promoPurchaseCommissionsTable.referrerUserId, userId),
          sql`${promoPurchaseCommissionsTable.status} <> 'reversed'`,
        ),
      );

    res.json({
      currency: buckets.currency,
      totalEarned: fromMinor(buckets.totalEarnedMinor, buckets.currency),
      available: fromMinor(buckets.availableMinor, buckets.currency),
      pending: fromMinor(buckets.pendingMinor, buckets.currency),
      paid: fromMinor(buckets.paidMinor, buckets.currency),
      processing: fromMinor(buckets.processingMinor, buckets.currency),
      totalEarnedMinor: buckets.totalEarnedMinor,
      availableMinor: buckets.availableMinor,
      pendingMinor: buckets.pendingMinor,
      paidMinor: buckets.paidMinor,
      code: me.referralCode,
      inviteUrl: inviteUrl(me.referralCode),
      referrals: me.referralCount ?? 0,
      points: me.referralPoints ?? 0,
      rank,
      qualifiedSales: Number(buyerStats?.total ?? 0),
      payoutMode,
      payoutWebUrl: `${SITE}/referral`,
      connectReady: me.stripeAccountStatus === "active" && !!me.stripeAccountId,
      country: me.country,
      cycleMonth: buckets.month,
      leaderboard: top.map((u) => ({
        id: String(u.id),
        name: u.name || "—",
        referrals: u.referralCount ?? 0,
        points: u.referralPoints ?? 0,
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /referral/me failed");
    res.status(500).json({ error: "Failed to load referral dashboard" });
  }
});

/** GET /api/referral/top?limit=10 — public points leaderboard */
router.get("/referral/top", async (req, res): Promise<void> => {
  try {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const rows = await db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        avatar: usersTable.avatar,
        referralPoints: usersTable.referralPoints,
        referralCount: usersTable.referralCount,
      })
      .from(usersTable)
      .where(sql`${usersTable.referralPoints} > 0`)
      .orderBy(desc(usersTable.referralPoints), desc(usersTable.referralCount))
      .limit(limit);

    res.json({
      leaderboard: rows.map((u, i) => ({
        rank: i + 1,
        id: String(u.id),
        name: u.name || "—",
        avatar: u.avatar ?? null,
        referrals: u.referralCount ?? 0,
        points: u.referralPoints ?? 0,
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /referral/top failed");
    res.status(500).json({ error: "Failed to load leaderboard" });
  }
});

/** GET /api/referral/history — commission + referral signup history */
router.get("/referral/history", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
    const month = currentCycleMonth();
    const [commissions, signups] = await Promise.all([
      db
        .select()
        .from(promoPurchaseCommissionsTable)
        .where(eq(promoPurchaseCommissionsTable.referrerUserId, userId))
        .orderBy(desc(promoPurchaseCommissionsTable.createdAt))
        .limit(100),
      db
        .select({
          id: referralsTable.id,
          status: referralsTable.status,
          pointsAwarded: referralsTable.pointsAwarded,
          createdAt: referralsTable.createdAt,
          referredName: usersTable.name,
        })
        .from(referralsTable)
        .leftJoin(usersTable, eq(referralsTable.referredUserId, usersTable.id))
        .where(eq(referralsTable.referrerId, userId))
        .orderBy(desc(referralsTable.createdAt))
        .limit(50),
    ]);

    res.json({
      commissions: commissions.map((r) => ({
        id: r.id,
        amount: fromMinor(commissionMinorOf(r), r.currency || "USD"),
        amountMinor: commissionMinorOf(r),
        purchaseAmount: r.purchaseAmount,
        cycleMonth: r.cycleMonth,
        status: effectiveCommissionStatus(r, month),
        rawStatus: r.status,
        transactionId: r.transactionId,
        createdAt: r.createdAt,
      })),
      signups: signups.map((h) => ({
        id: h.id,
        status: h.status,
        pointsAwarded: h.pointsAwarded,
        createdAt: h.createdAt,
        referredName: h.referredName ?? "—",
      })),
    });
  } catch (err) {
    logger.error({ err }, "GET /referral/history failed");
    res.status(500).json({ error: "Failed to load history" });
  }
});

/**
 * POST /api/referral/payout
 * Body: { idempotencyKey?: string }
 * - US with active Connect → Stripe Transfer (minor units)
 * - Haiti / DR → create web_request payout (fulfill on flexamarket.com); native gets redirect
 * Never credits FM Wallet / recharge / loans.
 */
router.post("/referral/payout", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
    const idempotencyKey =
      String(req.body?.idempotencyKey || "").trim() ||
      `ref-payout-${userId}-${currentCycleMonth()}-${Date.now()}`;

    // Idempotent replay
    const [existing] = await db
      .select()
      .from(referralPayoutsTable)
      .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey))
      .limit(1);
    if (existing) {
      res.json({
        id: existing.id,
        status: existing.status,
        amount: fromMinor(existing.amountMinor, existing.currency),
        amountMinor: existing.amountMinor,
        method: existing.method,
        duplicate: true,
      });
      return;
    }

    const [me] = await db
      .select({
        country: usersTable.country,
        stripeAccountId: usersTable.stripeAccountId,
        stripeAccountStatus: usersTable.stripeAccountStatus,
      })
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1);

    if (!me) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    const payoutMode = resolveReferralPayoutMode({
      country: me.country,
      stripeAccountId: me.stripeAccountId,
      stripeAccountStatus: me.stripeAccountStatus,
    });

    if (payoutMode === "unavailable") {
      res.status(403).json({
        error: "Referral payouts are not available for your account country",
        code: "REFERRAL_PAYOUT_UNAVAILABLE",
        payoutMode,
      });
      return;
    }

    // Haiti: native store apps must open web — do not process cash payout in-app.
    if (payoutMode === "web" && isStoreNativeApp(req.get("user-agent") || undefined)) {
      res.status(403).json({
        error: "Request payout on flexamarket.com",
        code: "REFERRAL_PAYOUT_WEB_ONLY",
        payoutMode: "web",
        payoutWebUrl: `${SITE}/referral`,
      });
      return;
    }

    const available = await loadAvailableCommissionRows(userId);
    if (available.length === 0) {
      res.status(400).json({
        error: "No available commissions to pay out",
        code: "REFERRAL_NOTHING_AVAILABLE",
      });
      return;
    }

    const amountMinor = available.reduce((s, r) => s + commissionMinorOf(r), 0);
    if (amountMinor <= 0) {
      res.status(400).json({ error: "Nothing to pay out", code: "REFERRAL_NOTHING_AVAILABLE" });
      return;
    }

    const currency = available[0]?.currency || "USD";
    const commissionIds = available.map((r) => r.id);
    const method = payoutMode === "stripe" ? "stripe" : "web_request";

    // Lock rows → processing (transactional)
    await db.transaction(async (tx) => {
      await tx.insert(referralPayoutsTable).values({
        userId,
        amountMinor,
        currency,
        method,
        status: "processing",
        country: me.country,
        stripeAccountId: me.stripeAccountId,
        idempotencyKey,
        commissionIds: JSON.stringify(commissionIds),
      });

      await tx
        .update(promoPurchaseCommissionsTable)
        .set({ status: "processing", updatedAt: new Date() })
        .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));
    });

    const [payout] = await db
      .select()
      .from(referralPayoutsTable)
      .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey))
      .limit(1);

    if (method === "web_request") {
      // Web fulfillment queue — no wallet credit, no Stripe secret exposure.
      res.status(201).json({
        id: payout?.id,
        status: "processing",
        amount: fromMinor(amountMinor, currency),
        amountMinor,
        method,
        payoutMode: "web",
        message: "Payout request submitted. Complete or track it on flexamarket.com.",
        payoutWebUrl: `${SITE}/referral`,
      });
      return;
    }

    // Stripe Connect transfer
    if (!me.stripeAccountId || me.stripeAccountStatus !== "active") {
      await db
        .update(referralPayoutsTable)
        .set({ status: "failed", failureReason: "Connect not active", updatedAt: new Date() })
        .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey));
      await db
        .update(promoPurchaseCommissionsTable)
        .set({ status: "available", updatedAt: new Date() })
        .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));
      res.status(400).json({
        error: "Complete Stripe Connect onboarding on the website first",
        code: "REFERRAL_CONNECT_REQUIRED",
        payoutMode: "web",
        payoutWebUrl: `${SITE}/settings/payments`,
      });
      return;
    }

    try {
      const stripe = await getStripeClient();
      const transfer = await stripe.transfers.create(
        {
          amount: amountMinor,
          currency: currency.toLowerCase(),
          destination: me.stripeAccountId,
          transfer_group: `referral-payout-${payout?.id ?? userId}`,
          metadata: {
            flexaModule: "referral",
            userId: String(userId),
            payoutId: String(payout?.id ?? ""),
            idempotencyKey,
          },
        },
        { idempotencyKey: `referral-payout-${idempotencyKey}` },
      );

      await db.transaction(async (tx) => {
        await tx
          .update(referralPayoutsTable)
          .set({
            status: "paid",
            stripeTransferId: transfer.id,
            paidAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey));
        await tx
          .update(promoPurchaseCommissionsTable)
          .set({
            status: "paid",
            payoutId: payout?.id ?? null,
            updatedAt: new Date(),
          })
          .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));
      });

      res.status(201).json({
        id: payout?.id,
        status: "paid",
        amount: fromMinor(amountMinor, currency),
        amountMinor,
        method: "stripe",
        stripeTransferId: transfer.id,
      });
    } catch (err: unknown) {
      const msg = String((err as { message?: string })?.message || err);
      logger.error({ err, userId }, "referral Stripe payout failed");
      await db
        .update(referralPayoutsTable)
        .set({ status: "failed", failureReason: msg.slice(0, 500), updatedAt: new Date() })
        .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey));
      await db
        .update(promoPurchaseCommissionsTable)
        .set({ status: "available", updatedAt: new Date() })
        .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));
      res.status(502).json({
        error: "Stripe payout failed. Commissions restored to available.",
        code: "REFERRAL_STRIPE_PAYOUT_FAILED",
      });
    }
  } catch (err) {
    logger.error({ err }, "POST /referral/payout failed");
    res.status(500).json({ error: "Payout failed" });
  }
});

export default router;
