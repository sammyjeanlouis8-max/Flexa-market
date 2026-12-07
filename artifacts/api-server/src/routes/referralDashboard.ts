/**
 * Unified Referral Program API — monetary commissions + points leaderboard.
 * Website payout methods: Stripe Connect + FM Card (Haiti keeps both selectable).
 * Native store apps: dashboard + history only; FM Card / MonCash cashout stay on web.
 */
import { Router } from "express";
import {
  db,
  promoPurchaseCommissionsTable,
  referralPayoutsTable,
  usersTable,
  referralsTable,
  promoWalletTable,
  walletTransactionsTable,
} from "@workspace/db";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { requireAuth, requireAdmin } from "../middlewares/auth";
import { getStripeClient } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import {
  commissionMinorOf,
  currentCycleMonth,
  effectiveCommissionStatus,
  fromMinor,
  getReferralSettings,
  loadAvailableCommissionRows,
  resolveAvailablePayoutMethods,
  sumCommissionBuckets,
  writeReferralSetting,
  type ReferralPayoutMethod,
} from "../lib/referralCommissions";
import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import { getOrCreateWallet } from "./wallet";

const router = Router();

const SITE = process.env.PUBLIC_BASE_URL || process.env.FRONTEND_URL || "https://flexamarket.com";

function inviteUrl(code: string | null | undefined): string {
  if (!code) return `${SITE}/auth/register`;
  return `${SITE}/auth/register?ref=${encodeURIComponent(code)}`;
}

/** GET /api/referral/me */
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

    const [buckets, settings] = await Promise.all([
      sumCommissionBuckets(userId),
      getReferralSettings(),
    ]);
    const methodsInfo = resolveAvailablePayoutMethods({
      country: me.country,
      settings,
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

    const storeNative = isStoreNativeApp(req.get("user-agent") || undefined);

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
      minPayoutMinor: settings.minPayoutMinor,
      minPayout: fromMinor(settings.minPayoutMinor, buckets.currency),
      code: me.referralCode,
      inviteUrl: inviteUrl(me.referralCode),
      referrals: me.referralCount ?? 0,
      points: me.referralPoints ?? 0,
      rank,
      qualifiedSales: Number(buyerStats?.total ?? 0),
      /** @deprecated use payoutMethods — kept for older clients */
      payoutMode: storeNative
        ? "web"
        : methodsInfo.methods.includes("stripe") && methodsInfo.stripeConnectReady
          ? "stripe"
          : methodsInfo.methods.includes("fm_card")
            ? "web"
            : "unavailable",
      payoutMethods: methodsInfo.methods,
      stripeConnectReady: methodsInfo.stripeConnectReady,
      primaryHint: methodsInfo.primaryHint,
      payoutWebUrl: `${SITE}/referral`,
      connectOnboardUrl: `${SITE}/settings/payments`,
      connectReady: methodsInfo.stripeConnectReady,
      country: me.country,
      cycleMonth: buckets.month,
      referralOfNetPct: settings.referralOfNetPct,
      validationDays: settings.validationDays,
      /** Native store: FM Card / MonCash cashout stay on website only */
      nativePayoutBlocked: storeNative,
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

router.get("/referral/history", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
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
        amount: fromMinor(commissionMinorOf(r), (r as any).currency || "USD"),
        amountMinor: commissionMinorOf(r),
        purchaseAmount: r.purchaseAmount,
        cycleMonth: r.cycleMonth,
        status: effectiveCommissionStatus(r),
        rawStatus: r.status,
        transactionId: r.transactionId,
        availableAt: (r as any).availableAt ?? null,
        sourceType: (r as any).sourceType ?? "purchase",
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
 * Body: { method: "stripe"|"fm_card", amountMinor?: number, idempotencyKey?: string }
 */
router.post("/referral/payout", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
    const methodRaw = String(req.body?.method || "").trim().toLowerCase();
    const method = methodRaw as ReferralPayoutMethod;
    if (method !== "stripe" && method !== "fm_card") {
      res.status(400).json({
        error: "method must be stripe or fm_card",
        code: "REFERRAL_METHOD_REQUIRED",
      });
      return;
    }

    const storeNative = isStoreNativeApp(req.get("user-agent") || undefined);
    // Native apps: never credit FM Card / run MonCash — website only.
    if (storeNative) {
      res.status(403).json({
        error: "Request payout on flexamarket.com (FM Card & MonCash are website-only)",
        code: "REFERRAL_PAYOUT_WEB_ONLY",
        payoutWebUrl: `${SITE}/referral`,
      });
      return;
    }

    const idempotencyKey =
      String(req.body?.idempotencyKey || "").trim() ||
      `ref-payout-${userId}-${method}-${Date.now()}`;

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
        paymentRef: existing.stripeTransferId || `REF-PAY-${existing.id}`,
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

    const settings = await getReferralSettings();
    const methodsInfo = resolveAvailablePayoutMethods({
      country: me.country,
      settings,
      stripeAccountId: me.stripeAccountId,
      stripeAccountStatus: me.stripeAccountStatus,
    });
    if (!methodsInfo.methods.includes(method)) {
      res.status(403).json({
        error: "Selected payout method is not enabled for your account",
        code: "REFERRAL_METHOD_DISABLED",
        payoutMethods: methodsInfo.methods,
      });
      return;
    }

    const available = await loadAvailableCommissionRows(userId);
    const availableMinorTotal = available.reduce((s, r) => s + commissionMinorOf(r), 0);
    if (availableMinorTotal <= 0 || available.length === 0) {
      res.status(400).json({
        error: "No available commissions to pay out",
        code: "REFERRAL_NOTHING_AVAILABLE",
      });
      return;
    }

    let amountMinor =
      req.body?.amountMinor != null ? Math.floor(Number(req.body.amountMinor)) : availableMinorTotal;
    if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
      res.status(400).json({ error: "Invalid amount", code: "REFERRAL_INVALID_AMOUNT" });
      return;
    }
    if (amountMinor > availableMinorTotal) {
      res.status(400).json({
        error: "Amount exceeds available commission",
        code: "REFERRAL_AMOUNT_EXCEEDS",
        availableMinor: availableMinorTotal,
      });
      return;
    }
    if (amountMinor < settings.minPayoutMinor) {
      res.status(400).json({
        error: `Minimum payout is ${fromMinor(settings.minPayoutMinor)}`,
        code: "REFERRAL_BELOW_MINIMUM",
        minPayoutMinor: settings.minPayoutMinor,
      });
      return;
    }

    // Select commission rows covering amountMinor (FIFO)
    const selected: typeof available = [];
    let remaining = amountMinor;
    for (const row of available) {
      if (remaining <= 0) break;
      selected.push(row);
      remaining -= commissionMinorOf(row);
    }
    // If FIFO overshoots slightly, still pay exact amountMinor and mark selected paid.
    const currency = available[0]?.currency || "USD";
    const commissionIds = selected.map((r) => r.id);

    if (settings.requirePayoutApproval) {
      await db.transaction(async (tx) => {
        await tx.insert(referralPayoutsTable).values({
          userId,
          amountMinor,
          currency,
          method,
          status: "pending_approval",
          country: me.country,
          stripeAccountId: method === "stripe" ? me.stripeAccountId : null,
          idempotencyKey,
          commissionIds: JSON.stringify(commissionIds),
        });
        await tx
          .update(promoPurchaseCommissionsTable)
          .set({ status: "processing", updatedAt: new Date() })
          .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));
      });
      const [pending] = await db
        .select()
        .from(referralPayoutsTable)
        .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey))
        .limit(1);
      res.status(202).json({
        id: pending?.id,
        status: "pending_approval",
        amount: fromMinor(amountMinor, currency),
        amountMinor,
        method,
        message: "Payout submitted for admin approval",
      });
      return;
    }

    if (method === "stripe") {
      if (!me.stripeAccountId || me.stripeAccountStatus !== "active") {
        res.status(400).json({
          error: "Complete Stripe Connect onboarding first. Stripe verifies identity and bank eligibility.",
          code: "REFERRAL_CONNECT_REQUIRED",
          connectOnboardUrl: `${SITE}/settings/payments`,
          payoutMethods: methodsInfo.methods,
        });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.insert(referralPayoutsTable).values({
          userId,
          amountMinor,
          currency,
          method: "stripe",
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

      try {
        const stripe = await getStripeClient();
        const transfer = await stripe.transfers.create(
          {
            amount: amountMinor,
            currency: currency.toLowerCase(),
            destination: me.stripeAccountId!,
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
          paymentRef: transfer.id,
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
          error: msg.includes("account")
            ? "Stripe rejected eligibility. You can use FM Card instead."
            : "Stripe payout failed. Commissions restored to available.",
          code: "REFERRAL_STRIPE_PAYOUT_FAILED",
          payoutMethods: methodsInfo.methods,
        });
      }
      return;
    }

    // ── FM Card credit (reuse existing promo_wallets + wallet_transactions) ──
    const paymentRef = `REF-FM-${userId}-${Date.now()}`;
    const amountUsd = fromMinor(amountMinor, currency);
    await getOrCreateWallet(userId);

    await db.transaction(async (tx) => {
      await tx.insert(referralPayoutsTable).values({
        userId,
        amountMinor,
        currency,
        method: "fm_card",
        status: "processing",
        country: me.country,
        idempotencyKey,
        commissionIds: JSON.stringify(commissionIds),
        stripeTransferId: paymentRef,
      });
      await tx
        .update(promoPurchaseCommissionsTable)
        .set({ status: "processing", updatedAt: new Date() })
        .where(inArray(promoPurchaseCommissionsTable.id, commissionIds));

      await tx
        .update(promoWalletTable)
        .set({
          balanceUsd: sql`${promoWalletTable.balanceUsd} + ${amountUsd}`,
          updatedAt: new Date(),
        })
        .where(eq(promoWalletTable.userId, userId));

      await tx.insert(walletTransactionsTable).values({
        userId,
        type: "referral_commission_income",
        amountUsd,
        status: "completed",
        paymentRef,
        note: `Referral commission payout → FM Card (${commissionIds.length} row(s))`,
        confirmedAt: new Date(),
      });

      const [payout] = await tx
        .select()
        .from(referralPayoutsTable)
        .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey))
        .limit(1);

      await tx
        .update(referralPayoutsTable)
        .set({ status: "paid", paidAt: new Date(), updatedAt: new Date() })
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

    const [payout] = await db
      .select()
      .from(referralPayoutsTable)
      .where(eq(referralPayoutsTable.idempotencyKey, idempotencyKey))
      .limit(1);

    res.status(201).json({
      id: payout?.id,
      status: "paid",
      amount: amountUsd,
      amountMinor,
      method: "fm_card",
      paymentRef,
      message:
        "Credited to your FM Card. Open FM Card → Cash Out → MonCash to withdraw on the website.",
      cashOutUrl: `${SITE}/wallet`,
    });
  } catch (err) {
    logger.error({ err }, "POST /referral/payout failed");
    res.status(500).json({ error: "Payout failed" });
  }
});

/** GET /api/admin/referral/settings */
router.get("/admin/referral/settings", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const settings = await getReferralSettings();
    res.json(settings);
  } catch (err) {
    logger.error({ err }, "GET /admin/referral/settings failed");
    res.status(500).json({ error: "Failed to load settings" });
  }
});

/** PUT /api/admin/referral/settings */
router.put("/admin/referral/settings", requireAdmin, async (req, res): Promise<void> => {
  try {
    const body = req.body || {};
    if (body.referralOfNetPct != null) {
      const pct = Number(body.referralOfNetPct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 0.5) {
        res.status(400).json({ error: "referralOfNetPct must be 0–0.5" });
        return;
      }
      await writeReferralSetting("referral_of_net_revenue_pct", String(pct));
    }
    if (body.minPayoutMinor != null) {
      const min = Math.floor(Number(body.minPayoutMinor));
      if (!Number.isFinite(min) || min < 0) {
        res.status(400).json({ error: "Invalid minPayoutMinor" });
        return;
      }
      await writeReferralSetting("referral_min_payout_minor", String(min));
    }
    if (body.validationDays != null) {
      const days = Math.floor(Number(body.validationDays));
      if (!Number.isFinite(days) || days < 0 || days > 90) {
        res.status(400).json({ error: "validationDays must be 0–90" });
        return;
      }
      await writeReferralSetting("referral_validation_days", String(days));
    }
    if (body.payoutMethods != null) {
      await writeReferralSetting("referral_payout_methods", String(body.payoutMethods));
    }
    if (body.countryAllowlist != null) {
      await writeReferralSetting("referral_payout_countries", String(body.countryAllowlist));
    }
    if (body.requirePayoutApproval != null) {
      await writeReferralSetting(
        "referral_payout_require_approval",
        body.requirePayoutApproval ? "true" : "false",
      );
    }
    const settings = await getReferralSettings();
    res.json(settings);
  } catch (err) {
    logger.error({ err }, "PUT /admin/referral/settings failed");
    res.status(500).json({ error: "Failed to save settings" });
  }
});

export default router;
