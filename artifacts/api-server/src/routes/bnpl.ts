import { recordListingCheckout } from "../lib/listingCheckoutOrder";
import { listingPaymentKey } from "../lib/listingPaymentKey";
import { legacyCheckoutGate, claimLegacy, finishLegacy } from "../lib/legacyCheckout";
import { contactOnlyError, hasContactOnlyListing } from "../lib/contactOnlyCheckout";
import { Router } from "express";
import { requireNewSalePayout, NEW_SALE_PAYOUT_ERROR } from "../lib/newSalePayoutPolicy";
import { db, usersTable, transactionsTable, listingsTable, promoWalletTable, walletTransactionsTable, notificationsTable } from "@workspace/db";
import { requireAuth, requireAdmin } from "../middlewares/auth";
import { getStripeClient } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import { eq, and, gte, count, avg, sql } from "drizzle-orm";
import { quoteForListing } from "../lib/commission";
import type { Request, Response } from "express";

import { resolveDominicanCheckout } from "../lib/dominicanFulfillment";
import { calculateDeliveryPrice } from "../lib/deliveryPricing";
import { convertToUsd, getAllRates } from "../lib/exchange-rate";

const FM_DELIVERY_COUNTRIES = new Set(["Haiti", "Dominican Republic"]);

const router = Router();

const BASE_URL = (() => {
  if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
  const domain = process.env.REPLIT_DOMAINS?.split(",")[0];
  return domain ? `https://${domain}` : "https://flexamarket.com";
})();

// ── BNPL Eligibility Scoring ───────────────────────────────────────────────────
async function computeEligibility(userId: number): Promise<{
  eligible: boolean;
  score: number;
  accountAgeDays: number;
  completedOrders: number;
  isPhoneVerified: boolean;
  avgRating: number;
  checks: { label: string; passed: boolean; weight: number }[];
}> {
  const [user] = await db.select({
    id: usersTable.id,
    createdAt: usersTable.createdAt,
    isPhoneVerified: usersTable.isPhoneVerified,
  }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);

  if (!user) return { eligible: false, score: 0, accountAgeDays: 0, completedOrders: 0, isPhoneVerified: false, avgRating: 0, checks: [] };

  const accountAgeDays = Math.floor((Date.now() - new Date(user.createdAt ?? 0).getTime()) / 86400000);

  // Count completed purchases as buyer
  const [orderRow] = await db.select({ cnt: count() }).from(transactionsTable)
    .where(and(eq(transactionsTable.userId, userId), eq(transactionsTable.orderStatus, "completed")));
  const completedOrders = Number(orderRow?.cnt ?? 0);

  // Average rating as a buyer/user (table may not exist yet)
  let avgRating = 0;
  try {
    const [ratingRow] = await db.execute(sql.raw(
      `SELECT AVG(rating) as avg_rating FROM ratings WHERE rated_user_id = ${userId}`
    )) as any;
    avgRating = parseFloat(ratingRow?.avg_rating ?? "0") || 0;
  } catch {
    avgRating = 0;
  }

  const checks = [
    { label: "Kont aktif 90+ jou", passed: accountAgeDays >= 90, weight: 30 },
    { label: "Telefòn verifye", passed: !!user.isPhoneVerified, weight: 25 },
    { label: "3+ kòmand konplete", passed: completedOrders >= 3, weight: 25 },
    { label: "Nòt mwayen 3.5+", passed: avgRating >= 3.5 || avgRating === 0, weight: 20 },
  ];

  const score = checks.reduce((s, c) => s + (c.passed ? c.weight : 0), 0);
  const eligible = score >= 75;

  return { eligible, score, accountAgeDays, completedOrders, isPhoneVerified: !!user.isPhoneVerified, avgRating, checks };
}

// ── GET /api/bnpl/settings — public settings ─────────────────────────────────
router.get("/bnpl/settings", async (_req: Request, res: Response): Promise<void> => {
  const fallback = { klarnaEnabled: true, affirmEnabled: true, afterpayEnabled: true, minAmountUsd: 50, maxAmountUsd: 2000, platformFeePct: 3.5 };
  try {
    const result = await db.execute(sql.raw(`SELECT * FROM bnpl_settings WHERE id = 1 LIMIT 1`));
    const row = result.rows[0] as Record<string, unknown> | undefined;

    if (!row) { res.json(fallback); return; }

    res.json({
      klarnaEnabled: row.klarna_enabled,
      affirmEnabled: row.affirm_enabled,
      afterpayEnabled: row.afterpay_enabled,
      minAmountUsd: Number(row.min_amount_usd),
      maxAmountUsd: Number(row.max_amount_usd),
      platformFeePct: Number(row.platform_fee_pct),
    });
  } catch (err: any) {
    logger.warn({ err }, "bnpl settings fetch failed");
    res.json(fallback);
  }
});

// ── GET /api/bnpl/eligibility — check user eligibility ───────────────────────
router.get("/bnpl/eligibility", requireAuth, async (req: any, res: Response): Promise<void> => {
  try {
    const result = await computeEligibility(req.userId!);
    res.json(result);
  } catch (err: any) {
    req.log.error({ err }, "bnpl eligibility check failed");
    res.status(500).json({ error: "Server error" });
  }
});

// ── POST /api/bnpl/checkout — create Stripe session with BNPL methods ─────────
router.post("/bnpl/checkout", requireAuth, legacyCheckoutGate, async (req: any, res: Response): Promise<void> => {
  try {
    const { listingId, shippingName, shippingEmail, shippingPhone, shippingStreet, shippingCity, shippingRegion, shippingZip, shippingCountry, deliveryFeeUsd, deliveryMethod, deliveryPickupCity, bnplMethod } = req.body;

    if (!listingId) { res.status(400).json({ error: "listingId requi" }); return; }

    // Verify eligibility
    const eligibility = await computeEligibility(req.userId!);
    if (!eligibility.eligible) {
      res.status(403).json({ error: "Ou pa kalifye pou BNPL. Bezwen 90 jou, telefòn verifye, ak 3 kòmand konplete.", eligibility });
      return;
    }

    const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, Number(listingId)));
    if (!listing) { res.status(404).json({ error: "Lis pa jwenn" }); return; }
    if (await hasContactOnlyListing([listing])) {
      res.status(409).json(contactOnlyError);
      return;
    }
    if (listing.status !== "available") { res.status(400).json({ error: "Lis pa disponib" }); return; }
    if (listing.sellerId === req.userId) { res.status(400).json({ error: "Ou pa ka achte pwòp bagay ou" }); return; }

    let requiresStripePayout: boolean;
    try {
      requiresStripePayout = await requireNewSalePayout(listing, true);
    } catch {
      res.status(409).json({ code: "STRIPE_SETUP_REQUIRED", error: NEW_SALE_PAYOUT_ERROR });
      return;
    }

    let safeDeliveryFee = 0;
    let safeDeliveryMethod = typeof deliveryMethod === "string" ? deliveryMethod : null;
    const safePickupCity = typeof deliveryPickupCity === "string" && deliveryPickupCity.trim()
      ? deliveryPickupCity.trim()
      : (listing.city || listing.location || null);
    try {
      if (safeDeliveryMethod === "motorcycle" || safeDeliveryMethod === "car") {
        const marketplaceCountry = listing.country ?? "";
        if (FM_DELIVERY_COUNTRIES.has(marketplaceCountry)) {
          const exchangeRates = await getAllRates();
          const listingPriceUsd = convertToUsd(
            listing.price,
            listing.currency ?? "USD",
            exchangeRates.htg.displayRate,
            exchangeRates.dop.rate,
          );
          const pickupCity = safePickupCity || marketplaceCountry;
          const destCity = typeof shippingCity === "string" && shippingCity.trim()
            ? shippingCity.trim()
            : pickupCity;
          const priced = calculateDeliveryPrice(
            pickupCity,
            destCity,
            marketplaceCountry,
            safeDeliveryMethod,
            exchangeRates.htg.displayRate,
            undefined,
            false,
            listingPriceUsd,
          );
          safeDeliveryFee = priced.feeUsd;
        }
      } else if (safeDeliveryMethod === "pickup" || safeDeliveryMethod === "self") {
        safeDeliveryFee = 0;
      } else {
        const shipping = resolveDominicanCheckout(listing, safeDeliveryMethod);
        if (shipping) { safeDeliveryFee = shipping.fee; safeDeliveryMethod = shipping.method; }
      }
    } catch (error) {
      res.status(400).json({ error: (error as Error).message }); return;
    }
    if (!Number.isFinite(safeDeliveryFee) || safeDeliveryFee < 0) {
      res.status(400).json({ error: "Invalid delivery fee calculation" }); return;
    }

    const quote = await quoteForListing(listing, "stripe", safeDeliveryFee);
    const buyerTotalCents = Math.round(quote.buyerTotal * 100);

    const settings = (await db.execute(sql`SELECT * FROM bnpl_settings WHERE id=1`)).rows[0];
    const enabled = bnplMethod==="affirm"?settings?.affirm_enabled:bnplMethod==="klarna"?settings?.klarna_enabled:settings?.afterpay_enabled;
    if (!settings || enabled!==true || !(buyerTotalCents>=Number(settings.min_amount_usd)*100 && buyerTotalCents<=Number(settings.max_amount_usd)*100)) {
      res.status(409).json({code:"BNPL_UNAVAILABLE",error:"Payment plan unavailable for this total."});return;
    }
    // Do not let Stripe substitute a different, unreviewed payment rail or address.
    const stripe = await getStripeClient();
    const sessionParams: import("stripe").default.Checkout.SessionCreateParams = {
      payment_method_types: [bnplMethod],
      mode: "payment",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: buyerTotalCents,
          product_data: {
            name: listing.title,
            description: `Achte via Flexa BNPL${safeDeliveryFee > 0 ? ` + Livrezon $${safeDeliveryFee.toFixed(2)}` : ""}`,
          },
        },
      }],
      billing_address_collection: "required",
      customer_email: shippingEmail ?? undefined,
      success_url: `${BASE_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}&bnpl=1`,
      cancel_url: `${BASE_URL}/listings/${listing.id}`,
      metadata: {
        listingId: String(listing.id),
        buyerUserId: String(req.userId),
        sellerUserId: String(listing.sellerId),
        sellerCardPayoutMethod: requiresStripePayout ? "stripe" : "fm_wallet",
        commissionRate: String(quote.rate),
        buyerFeeRate: String(quote.buyerFeeRate),
        deliveryFeeUsd: String(safeDeliveryFee),
        deliveryMethod: safeDeliveryMethod ?? "",
        deliveryPickupCity: safePickupCity ?? "",
        deliveryDestCity: shippingCity ?? "",
        shippingName: shippingName ?? "",
        shippingPhone: shippingPhone ?? "",
        shippingEmail: shippingEmail ?? "",
        shippingStreet: shippingStreet ?? "",
        shippingCity: shippingCity ?? "",
        shippingRegion: shippingRegion ?? "",
        shippingZip: shippingZip ?? "",
        type: "bnpl",
        bnplMethod: bnplMethod ?? "any",
      },
    };
    const idempotencyKey = listingPaymentKey("checkout", req.userId, res.locals.legacy.attempt, sessionParams);
    if (!await claimLegacy(res, [{id: listing.id, seller: listing.sellerId, price: listing.price,
      fee: Math.round(safeDeliveryFee * 100), amount: buyerTotalCents}], idempotencyKey)) return;
    const session = await stripe.checkout.sessions.create(sessionParams, {idempotencyKey});
    const orderId = await recordListingCheckout(session.id, {
      userId: req.userId,
      listingId: listing.id,
      requiresStripePayout,
      sellerUserId: listing.sellerId,
      type: "purchase",
      amount: listing.price,
      currency: "USD",
      paymentMethod: `bnpl_${bnplMethod ?? "stripe"}`,
      paymentStatus: "pending",
      orderStatus: "pending",
      commissionRate: quote.rate,
      commissionAmount: quote.commissionAmount,
      sellerEarnings: quote.sellerEarnings,
      buyerFeeRate: quote.buyerFeeRate,
      buyerFeeAmount: quote.buyerFeeAmount,
      buyerTotal:quote.buyerTotal,
      deliveryFeeUsd:safeDeliveryFee,
      deliveryMethod:safeDeliveryMethod,
      shippingCountry:listing.country,
      stripeSessionId: session.id,
      // Must mirror stripeCheckoutSessionId so the shared Stripe completion
      // handler (handleCheckoutCompleted / /stripe/checkout/activate) can
      // locate this transaction by session_id on webhook or return.
      stripeCheckoutSessionId: session.id,
    } as any);

    await finishLegacy(res, listing.id, orderId);
    res.json({ sessionUrl: session.url, sessionId: session.id });
  } catch (err: any) {
    logger.error({ err }, "bnpl checkout failed");
    res.status(500).json({ error: "Could not start BNPL checkout. Please try again." });
  }
});

// ── PATCH /api/admin/bnpl/settings — admin update ─────────────────────────────
router.patch("/admin/bnpl/settings", requireAuth, requireAdmin, async (req: any, res: Response): Promise<void> => {
  try {
    const { klarnaEnabled, affirmEnabled, afterpayEnabled, minAmountUsd, maxAmountUsd, platformFeePct } = req.body ?? {};
    const safeMin = Number.isFinite(Number(minAmountUsd)) && Number(minAmountUsd) > 0 ? Number(minAmountUsd) : 50;
    const safeMax = Number.isFinite(Number(maxAmountUsd)) && Number(maxAmountUsd) >= safeMin ? Number(maxAmountUsd) : Math.max(2000, safeMin);
    const safeFee = Number.isFinite(Number(platformFeePct)) && Number(platformFeePct) >= 0 && Number(platformFeePct) <= 50 ? Number(platformFeePct) : 3.5;

    await db.execute(sql`
      INSERT INTO bnpl_settings (id, klarna_enabled, affirm_enabled, afterpay_enabled, min_amount_usd, max_amount_usd, platform_fee_pct, updated_at)
      VALUES (1, ${Boolean(klarnaEnabled)}, ${Boolean(affirmEnabled)}, ${Boolean(afterpayEnabled)}, ${safeMin}, ${safeMax}, ${safeFee}, NOW())
      ON CONFLICT (id) DO UPDATE SET
        klarna_enabled = EXCLUDED.klarna_enabled,
        affirm_enabled = EXCLUDED.affirm_enabled,
        afterpay_enabled = EXCLUDED.afterpay_enabled,
        min_amount_usd = EXCLUDED.min_amount_usd,
        max_amount_usd = EXCLUDED.max_amount_usd,
        platform_fee_pct = EXCLUDED.platform_fee_pct,
        updated_at = NOW()
    `);

    res.json({ success: true });
  } catch (err: any) {
    req.log.error({ err }, "admin bnpl settings update failed");
    res.status(500).json({ error: "Server error" });
  }
});

// ── GET /api/admin/bnpl/analytics — BNPL transaction overview ─────────────────
router.get("/admin/bnpl/analytics", requireAuth, requireAdmin, async (req: any, res: Response): Promise<void> => {
  try {
    const statsResult = await db.execute(sql.raw(`
      SELECT
        COUNT(*) FILTER (WHERE payment_method LIKE 'bnpl%') AS total_count,
        SUM(amount) FILTER (WHERE payment_method LIKE 'bnpl%' AND payment_status = 'paid') AS total_volume,
        COUNT(*) FILTER (WHERE payment_method LIKE 'bnpl%' AND payment_status = 'paid') AS paid_count,
        COUNT(*) FILTER (WHERE payment_method LIKE 'bnpl%' AND payment_status = 'pending') AS pending_count
      FROM transactions
    `));
    const statsRow = statsResult.rows[0] as Record<string, unknown> | undefined;

    const recentResult = await db.execute(sql.raw(`
      SELECT t.id, t.amount, t.payment_method, t.payment_status, t.order_status, t.created_at,
             u.name AS buyer_name, l.title AS listing_title
      FROM transactions t
      LEFT JOIN users u ON t.user_id = u.id
      LEFT JOIN listings l ON t.listing_id = l.id
      WHERE t.payment_method LIKE 'bnpl%'
      ORDER BY t.created_at DESC
      LIMIT 50
    `));

    res.json({ stats: statsRow ?? {}, transactions: recentResult.rows ?? [] });
  } catch (err: any) {
    req.log.error({ err }, "admin bnpl analytics failed");
    res.status(500).json({ error: "Server error" });
  }
});

export default router;
