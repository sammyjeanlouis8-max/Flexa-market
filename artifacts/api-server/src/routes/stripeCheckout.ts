import { orderAddressFields } from "../lib/pickupPrivacy";
import { purchaseShares } from "../lib/sellerTransferRecovery";
import { checkDelivery, handoffFields } from "../lib/handoffPolicy";
import { listingPaymentKey, resolveListingAttempt } from "../lib/listingPaymentKey";
import { contactOnlyError, hasContactOnlyListing } from "../lib/contactOnlyCheckout";
import {
  parseCheckoutQuantity,
  recordListingCheckout,
  settleListingCheckout,
  validateCheckoutQuantity,
} from "../lib/listingCheckoutOrder";
import {
  createMarketPaymentIntent,
  markMarketOrderPaidFromStripe,
  markMarketOrderPaymentFailed,
  recordListingPaymentIntent,
} from "../lib/marketStripe";
import { mapStripeCheckoutPaymentState } from "../lib/stripeCheckoutPaymentState";
import { calculateDeliveryPrice } from "../lib/deliveryPricing";
import { Router } from "express";
import { db, usersTable, transactionsTable, listingsTable, promoWalletTable, walletTransactionsTable, boostsTable, notificationsTable, sellerPayoutAccountsTable, offersTable } from "@workspace/db";
import { sendPushToUser } from "../lib/push";
import { sendExpoPushToUser, sendNewOrderAlertsForSeller } from "../lib/expo-push";
import { sendEmail } from "../lib/email";
import { orderPlacedBuyerEmail, orderSoldSellerEmail } from "../lib/emailTemplates";
import { syncWebPlan, handleSubscriptionCheckoutCompleted, handleSubscriptionInvoicePaid, handleSubscriptionDeleted, handleSubscriptionPaymentFailed, handleSubscriptionUpdated } from "./subscription";
import { eq, desc, sql, and, inArray } from "drizzle-orm";
import { payReferralBonusIfEligible, applyRechargeCredits, getRechargeFeeRate } from "./wallet";
import { quoteStripeMarketplacePurchase } from "../lib/commission";
import { requireAuth, optionalAuth, requireFinanceAdmin, requireSuperAdmin } from "../middlewares/auth";
import { getStripeClient, getStripePublishableKey, getStripeWebhookSecret } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import { createFraudAlert } from "../lib/fraudEngine";
import type { Request, Response } from "express";
import Stripe from "stripe";
import { deriveStripeConnectStatus } from "../lib/stripeConnectStatus";
import { getNextArtistPlanExpiry } from "../lib/artistPlan";
import { reconcileStripeRefund } from "./adminStripeTransactions";
import {
  shouldDeferSettlementMutation,
  upsertSettlementRecoveryReservationInTransaction,
} from "../lib/settlementRecovery";
import { convertToUsd, getAllRates } from "../lib/exchange-rate";
import { requireNewSalePayout, NEW_SALE_PAYOUT_ERROR } from "../lib/newSalePayoutPolicy";
import { getOrCreateStripeCustomer } from "../lib/stripeCustomer";
import {
  modernCheckoutSessionExtras,
  resolveWalletCapabilities,
} from "../lib/stripePaymentCapabilities";

import { resolveDominicanCheckout } from "../lib/dominicanFulfillment";

const FM_DELIVERY_COUNTRIES = new Set(["Haiti"]);

const router = Router();

function checkoutAttempt(supplied: unknown, buyerId: number, listingId: number) {
  return resolveListingAttempt(supplied, async () => {
    const [last] = await db.select({ id: transactionsTable.id }).from(transactionsTable)
      .where(and(
        eq(transactionsTable.userId, buyerId),
        eq(transactionsTable.listingId, listingId),
        eq(transactionsTable.type, "purchase"),
        eq(transactionsTable.paymentMethod, "stripe"),
        inArray(transactionsTable.paymentStatus, [
          "completed", "paid", "refunded", "disputed", "failed", "canceled", "expired", "amount_mismatch",
        ]),
      ))
      .orderBy(desc(transactionsTable.id)).limit(1);
    return last?.id;
  });
}

/**
 * GET /api/stripe/config
 * Publishable key + country-aware wallet capabilities (never returns secrets).
 */
router.get("/stripe/config", optionalAuth, async (req: any, res) => {
  try {
    const publishableKey = await getStripePublishableKey();
    const checkoutCountry = typeof req.query.country === "string" ? req.query.country : null;
    const accountCountry = req.user?.country ?? null;
    const capabilities = resolveWalletCapabilities({
      checkoutCountry,
      accountCountry,
    });
    res.json({
      publishableKey,
      capabilities,
    });
  } catch (err) {
    logger.error({ err }, "stripe/config error");
    res.status(503).json({ error: "Stripe is not configured" });
  }
});

/** Keep the displayed quote and both Stripe payment paths on the same price. */
async function checkoutUnitPrice(
  listing: typeof listingsTable.$inferSelect,
  buyerId: number,
  offerId: unknown,
) {
  if (offerId == null) return listing.price;
  if (typeof offerId !== "number" || !Number.isSafeInteger(offerId) || offerId <= 0) return null;
  const [offer] = await db.select().from(offersTable).where(and(
    eq(offersTable.id, offerId),
    eq(offersTable.listingId, listing.id),
    eq(offersTable.buyerId, buyerId),
    eq(offersTable.sellerId, listing.sellerId),
    eq(offersTable.status, "accepted"),
  ));
  return offer ? offer.counterAmount ?? offer.amount : null;
}

/**
 * POST /api/stripe/checkout/quote
 * Authoritative marketplace quote (no charge). Same pricing path as payment creation.
 */
router.post("/stripe/checkout/quote", requireAuth, async (req: any, res) => {
  try {
    const {
      listingId,
      deliveryMethod,
      shippingCity,
      shippingCountry,
      deliveryPickupCity,
    } = req.body ?? {};

    if (!listingId) return res.status(400).json({ error: "listingId is required" });

    const quantity = validateCheckoutQuantity(req.body?.quantity);
    if (quantity === null) {
      return res.status(400).json({ error: "INVALID_QUANTITY", code: "INVALID_QUANTITY" });
    }

    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, Number(listingId)));

    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (listing.moderationStatus && listing.moderationStatus!=="approved")return res.status(409).json({error:"Listing under review"});
    if (listing.status !== "available") return res.status(400).json({ error: "Listing is not available" });
    if (listing.sellerId === req.userId) return res.status(400).json({ error: "Cannot buy your own listing" });

    if (listing.stockQuantity === null || listing.stockQuantity === undefined) {
      if (quantity !== 1) {
        return res.status(400).json({ error: "SINGLE_QUANTITY_ONLY", code: "SINGLE_QUANTITY_ONLY" });
      }
    } else if (listing.stockQuantity <= 0) {
      return res.status(409).json({ error: "OUT_OF_STOCK", code: "OUT_OF_STOCK" });
    } else if (listing.stockQuantity < quantity) {
      return res.status(409).json({ error: "INSUFFICIENT_STOCK", code: "INSUFFICIENT_STOCK" });
    }

    const marketplaceCountry = listing.country;
    if (!marketplaceCountry) {
      return res.status(400).json({ error: "Listing country is required", code: "INVALID_COUNTRY" });
    }
    if (typeof shippingCountry === "string" && shippingCountry.trim() && shippingCountry.trim() !== marketplaceCountry) {
      return res.status(400).json({ error: "Shipping country must match listing country", code: "INVALID_COUNTRY" });
    }

    const listingCurrency = listing.currency ?? "USD";
    const exchangeRates = await getAllRates();
    const unitPrice = await checkoutUnitPrice(listing, req.userId, req.body?.offerId);
    if (unitPrice == null) {
      return res.status(400).json({ error: "Offer is invalid or no longer accepted", code: "INVALID_OFFER" });
    }
    const unitPriceUsd = convertToUsd(
      unitPrice,
      listingCurrency,
      exchangeRates.htg.displayRate,
      exchangeRates.dop.rate,
    );
    const listingPriceUsd = unitPriceUsd * quantity;

    let safeDeliveryFee = 0;
    let safeDeliveryMethod = typeof deliveryMethod === "string" ? deliveryMethod : null;
    if(safeDeliveryMethod==="auto"){
      safeDeliveryMethod=listing.deliveryMethod==="self_delivery"?"self_delivery":listing.country==="Haiti"?(listing.deliveryMethod==="car"?"car":"motorcycle"):listing.shippingCarriers?.[0]??"Other";
    }
    const safePickupCity = typeof deliveryPickupCity === "string" && deliveryPickupCity.trim()
      ? deliveryPickupCity.trim()
      : (listing.city || listing.location || null);

    try {
      const personalFee = checkDelivery(listing,safeDeliveryMethod,req.body.shippingCountry);
      if (personalFee !== null) { safeDeliveryFee=personalFee; }
      else if (safeDeliveryMethod === "motorcycle" || safeDeliveryMethod === "car") {
        if (FM_DELIVERY_COUNTRIES.has(marketplaceCountry)) {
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
      } else if (safeDeliveryMethod) {
        const shipping = resolveDominicanCheckout(listing, safeDeliveryMethod);
        if (shipping) {
          safeDeliveryFee = shipping.fee;
          safeDeliveryMethod = shipping.method;
        }
      } else {
        return res.status(400).json({ error: "deliveryMethod is required", code: "DELIVERY_REQUIRED" });
      }
    } catch (error) {
      return res.status(400).json({ error: (error as Error).message, code: "DELIVERY_QUOTE_FAILED" });
    }

    if (!Number.isFinite(safeDeliveryFee) || safeDeliveryFee < 0) {
      return res.status(400).json({ error: "INVALID_DELIVERY_QUOTE", code: "INVALID_DELIVERY_QUOTE" });
    }

    const quote = await quoteStripeMarketplacePurchase(
      { sellerId: listing.sellerId, price: listingPriceUsd },
      safeDeliveryFee,
    );

    return res.json({
      listingId: listing.id,
      quantity,
      offerId: req.body?.offerId ?? null,
      originalCurrency: listingCurrency,
      originalUnitPrice: unitPrice,
      originalSubtotal: unitPrice * quantity,
      paymentCurrency: "USD",
      convertedSubtotal: quote.totalAmount,
      deliveryFee: quote.deliveryFeeUsd,
      buyerFees: quote.buyerFeeAmount,
      discount: 0,
      total: quote.buyerTotal,
      deliveryMethod: safeDeliveryMethod,
      stockQuantity: listing.stockQuantity ?? null,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
  } catch (err) {
    logger.error({ err }, "stripe/checkout/quote error");
    return res.status(500).json({ error: "Could not build checkout quote" });
  }
});

/**
 * GET /api/stripe/payment-methods
 * List saved cards for the authenticated Stripe customer.
 */
router.get("/stripe/payment-methods", requireAuth, async (req: any, res) => {
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!user) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    if (!user.stripeCustomerId) {
      res.json({ paymentMethods: [] });
      return;
    }

    const stripe = await getStripeClient();
    const list = await stripe.paymentMethods.list({
      customer: user.stripeCustomerId,
      type: "card",
      limit: 20,
    });
    res.json({
      paymentMethods: list.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand ?? "card",
        last4: pm.card?.last4 ?? "····",
        expMonth: pm.card?.exp_month ?? null,
        expYear: pm.card?.exp_year ?? null,
        allowRedisplay: pm.allow_redisplay ?? null,
      })),
    });
    return;
  } catch (err) {
    logger.error({ err }, "stripe/payment-methods list error");
    res.status(500).json({ error: "Failed to load saved cards" });
  }
});

/**
 * DELETE /api/stripe/payment-methods/:id
 * Detach a saved PaymentMethod belonging to the authenticated customer.
 */
router.delete("/stripe/payment-methods/:id", requireAuth, async (req: any, res) => {
  try {
    const pmId = String(req.params.id || "");
    if (!pmId.startsWith("pm_")) {
      res.status(400).json({ error: "Invalid payment method" });
      return;
    }

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!user?.stripeCustomerId) {
      res.status(404).json({ error: "No saved cards" });
      return;
    }

    const stripe = await getStripeClient();
    const pm = await stripe.paymentMethods.retrieve(pmId);
    if (pm.customer !== user.stripeCustomerId) {
      res.status(403).json({ error: "Payment method does not belong to this account" });
      return;
    }
    await stripe.paymentMethods.detach(pmId);
    logger.info({ userId: req.userId, pmId }, "Detached Stripe payment method");
    res.json({ ok: true });
    return;
  } catch (err) {
    logger.error({ err }, "stripe/payment-methods delete error");
    res.status(500).json({ error: "Failed to remove card" });
  }
});

let artistPlanLedgerReady: Promise<void> | null = null;
async function ensureArtistPlanPaymentLedger(): Promise<void> {
  if (!artistPlanLedgerReady) {
    artistPlanLedgerReady = db.execute(sql`
      CREATE TABLE IF NOT EXISTS music_artist_plan_payments (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        provider TEXT NOT NULL,
        provider_payment_id TEXT NOT NULL,
        amount_usd NUMERIC(10,2) NOT NULL,
        paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (provider, provider_payment_id)
      )
    `).then(() => undefined).catch((err) => {
      artistPlanLedgerReady = null;
      throw err;
    });
  }
  await artistPlanLedgerReady;
}

const BASE_URL = (() => {
  if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
  const domain = process.env.REPLIT_DOMAINS?.split(",")[0];
  return domain ? `https://${domain}` : "https://flexamarket.com";
})();

const DEFAULT_COMMISSION = 0.07; // 7%

async function getPlatformCommission(): Promise<number> {
  try {
    const rows = await db.execute(
      sql`SELECT value FROM platform_settings WHERE key = 'stripe_commission_rate' LIMIT 1`
    );
    if (rows.rows[0]) {
      const v = parseFloat(String(rows.rows[0].value));
      if (!isNaN(v) && v >= 0 && v <= 1) return v;
    }
  } catch { /* fall through */ }
  return DEFAULT_COMMISSION;
}

/**
 * POST /api/stripe/checkout
 * Creates a Stripe Checkout Session for a listing purchase.
 * Automatically routes commission to platform and remainder to vendor.
 */
router.post("/stripe/checkout", requireAuth, async (req: any, res) => {
  try {
    const {
      listingId, shippingName, shippingPhone, shippingEmail, shippingStreet,
      shippingCity, shippingRegion, shippingZip, shippingCountry, deliveryMethod,
      deliveryPickupCity, uiMode, saveCard,
    } = req.body;

    const address = orderAddressFields({ deliveryMethod, shippingStreet, shippingRegion, shippingZip });
    if (!listingId) return res.status(400).json({ error: "listingId is required" });
    if (!String(shippingName ?? "").trim()
      || !String(shippingPhone ?? "").trim()
      || (deliveryMethod !== "pickup" && !String(shippingStreet ?? "").trim())
      || !String(shippingCity ?? "").trim()) {
      return res.status(400).json({ error: "Name, phone and city are required. Delivery also requires a street address." });
    }

    const quantity = validateCheckoutQuantity(req.body.quantity);
    if (quantity === null) {
      return res.status(400).json({ error: "INVALID_QUANTITY", code: "INVALID_QUANTITY" });
    }

    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, Number(listingId)));

    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (await hasContactOnlyListing([listing])) {
      res.status(409).json(contactOnlyError);
      return;
    }
    if (listing.status !== "available") return res.status(400).json({ error: "Listing is not available" });
    if ((listing as any).moderationStatus && (listing as any).moderationStatus !== "approved") {
      return res.status(409).json({ error: "Listing is not available for purchase", code: "LISTING_NOT_APPROVED" });
    }
    if (listing.sellerId === req.userId) return res.status(400).json({ error: "Cannot buy your own listing" });

    const marketplaceCountry = listing.country;
    if (!marketplaceCountry) {
      return res.status(400).json({ error: "Listing country is required", code: "INVALID_COUNTRY" });
    }
    if (typeof shippingCountry === "string" && shippingCountry.trim() && shippingCountry.trim() !== marketplaceCountry) {
      return res.status(400).json({ error: "Shipping country must match listing country", code: "INVALID_COUNTRY" });
    }

    if (listing.stockQuantity === null || listing.stockQuantity === undefined) {
      if (quantity !== 1) {
        return res.status(400).json({ error: "SINGLE_QUANTITY_ONLY", code: "SINGLE_QUANTITY_ONLY" });
      }
    } else if (listing.stockQuantity <= 0) {
      return res.status(409).json({ error: "OUT_OF_STOCK", code: "OUT_OF_STOCK" });
    } else if (listing.stockQuantity < quantity) {
      return res.status(409).json({ error: "INSUFFICIENT_STOCK", code: "INSUFFICIENT_STOCK" });
    }

    const [buyer] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!buyer) return res.status(401).json({ error: "Unauthorized" });

    const capabilities = resolveWalletCapabilities({
      checkoutCountry: marketplaceCountry,
      accountCountry: buyer.country,
    });
    if (!capabilities.card) {
      return res.status(400).json({
        error: capabilities.reason || "Card checkout is not available for this market",
        code: "PAYMENT_METHOD_UNAVAILABLE",
      });
    }

    // Offer price override — buyer may have negotiated a custom unit price.
    const unitPrice = await checkoutUnitPrice(listing, req.userId, req.body?.offerId);
    if (unitPrice == null) {
      return res.status(400).json({ error: "Offer is invalid or no longer accepted", code: "INVALID_OFFER" });
    }

    const listingCurrency = listing.currency ?? "USD";
    const exchangeRates = await getAllRates();
    const unitPriceUsd = convertToUsd(
      unitPrice,
      listingCurrency,
      exchangeRates.htg.displayRate,
      exchangeRates.dop.rate,
    );
    // Server prices only — never trust client totals.
    const listingPriceUsd = unitPriceUsd * quantity;
    const stripe = await getStripeClient();

    // Recalculate delivery fee server-side. Do not trust client deliveryFeeUsd to raise the fee.
    let safeDeliveryFee = 0;
    let safeDeliveryMethod = typeof deliveryMethod === "string" ? deliveryMethod : null;
    const safePickupCity = typeof deliveryPickupCity === "string" && deliveryPickupCity.trim()
      ? deliveryPickupCity.trim()
      : (listing.city || listing.location || null);
    try {
      const personalFee = checkDelivery(listing,safeDeliveryMethod,req.body.shippingCountry);
      if (personalFee !== null) { safeDeliveryFee=personalFee; }
      else if (safeDeliveryMethod === "motorcycle" || safeDeliveryMethod === "car") {
        if (FM_DELIVERY_COUNTRIES.has(marketplaceCountry)) {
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
        if (shipping) {
          safeDeliveryFee = shipping.fee;
          safeDeliveryMethod = shipping.method;
        }
      }
    } catch (error) {
      res.status(400).json({ error: (error as Error).message }); return;
    }

    // Commission + buyer fee breakdown (unified system — delivery fee added on top of product price)
    const quote = await quoteStripeMarketplacePurchase(
      { sellerId: listing.sellerId, price: listingPriceUsd },
      safeDeliveryFee,
    );

    // Buyer pays: listing price + 3% buyer service fee + delivery fee.
    // All amounts in USD (Stripe always charges in USD for this platform)
    const buyerTotalUsd = quote.buyerTotal;
    const productCents = Math.round(quote.totalAmount * 100);
    const buyerFeeCents = Math.round(quote.buyerFeeAmount * 100);
    const deliveryCents = Math.round(quote.deliveryFeeUsd * 100);
    const buyerTotalCents = productCents + buyerFeeCents + deliveryCents;
    const productTitle = quantity > 1 ? `${listing.title} (×${quantity})` : listing.title;
    const expected = req.body.expectedTotalCents;
    if (expected !== undefined && expected !== buyerTotalCents) {
      return res.status(409).json({
        code: "QUOTE_CHANGED", error: "Total changed. Review your cart before paying.",
      });
    }
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [{
      quantity: 1,
      price_data: {
        currency: "usd",
        unit_amount: productCents,
        product_data: {
          name: productTitle,
          description: listing.description?.slice(0, 180) || undefined,
          metadata: {
            listingId: String(listing.id),
            sellerId: String(listing.sellerId),
            quantity: String(quantity),
          },
        },
      },
    }];
    if (buyerFeeCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: buyerFeeCents,
          product_data: { name: "Frè sèvis Flexa (3%)" },
        },
      });
    }
    if (deliveryCents > 0) {
      lineItems.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: deliveryCents,
          product_data: { name: "Livrezon" },
        },
      });
    }

    let requiresStripePayout: boolean;
    try {
      requiresStripePayout = await requireNewSalePayout(listing);
    } catch {
      res.status(409).json({ code: "STRIPE_SETUP_REQUIRED", error: NEW_SALE_PAYOUT_ERROR });
      return;
    }
    const customerId = await getOrCreateStripeCustomer(stripe, {
      id: buyer.id,
      email: buyer.email,
      name: buyer.name,
      stripeCustomerId: buyer.stripeCustomerId,
    });

    const embedded = uiMode === "embedded";
    // Explicit consent only — Checkout shows a save-card checkbox; never force-save.
    const allowSaveCardPrompt = saveCard !== false && saveCard !== "false";
    const modern = modernCheckoutSessionExtras({
      customerId,
      allowSaveCard: allowSaveCardPrompt,
    });

    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      ...modern,
      mode: "payment",
      line_items: lineItems,
      metadata: {
        listingId: String(listing.id),
        buyerUserId: String(req.userId),
        sellerUserId: String(listing.sellerId),
        quantity: String(quantity),
        commissionRate: String(quote.rate),
        buyerFeeRate: String(quote.buyerFeeRate),
        deliveryFeeUsd: String(safeDeliveryFee),
        deliveryMethod: safeDeliveryMethod ?? "",
        deliveryPickupCity: safePickupCity ?? "",
        deliveryDestCity: shippingCity ?? "",
        shippingName: shippingName ?? "",
        shippingPhone: shippingPhone ?? "",
        shippingEmail: shippingEmail ?? "",
        shippingStreet: address.street ?? "",
        shippingCity: shippingCity ?? "",
        shippingRegion: address.region ?? "",
        shippingZip: address.zip ?? "",
        shippingCountry: marketplaceCountry,
      },
    };

    if (embedded) {
      sessionParams.ui_mode = "embedded" as Stripe.Checkout.SessionCreateParams["ui_mode"];
      sessionParams.return_url = `${BASE_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
    } else {
      sessionParams.success_url = `${BASE_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`;
      sessionParams.cancel_url = expected !== undefined
        ? `${BASE_URL}/cart?checkout=1&remaining=1`
        : `${BASE_URL}/listings/${listing.id}`;
    }

    const idempotencyKey = listingPaymentKey("checkout", req.userId,
      await checkoutAttempt(req.body.checkoutAttemptId, req.userId, listing.id), sessionParams);
    const session = await stripe.checkout.sessions.create(sessionParams, {
      idempotencyKey,
    });

    // Create a pending transaction record — amount = listing price × quantity (seller side)
    const orderId = await recordListingCheckout(session.id, {
      userId: req.userId,
      listingId: listing.id,
      requiresStripePayout,
      sellerUserId: listing.sellerId,
      type: "purchase",
      amount: listingPriceUsd,
      currency: "USD",
      paymentMethod: "stripe",
      paymentStatus: "pending",
      orderStatus: "pending",
      description: quantity > 1 ? `qty:${quantity}` : null,
      commissionRate: quote.rate,
      commissionAmount: quote.commissionAmount,
      sellerEarnings: quote.sellerEarnings,
      buyerFeeRate: quote.buyerFeeRate,
      buyerFeeAmount: quote.buyerFeeAmount,
      deliveryFeeUsd: safeDeliveryFee > 0 ? safeDeliveryFee : null,
      ...handoffFields(safeDeliveryMethod,req.body),
      deliveryMethod: safeDeliveryMethod,
      deliveryType: safeDeliveryMethod === "pickup" ? "pickup" : "delivery",
      deliveryPickupCity: safePickupCity,
      deliveryDestCity: shippingCity ?? null,
      buyerTotal: buyerTotalUsd,
      listingCurrency,
      listingPriceOriginal: listing.price,
      listingCountry: marketplaceCountry,
      shippingName: shippingName ?? null,
      shippingPhone: shippingPhone ?? null,
      shippingEmail: shippingEmail ?? null,
      shippingStreet: address.street,
      shippingCity: shippingCity ?? null,
      shippingRegion: address.region,
      shippingZip: address.zip,
      shippingCountry: marketplaceCountry,
    });

    const publishableKey = await getStripePublishableKey();
    if (embedded) {
      return res.json({
        sessionId: session.id,
        clientSecret: session.client_secret,
        publishableKey,
        uiMode: "embedded",
        capabilities,
      });
    }
    return res.json({
      url: session.url,
      sessionId: session.id,
      orderId,
      publishableKey,
      uiMode: "hosted",
      capabilities,
    });
  } catch (err) {
    logger.error({ err }, "stripe/checkout error");
    return res.status(500).json({ error: "Failed to create checkout session" });
  }
});

/**
 * POST /api/stripe/payment-intent
 * Creates a Stripe PaymentIntent (not Checkout Session) for a market listing
 * purchase — returns PI client_secret for native PaymentSheet.
 * flexaModule metadata is always "market".
 */
router.post("/stripe/payment-intent", requireAuth, async (req: any, res) => {
  try {
    const {
      listingId, shippingName, shippingPhone, shippingEmail, shippingStreet,
      shippingCity, shippingRegion, shippingZip, shippingCountry, deliveryMethod,
      deliveryPickupCity, saveCard,
    } = req.body;

    const address = orderAddressFields({ deliveryMethod, shippingStreet, shippingRegion, shippingZip });
    if (!listingId) return res.status(400).json({ error: "listingId is required" });
    if (!String(shippingName ?? "").trim()
      || !String(shippingPhone ?? "").trim()
      || (deliveryMethod !== "pickup" && !String(shippingStreet ?? "").trim())
      || !String(shippingCity ?? "").trim()) {
      return res.status(400).json({ error: "Name, phone and city are required. Delivery also requires a street address." });
    }

    const quantity = validateCheckoutQuantity(req.body.quantity);
    if (quantity === null) {
      return res.status(400).json({ error: "INVALID_QUANTITY", code: "INVALID_QUANTITY" });
    }

    const [listing] = await db
      .select()
      .from(listingsTable)
      .where(eq(listingsTable.id, Number(listingId)));

    if (!listing) return res.status(404).json({ error: "Listing not found" });
    if (await hasContactOnlyListing([listing])) {
      res.status(409).json(contactOnlyError);
      return;
    }
    if (listing.status !== "available") return res.status(400).json({ error: "Listing is not available" });
    if ((listing as any).moderationStatus && (listing as any).moderationStatus !== "approved") {
      return res.status(409).json({ error: "Listing is not available for purchase", code: "LISTING_NOT_APPROVED" });
    }
    if (listing.sellerId === req.userId) return res.status(400).json({ error: "Cannot buy your own listing" });

    const marketplaceCountry = listing.country;
    if (!marketplaceCountry) {
      return res.status(400).json({ error: "Listing country is required", code: "INVALID_COUNTRY" });
    }
    if (typeof shippingCountry === "string" && shippingCountry.trim() && shippingCountry.trim() !== marketplaceCountry) {
      return res.status(400).json({ error: "Shipping country must match listing country", code: "INVALID_COUNTRY" });
    }

    if (listing.stockQuantity === null || listing.stockQuantity === undefined) {
      if (quantity !== 1) {
        return res.status(400).json({ error: "SINGLE_QUANTITY_ONLY", code: "SINGLE_QUANTITY_ONLY" });
      }
    } else if (listing.stockQuantity <= 0) {
      return res.status(409).json({ error: "OUT_OF_STOCK", code: "OUT_OF_STOCK" });
    } else if (listing.stockQuantity < quantity) {
      return res.status(409).json({ error: "INSUFFICIENT_STOCK", code: "INSUFFICIENT_STOCK" });
    }

    const [buyer] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!buyer) return res.status(401).json({ error: "Unauthorized" });

    const capabilities = resolveWalletCapabilities({
      checkoutCountry: marketplaceCountry,
      accountCountry: buyer.country,
    });
    if (!capabilities.card) {
      return res.status(400).json({
        error: capabilities.reason || "Card checkout is not available for this market",
        code: "PAYMENT_METHOD_UNAVAILABLE",
      });
    }

    const unitPrice = await checkoutUnitPrice(listing, req.userId, req.body?.offerId);
    if (unitPrice == null) {
      return res.status(400).json({ error: "Offer is invalid or no longer accepted", code: "INVALID_OFFER" });
    }

    const listingCurrency = listing.currency ?? "USD";
    const exchangeRates = await getAllRates();
    const unitPriceUsd = convertToUsd(
      unitPrice,
      listingCurrency,
      exchangeRates.htg.displayRate,
      exchangeRates.dop.rate,
    );
    const listingPriceUsd = unitPriceUsd * quantity;
    const stripe = await getStripeClient();

    let safeDeliveryFee = 0;
    let safeDeliveryMethod = typeof deliveryMethod === "string" ? deliveryMethod : null;
    const safePickupCity = typeof deliveryPickupCity === "string" && deliveryPickupCity.trim()
      ? deliveryPickupCity.trim()
      : (listing.city || listing.location || null);
    try {
      const personalFee = checkDelivery(listing,safeDeliveryMethod,req.body.shippingCountry);
      if (personalFee !== null) { safeDeliveryFee=personalFee; }
      else if (safeDeliveryMethod === "motorcycle" || safeDeliveryMethod === "car") {
        if (FM_DELIVERY_COUNTRIES.has(marketplaceCountry)) {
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
        if (shipping) {
          safeDeliveryFee = shipping.fee;
          safeDeliveryMethod = shipping.method;
        }
      }
    } catch (error) {
      res.status(400).json({ error: (error as Error).message }); return;
    }

    const quote = await quoteStripeMarketplacePurchase(
      { sellerId: listing.sellerId, price: listingPriceUsd },
      safeDeliveryFee,
    );
    const buyerTotalUsd = quote.buyerTotal;
    const buyerTotalCents = Math.round(buyerTotalUsd * 100);

    let requiresStripePayout: boolean;
    try {
      requiresStripePayout = await requireNewSalePayout(listing);
    } catch {
      res.status(409).json({ code: "STRIPE_SETUP_REQUIRED", error: NEW_SALE_PAYOUT_ERROR });
      return;
    }

    const customerId = await getOrCreateStripeCustomer(stripe, {
      id: buyer.id,
      email: buyer.email,
      name: buyer.name,
      stripeCustomerId: buyer.stripeCustomerId,
    });

    const intentParams = {
      amountMinor: buyerTotalCents,
      currency: "usd",
      buyerId: req.userId,
      sellerId: listing.sellerId,
      listingId: listing.id,
      quantity,
      customerId,
      metadata: {
        commissionRate: String(quote.rate),
        buyerFeeRate: String(quote.buyerFeeRate),
        deliveryFeeUsd: String(safeDeliveryFee),
        deliveryMethod: safeDeliveryMethod ?? "",
        deliveryPickupCity: safePickupCity ?? "",
        deliveryDestCity: shippingCity ?? "",
        shippingName: shippingName ?? "",
        shippingPhone: shippingPhone ?? "",
        shippingEmail: shippingEmail ?? "",
        shippingStreet: address.street ?? "",
        shippingCity: shippingCity ?? "",
        shippingRegion: address.region ?? "",
        shippingZip: address.zip ?? "",
        shippingCountry: marketplaceCountry,
        saveCard: saveCard === false || saveCard === "false" ? "0" : "1",
      },
    };
    const payment = await createMarketPaymentIntent({
      ...intentParams,
      idempotencyKey: listingPaymentKey("intent", req.userId,
        await checkoutAttempt(req.body.checkoutAttemptId, req.userId, listing.id), intentParams),
    });

    if (!payment.clientSecret || !payment.paymentIntentId) {
      return res.status(503).json({ error: "PaymentIntent unavailable" });
    }

    const orderId = await recordListingPaymentIntent(payment.paymentIntentId, {
      userId: req.userId,
      listingId: listing.id,
      requiresStripePayout,
      sellerUserId: listing.sellerId,
      type: "purchase",
      amount: listingPriceUsd,
      currency: "USD",
      paymentMethod: "stripe",
      paymentStatus: "pending",
      orderStatus: "pending",
      description: quantity > 1 ? `qty:${quantity}` : null,
      commissionRate: quote.rate,
      commissionAmount: quote.commissionAmount,
      sellerEarnings: quote.sellerEarnings,
      buyerFeeRate: quote.buyerFeeRate,
      buyerFeeAmount: quote.buyerFeeAmount,
      deliveryFeeUsd: safeDeliveryFee > 0 ? safeDeliveryFee : null,
      ...handoffFields(safeDeliveryMethod,req.body),
      deliveryMethod: safeDeliveryMethod,
      deliveryType: safeDeliveryMethod === "pickup" ? "pickup" : "delivery",
      deliveryPickupCity: safePickupCity,
      deliveryDestCity: shippingCity ?? null,
      buyerTotal: buyerTotalUsd,
      listingCurrency,
      listingPriceOriginal: listing.price,
      listingCountry: marketplaceCountry,
      shippingName: shippingName ?? null,
      shippingPhone: shippingPhone ?? null,
      shippingEmail: shippingEmail ?? null,
      shippingStreet: address.street,
      shippingCity: shippingCity ?? null,
      shippingRegion: address.region,
      shippingZip: address.zip,
      shippingCountry: marketplaceCountry,
    });

    const publishableKey = await getStripePublishableKey();
    return res.json({
      clientSecret: payment.clientSecret,
      paymentIntentId: payment.paymentIntentId,
      orderId,
      publishableKey,
      uiMode: "payment_sheet",
      capabilities,
      flexaModule: "market",
    });
  } catch (err) {
    logger.error({ err }, "stripe/payment-intent error");
    return res.status(500).json({ error: "Failed to create payment intent" });
  }
});

// Order details may be unavailable before settlement. Expose just the
// authenticated buyer's own listing payment state, without shipping details.
router.get("/stripe/checkout/order-status/:id", requireAuth, async (req: any, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid order" });
  const [row] = await db.select({
    orderId: transactionsTable.id,
    listingId: transactionsTable.listingId,
    paymentStatus: transactionsTable.paymentStatus,
  }).from(transactionsTable).where(and(
    eq(transactionsTable.id, id),
    eq(transactionsTable.userId, req.userId),
    eq(transactionsTable.type, "purchase"),
    eq(transactionsTable.paymentMethod, "stripe"),
  )).limit(1);
  if (!row?.listingId) return res.status(404).json({ error: "Order not found" });
  return res.set("Cache-Control", "no-store").json(row);
});

/**
 * GET /api/stripe/checkout/session
 * Returns the status/details of a completed checkout session.
 */
router.get("/stripe/checkout/session", requireAuth, async (req: any, res) => {
  try {
    const { session_id } = req.query as Record<string, string>;
    if (!session_id) return res.status(400).json({ error: "session_id required" });

    const stripe = await getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(session_id, {
      expand: ["payment_intent"],
    });

    // Fallback activation: if payment is confirmed but not yet processed
    // (webhook may not have fired), trigger handleCheckoutCompleted now.
    // This covers wallet_recharge and standard purchases.
    // Boost has its own dedicated verify endpoint — skip it here.
    if (
      session.payment_status === "paid" &&
      session.metadata?.type !== "boost" &&
      session.metadata?.type !== "vendor_subscription"
    ) {
      try {
        await handleCheckoutCompleted(session);
      } catch (activationErr) {
        logger.warn({ activationErr, session_id }, "stripe/checkout/session fallback activation failed (non-fatal)");
      }
    }

    const buyerUserId = Number(session.metadata?.buyerUserId || session.client_reference_id || 0);
    const isOwner =
      (buyerUserId > 0 && buyerUserId === req.userId)
      || (session.metadata?.userId && Number(session.metadata.userId) === req.userId);
    if (!isOwner && !req.user?.isAdmin && !req.user?.isSuperAdmin) {
      // Avoid leaking whether the session exists to non-owners.
      return res.status(404).json({ error: "Session not found" });
    }

    const [tx] = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.stripeCheckoutSessionId, session_id));

    if (tx && tx.userId !== req.userId && !req.user?.isAdmin && !req.user?.isSuperAdmin) {
      return res.status(404).json({ error: "Session not found" });
    }

    const paymentIntent = session.payment_intent;
    const paymentIntentStatus =
      typeof paymentIntent === "object" && paymentIntent && "status" in paymentIntent
        ? paymentIntent.status
        : null;

    const paymentState = mapStripeCheckoutPaymentState({
      sessionStatus: session.status,
      paymentStatus: session.payment_status,
      paymentIntentStatus,
      transactionPaymentStatus: tx?.paymentStatus,
    });

    // Owner-scoped summary only — do not dump full shipping street/phone/email here.
    const safeTx = tx
      ? {
          id: tx.id,
          paymentStatus: tx.paymentStatus,
          orderStatus: tx.orderStatus,
          amount: tx.amount,
          currency: tx.currency,
          listingId: tx.listingId,
          buyerTotal: tx.buyerTotal,
          deliveryFeeUsd: tx.deliveryFeeUsd,
          shippingName: tx.shippingName,
          sellerUserId: tx.sellerUserId,
        }
      : null;

    const listingIdFromMeta = session.metadata?.listingId ? Number(session.metadata.listingId) : null;

    return res.json({
      status: session.payment_status,
      paymentState,
      sessionStatus: session.status,
      paymentIntentStatus,
      amount: (session.amount_total ?? 0) / 100,
      currency: session.currency,
      listingId: tx?.listingId ?? (Number.isFinite(listingIdFromMeta) ? listingIdFromMeta : null),
      quantity: parseCheckoutQuantity(session.metadata?.quantity),
      buyerUserId: buyerUserId > 0 ? buyerUserId : null,
      transaction: safeTx,
    });
  } catch (err) {
    logger.error({ err }, "stripe/checkout/session error");
    return res.status(500).json({ error: "Failed to retrieve session" });
  }
});


/**
 * GET /api/stripe/checkout/complete-redirect
 * Stripe success_url target. Browser lands here after payment.
 * Server immediately credits the wallet (idempotent), THEN redirects
 * the user to the wallet page — so they always see the updated balance.
 */
router.get("/stripe/checkout/complete-redirect", async (req, res) => {
  const { session_id } = req.query as Record<string, string>;

  const baseUrl = process.env.FRONTEND_URL
    || "https://flexamarket.com";

  if (!session_id || !/^cs_/.test(session_id)) {
    return res.redirect(`${baseUrl}/wallet?card_cancel=1&return_app=1`);
  }

  try {
    const stripe = await getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(session_id);

    if (session.payment_status === "paid") {
      // Credit wallet server-side before the browser lands on wallet page
      await handleCheckoutCompleted(session); // fully idempotent
      const grossUsd = session.amount_total ? session.amount_total / 100 : 0;
      const netUsd   = Math.round(grossUsd * 0.98 * 100) / 100; // 2% fee
      return res.redirect(
        `${baseUrl}/wallet?recharged=1&amount=${netUsd.toFixed(2)}&return_app=1`
      );
    }

    // Not paid yet — fall back to old card_success flow which will poll
    return res.redirect(
      `${baseUrl}/wallet?card_success=1&session_id=${encodeURIComponent(session_id)}&return_app=1`
    );
  } catch (err) {
    logger.error({ err, session_id }, "complete-redirect error");
    // Safe fallback: send user to wallet with session_id so client-side activate can run
    return res.redirect(
      `${baseUrl}/wallet?card_success=1&session_id=${encodeURIComponent(session_id)}&return_app=1`
    );
  }
});

/**
 * GET /api/stripe/checkout/activate
 * Public (no auth) fallback activation used by the mobile app after a Stripe
 * redirect. The session_id is unguessable and handleCheckoutCompleted is
 * idempotent, so this cannot double-credit or credit unpaid sessions —
 * everything is verified against Stripe's own session state.
 */
router.get("/stripe/checkout/activate", async (req, res) => {
  try {
    const { session_id } = req.query as Record<string, string>;
    if (!session_id || !/^cs_/.test(session_id)) {
      return res.status(400).json({ error: "session_id required" });
    }

    const stripe = await getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(session_id);

    if (
      session.payment_status === "paid" &&
      session.metadata?.type !== "boost" &&
      session.metadata?.type !== "vendor_subscription"
    ) {
      await handleCheckoutCompleted(session);
      return res.json({ status: "paid", activated: true });
    }

    return res.json({ status: session.payment_status, activated: false });
  } catch (err) {
    logger.error({ err }, "stripe/checkout/activate error");
    return res.status(500).json({ error: "Failed to activate session" });
  }
});

/**
 * GET /api/admin/stripe/transactions
 * Admin: All Stripe transactions with pagination.
 */
router.get("/admin/stripe/transactions", requireFinanceAdmin, async (req: any, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10));
    const limit = 20;
    const offset = (page - 1) * limit;

    const rows = await db
      .select({
        tx: transactionsTable,
        buyer: { id: usersTable.id, name: usersTable.name, email: usersTable.email },
      })
      .from(transactionsTable)
      .leftJoin(usersTable, eq(transactionsTable.userId, usersTable.id))
      .where(eq(transactionsTable.paymentMethod, "stripe"))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(limit)
      .offset(offset);

    return res.json({
      transactions: rows.map(r => ({ ...r.tx, buyer: r.buyer })),
      page,
      limit,
    });
  } catch (err) {
    logger.error({ err }, "admin/stripe/transactions error");
    return res.status(500).json({ error: "Failed to list transactions" });
  }
});

/**
 * GET /api/admin/stripe/commission
 * GET the platform Stripe commission rate.
 */
router.get("/admin/stripe/commission", requireSuperAdmin, async (req: any, res) => {
  try {
    const rate = await getPlatformCommission();
    return res.json({ commissionRate: rate, commissionPercent: rate * 100 });
  } catch (err) {
    return res.status(500).json({ error: "Failed to retrieve commission" });
  }
});

/**
 * POST /api/admin/stripe/commission
 * Set the platform Stripe commission rate (0–50%).
 */
router.post("/admin/stripe/commission", requireSuperAdmin, async (req: any, res) => {
  try {
    const { commissionPercent } = req.body;
    const pct = parseFloat(commissionPercent);
    if (isNaN(pct) || pct < 0 || pct > 50) {
      return res.status(400).json({ error: "commissionPercent must be 0–50" });
    }
    const rate = pct / 100;

    await db.execute(
      sql`INSERT INTO platform_settings (key, value, updated_at)
          VALUES ('stripe_commission_rate', ${String(rate)}, NOW())
          ON CONFLICT (key) DO UPDATE SET value = ${String(rate)}, updated_at = NOW()`
    );

    return res.json({ commissionRate: rate, commissionPercent: pct });
  } catch (err) {
    logger.error({ err }, "admin/stripe/commission error");
    return res.status(500).json({ error: "Failed to update commission" });
  }
});

/**
 * POST /api/stripe/webhook  (raw body — registered in app.ts BEFORE express.json())
 * Validates signature and processes Stripe events.
 */
export async function stripeWebhookHandler(req: Request, res: Response): Promise<void> {
  const sig = req.headers["stripe-signature"];

  if (!sig) {
    res.status(400).json({ error: "Missing stripe-signature header" });
    return;
  }

  let event: Stripe.Event;

  try {
    const stripe = await getStripeClient();
    const webhookSecret = await getStripeWebhookSecret();

    if (!webhookSecret) {
      logger.error("Stripe webhook secret is not configured — rejecting webhook");
      res.status(503).json({ error: "Stripe webhook is not configured" });
      return;
    }
    event = stripe.webhooks.constructEvent(
      req.body as Buffer,
      Array.isArray(sig) ? sig[0] : sig,
      webhookSecret
    );
  } catch (err: any) {
    logger.error({ err }, "Stripe webhook signature validation failed");
    res.status(400).json({ error: `Webhook error: ${err.message}` });
    return;
  }

  try {
    const object = event.data.object as Record<string, any>;
    const relatedReferences = Array.from(new Set([
      object?.id,
      typeof object?.payment_intent === "string" ? object.payment_intent : object?.payment_intent?.id,
      typeof object?.charge === "string" ? object.charge : object?.charge?.id,
      typeof object?.checkout_session === "string" ? object.checkout_session : object?.checkout_session?.id,
      typeof object?.subscription === "string" ? object.subscription : object?.subscription?.id,
      typeof object?.invoice === "string" ? object.invoice : object?.invoice?.id,
    ].filter((value): value is string => typeof value === "string" && value.length > 0)));
    const inserted = await db.execute(sql`
      INSERT INTO stripe_webhook_events (
        stripe_event_id, event_type, livemode, provider_created_at, object_reference,
        related_references, event_payload, lease_expires_at
      ) VALUES (
        ${event.id}, ${event.type}, ${event.livemode},
        TO_TIMESTAMP(${event.created}), ${object?.id ?? null},
        ${relatedReferences}, ${JSON.stringify(event)}::jsonb, NOW() + INTERVAL '5 minutes'
      )
      ON CONFLICT (stripe_event_id) DO NOTHING
      RETURNING id
    `);
    if (!inserted.rows.length) {
      const claimedRetry = await db.execute(sql`
        UPDATE stripe_webhook_events
        SET attempt_count = attempt_count + 1,
            processing_status = 'processing',
            last_error = NULL,
            lease_expires_at = NOW() + INTERVAL '5 minutes'
        WHERE stripe_event_id = ${event.id}
          AND (
            processing_status = 'failed'
            OR (processing_status = 'processing' AND lease_expires_at < NOW())
          )
        RETURNING id
      `);
      if (!claimedRetry.rows.length) {
        const state = await db.execute(sql`
          UPDATE stripe_webhook_events
          SET attempt_count = attempt_count + 1
          WHERE stripe_event_id = ${event.id}
          RETURNING processing_status
        `);
        const status = (state.rows[0] as any)?.processing_status;
        if (status === "processed") {
          res.json({ received: true, duplicate: true });
          return;
        }
        // Do not acknowledge an event that is merely in-flight. Stripe will
        // redeliver it and the expired lease can then be reclaimed safely.
        res.status(503).json({ error: "Webhook event is still processing; retry required" });
        return;
      }
    }

    try {
      await handleStripeEvent(event);
      await db.execute(sql`
        UPDATE stripe_webhook_events
        SET processing_status = 'processed', processed_at = NOW(), last_error = NULL,
            lease_expires_at = NULL
        WHERE stripe_event_id = ${event.id}
      `);
      res.json({ received: true });
    } catch (processingError) {
      await db.execute(sql`
        UPDATE stripe_webhook_events
        SET processing_status = 'failed',
            last_error = ${processingError instanceof Error ? processingError.message.slice(0, 1000) : "Unknown webhook processing error"},
            lease_expires_at = NULL
        WHERE stripe_event_id = ${event.id}
      `);
      throw processingError;
    }
  } catch (err) {
    logger.error({ err, eventType: event.type }, "Stripe webhook handler error");
    res.status(500).json({ error: "Webhook handler failed" });
  }
}

async function handleStripeEvent(event: Stripe.Event): Promise<void> {
  logger.info({ type: event.type }, "Processing Stripe event");

  const { handleDigitalChatStripeEvent } = await import("../lib/digitalChatPayment");
  if (await handleDigitalChatStripeEvent(event)) return;

  if (await syncWebPlan(event)) return;
  switch (event.type) {
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await handleCheckoutCompleted(session);
      break;
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;
      await handleCheckoutExpired(session);
      break;
    }
    case "payment_intent.succeeded": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentIntentSucceeded(pi);
      break;
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentIntentFailed(pi);
      break;
    }
    case "payment_intent.canceled": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentIntentCanceled(pi);
      break;
    }
    case "payment_intent.processing": {
      const pi = event.data.object as Stripe.PaymentIntent;
      await handlePaymentIntentProcessing(pi);
      break;
    }
    case "account.updated": {
      const account = event.data.object as Stripe.Account;
      await handleAccountUpdated(account);
      break;
    }
    case "payout.paid": {
      const payout = event.data.object as Stripe.Payout;
      logger.info({ payoutId: payout.id, amount: payout.amount }, "Payout paid");
      break;
    }
    case "payout.failed": {
      const payout = event.data.object as Stripe.Payout;
      logger.warn({ payoutId: payout.id, failureMessage: payout.failure_message }, "Payout failed");
      break;
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const refunds = charge.refunds?.data ?? [];
      for (const refund of refunds) {
        await reconcileStripeRefund(refund);
        await reconcileAutoPartsRefund(refund);
      }
      await reconcileRestaurantRefundFromCharge(charge);
      await reconcileBookingRefundFromCharge(charge);
      break;
    }
    case "refund.created":
    case "refund.updated":
    case "refund.failed": {
      const refund = event.data.object as Stripe.Refund;
      // Refund lifecycle reconciliation is intentionally limited to the local
      // refund ledger and aggregate payment status. It never changes wallets,
      // escrow, transfers, or seller balances.
      await reconcileStripeRefund(refund);
      if (event.type !== "refund.failed") {
        await reconcileRestaurantRefundFromRefund(refund);
        await reconcileAutoPartsRefund(refund);
      }
      break;
    }
    case "invoice.paid": {
      const invoice = event.data.object as Stripe.Invoice & { subscription?: string | null };
      if (invoice.subscription) await handleSubscriptionInvoicePaid(invoice as Stripe.Invoice);
      break;
    }
    case "invoice.payment_failed": {
      const invoice = event.data.object as Stripe.Invoice & { subscription?: string | null };
      if (invoice.subscription) await handleSubscriptionPaymentFailed(invoice as Stripe.Invoice);
      break;
    }
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      await handleSubscriptionUpdated(sub);
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await handleSubscriptionDeleted(sub);
      break;
    }
    case "charge.dispute.created": {
      const dispute = event.data.object as Stripe.Dispute;
      await handleDisputeCreated(dispute);
      break;
    }
    case "charge.dispute.closed": {
      const dispute = event.data.object as Stripe.Dispute;
      await handleDisputeClosed(dispute);
      break;
    }
    default:
      logger.info({ type: event.type }, "Unhandled Stripe event type");
  }
}

async function handleDisputeCreated(dispute: Stripe.Dispute): Promise<void> {
  const paymentIntentId = typeof dispute.payment_intent === "string"
    ? dispute.payment_intent : (dispute.payment_intent as any)?.id ?? null;
  const chargeId = typeof dispute.charge === "string"
    ? dispute.charge : (dispute.charge as any)?.id ?? null;
  const amountUsd = dispute.amount / 100;
  // Classify the charge under the same transaction lock used for settlement.
  // A purchase dispute is not a wallet recharge and must never debit the buyer.
  let userId: number | null = null;
  await db.transaction(async (tx) => {
    // Lock the transaction before inspecting settlementStatus or mutating
    // chargeback/recovery state. This removes the processing-state TOCTOU.
    const linkedTransactions = paymentIntentId
      ? await tx.select({
        id: transactionsTable.id,
        type: transactionsTable.type,
        userId: transactionsTable.userId,
        paymentStatus: transactionsTable.paymentStatus,
        currency: transactionsTable.currency,
        settlementStatus: transactionsTable.settlementStatus,
        escrowReleased: transactionsTable.escrowReleased,
      }).from(transactionsTable)
        .where(eq(transactionsTable.stripePaymentIntentId, paymentIntentId))
        .orderBy(transactionsTable.id).for("update")
      : [];
    const purchases = linkedTransactions.filter(row => row.type === "purchase");
    const linkedTransaction = linkedTransactions[0];
    const walletRecharge = linkedTransactions.length === 1 && linkedTransaction?.type === "wallet_recharge" &&
      linkedTransaction.paymentStatus === "completed" && linkedTransaction.currency.toUpperCase() === "USD";
    // Legacy wallet records may use the PaymentIntent as their recharge reference.
    const [legacyRecharge] = !linkedTransaction && paymentIntentId
      ? await tx.select({ userId: walletTransactionsTable.userId })
          .from(walletTransactionsTable).where(and(
            eq(walletTransactionsTable.paymentRef, paymentIntentId),
            eq(walletTransactionsTable.type, "recharge"),
            eq(walletTransactionsTable.status, "completed"),
          ))
      : [];
    userId = linkedTransaction?.userId ?? legacyRecharge?.userId ?? null;
    const shouldDebitWallet = dispute.currency.toUpperCase() === "USD" && purchases.length === 0 && (walletRecharge || !!legacyRecharge);
    // Do not reopen a terminal dispute when a delayed created event is retried.
    const prior = await tx.execute(sql`SELECT status FROM chargebacks WHERE stripe_dispute_id = ${dispute.id} FOR UPDATE`);
    if (["won", "lost"].includes(String((prior.rows[0] as any)?.status ?? ""))) return;
    for (const purchase of purchases) {
      if (!shouldDeferSettlementMutation(purchase.settlementStatus)) continue;
      await upsertSettlementRecoveryReservationInTransaction(tx, {
        transactionId: purchase.id,
        kind: "dispute",
        referenceId: dispute.id,
        reason: "Stripe dispute webhook arrived while escrow settlement was processing",
        payload: { amountUsd, disputeStatus: dispute.status ?? "open" },
      });
    }
    await tx.execute(sql`
      INSERT INTO chargebacks (user_id, stripe_dispute_id, stripe_charge_id, stripe_payment_intent_id, amount_usd, status, wallet_deducted, user_restricted)
      VALUES (${userId}, ${dispute.id}, ${chargeId}, ${paymentIntentId}, ${amountUsd}, 'open', false, false)
      ON CONFLICT (stripe_dispute_id) DO NOTHING
    `);
    const claimed = userId && shouldDebitWallet ? await tx.execute(sql`
      UPDATE chargebacks
      SET wallet_deducted = true, user_id = COALESCE(user_id, ${userId})
      WHERE stripe_dispute_id = ${dispute.id}
        AND wallet_deducted = false AND status = 'open'
      RETURNING id
    `) : { rows: [] };
    for (const purchase of purchases) {
      if (shouldDeferSettlementMutation(purchase.settlementStatus)) continue;
      await tx.update(transactionsTable).set({
        paymentStatus: "disputed",
        settlementError: sql`COALESCE(settlement_error, ${purchase.settlementStatus === "paid" || purchase.escrowReleased
          ? "Post-payout dispute recorded; seller recovery/debt workflow required"
          : "Stripe dispute opened; payout blocked"})`,
      }).where(and(eq(transactionsTable.id, purchase.id), inArray(transactionsTable.paymentStatus, ["completed", "disputed"])));
    }
    if (userId && claimed.rows.length) {
      const walletResult = await tx.execute(sql`
        SELECT balance_usd FROM promo_wallets WHERE user_id = ${userId} FOR UPDATE
      `);
      const availableBalance = Math.max(0, Number((walletResult.rows[0] as any)?.balance_usd ?? 0));
      const walletDebitUsd = Math.min(availableBalance, amountUsd);
      const outstandingDebtUsd = Math.max(0, amountUsd - walletDebitUsd);
      await tx.execute(sql`
        UPDATE promo_wallets SET balance_usd = balance_usd - ${walletDebitUsd}, updated_at = NOW()
        WHERE user_id = ${userId}
      `);
      if (walletDebitUsd > 0) {
        await tx.insert(walletTransactionsTable).values({
          userId,
          type: "chargeback_debit",
          amountUsd: -walletDebitUsd,
          paymentRef: dispute.id,
          status: "completed",
          note: `Chargeback dispute ${dispute.id} — $${walletDebitUsd.toFixed(2)} dedwi; $${outstandingDebtUsd.toFixed(2)} rete kòm dèt`,
        });
      }
      await tx.execute(sql`
        UPDATE chargebacks
        SET wallet_debited_usd = ${walletDebitUsd},
            outstanding_debt_usd = ${outstandingDebtUsd}
        WHERE stripe_dispute_id = ${dispute.id}
      `);
      // A dispute is not a proven violation. Keep the financial hold/recovery
      // above, but only flag the account for human review. Preserve any manual block.
      await tx.execute(sql`
        UPDATE users SET is_flagged = true,
          flag_reason = COALESCE(NULLIF(flag_reason, ''), ${"Open Stripe payment dispute " + dispute.id + " — admin review required"})
        WHERE id = ${userId} AND is_banned = false AND is_restricted = false
      `);
      await tx.insert(notificationsTable).values({
        userId, actorId: userId, type: "system_alert",
        message: `⚠️ Yon dispute chajbak ouvè sou kont ou pou $${amountUsd.toFixed(2)}. Ekip sipò a ap revize dosye a. Kontakte sipò si ou bezwen asistans.`,
      });
    }
  });

  if (userId != null) {
    await createFraudAlert(userId, "chargeback_review", "high",
      "Payment dispute — admin review required",
      "A Stripe payment dispute opened. Financial recovery protections remain active; no automatic account restriction was applied.",
      { disputeId: dispute.id, amountUsd });
  }
  logger.warn({ disputeId: dispute.id, userId, amountUsd, chargeId }, "Stripe chargeback dispute created — financial recovery recorded, account review requested");
}

export async function handleDisputeClosed(dispute: Stripe.Dispute): Promise<void> {
  const amountUsd = dispute.amount / 100;
  if (dispute.status !== "won" && dispute.status !== "lost") return;
  const won = dispute.status === "won";
  const handled = await db.transaction(async (tx) => {
    const paymentIntentId = typeof dispute.payment_intent === "string"
      ? dispute.payment_intent : dispute.payment_intent?.id ?? null;
    const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge?.id ?? null;
    const purchases = paymentIntentId
      ? await tx.select().from(transactionsTable).where(and(
          eq(transactionsTable.stripePaymentIntentId, paymentIntentId),
          eq(transactionsTable.type, "purchase"),
        )).orderBy(transactionsTable.id).for("update")
      : [];
    // A close event can arrive before create. For purchases, persist the
    // terminal state under the purchase lock instead of opening a new debit.
    if (purchases.length) {
      await tx.execute(sql`
        INSERT INTO chargebacks (user_id, stripe_dispute_id, stripe_charge_id, stripe_payment_intent_id, amount_usd, status, wallet_deducted, user_restricted)
        VALUES (${purchases[0]!.userId}, ${dispute.id}, ${chargeId}, ${paymentIntentId}, ${amountUsd}, 'open', false, false)
        ON CONFLICT (stripe_dispute_id) DO NOTHING
      `);
    }
    const rows = await tx.execute(sql`
      SELECT * FROM chargebacks WHERE stripe_dispute_id = ${dispute.id} FOR UPDATE
    `);
    const cb = (rows.rows as any[])[0];
    if (!cb) return false;
    if (["won", "lost"].includes(cb.status)) return true;
    if (won && cb.user_id && cb.wallet_deducted) {
      const walletDebitedUsd = Math.max(0, Number(cb.wallet_debited_usd ?? 0));
      await tx.execute(sql`
        UPDATE promo_wallets SET balance_usd = balance_usd + ${walletDebitedUsd}, updated_at = NOW()
        WHERE user_id = ${cb.user_id}
      `);
      if (walletDebitedUsd > 0) {
        await tx.insert(walletTransactionsTable).values({
          userId: cb.user_id,
          type: "chargeback_reversal",
          amountUsd: walletDebitedUsd,
          paymentRef: `${dispute.id}:reversal`,
          status: "completed",
          note: `Dispute ${dispute.id} genyen — $${walletDebitedUsd.toFixed(2)} retounen`,
        });
      }
      await tx.insert(notificationsTable).values({
        userId: cb.user_id, actorId: cb.user_id, type: "system_alert",
        message: `✅ Dispute chajbak ${dispute.id} rezoud nan favè ou. $${walletDebitedUsd.toFixed(2)} retounen sou wallet ou.`,
      });
    }
    await tx.execute(sql`
      UPDATE chargebacks
      SET status = ${won ? "won" : "lost"},
          resolved_at = NOW(),
          outstanding_debt_usd = ${won ? 0 : Number(cb.outstanding_debt_usd ?? 0)}
      WHERE stripe_dispute_id = ${dispute.id}
    `);
    const losses = purchaseShares(purchases, dispute.amount);
    for (const purchase of purchases) {
      if (!won) {
        if (purchase.escrowReleased || purchase.settlementStatus === "paid" ||
            shouldDeferSettlementMutation(purchase.settlementStatus)) {
          await upsertSettlementRecoveryReservationInTransaction(tx, {
            transactionId: purchase.id,
            kind: "dispute",
            referenceId: dispute.id,
            reason: "Lost Stripe dispute requires verified seller recovery",
            payload: { amountCents: losses.get(purchase.id), currency: dispute.currency, disputeStatus: "lost" },
          });
        }
        await tx.update(transactionsTable).set({
          paymentStatus: "disputed",
          settlementError: sql`CASE WHEN settlement_error IS NULL OR settlement_error = 'Stripe dispute opened; payout blocked' THEN 'Stripe dispute lost; seller recovery required' ELSE settlement_error END`,
        }).where(and(eq(transactionsTable.id, purchase.id), inArray(transactionsTable.paymentStatus, ["completed", "disputed"])));
        continue;
      }
      // A won dispute has no seller recovery obligation. Clear only this
      // dispute reservation, under the same purchase lock as the terminal event.
      await tx.execute(sql`
        UPDATE settlement_recovery_reservations
        SET status = 'resolved', resolved_at = NOW(),
            payload = COALESCE(payload, '{}'::jsonb) || jsonb_build_object('disputeStatus', 'won')
        WHERE transaction_id = ${purchase.id} AND kind = 'dispute'
          AND reference_id = ${dispute.id} AND status = 'pending'
      `);
      // Never erase a refund, another dispute, an active claim, or a recovery
      // reservation. A payment being restored does not bypass delivery timing.
      if (purchase.escrowReleased || purchase.stripeTransferId ||
          !["pending", "failed", "legacy_review"].includes(purchase.settlementStatus) ||
          purchase.paymentStatus !== "disputed" ||
          (purchase.settlementError && purchase.settlementError !== "Stripe dispute opened; payout blocked") ||
          !["ready_to_ship", "shipped", "delivered"].includes(purchase.orderStatus) ||
          !["succeeded", "paid"].includes(purchase.stripeVerifiedStatus ?? "") ||
          purchase.stripeVerifiedAmountCents !== Math.round((purchase.buyerTotal ?? purchase.amount) * 100) ||
          purchase.stripeVerifiedCurrency?.toUpperCase() !== purchase.currency.toUpperCase()) continue;
      const holds = await tx.execute(sql`
        SELECT 1 WHERE EXISTS (SELECT 1 FROM chargebacks
          WHERE stripe_payment_intent_id = ${paymentIntentId} AND status IN ('open','lost'))
        OR EXISTS (SELECT 1 FROM stripe_refund_ledger WHERE transaction_id = ${purchase.id}
          AND provider_status IN ('succeeded','pending','processing','approval_required','reconciliation_required'))
        OR EXISTS (SELECT 1 FROM settlement_recovery_reservations
          WHERE transaction_id = ${purchase.id} AND status = 'pending')
        OR EXISTS (SELECT 1 FROM order_returns WHERE order_id = ${purchase.id}
          AND status IN ('requested','seller_accepted','seller_rejected','buyer_shipped','processing'))
        OR EXISTS (SELECT 1 FROM market_handoffs WHERE order_id = ${purchase.id}
          AND claim IS NOT NULL AND claim <> 'dismissed')
      `);
      if (holds.rows.length === 0) {
        await tx.update(transactionsTable).set({ paymentStatus: "completed", settlementError: null })
          .where(and(eq(transactionsTable.id, purchase.id), eq(transactionsTable.paymentStatus, "disputed")));
      }
    }
    if (cb.user_id) {
      const restrictionRelevantDisputes = await tx.execute(sql`
        SELECT 1 FROM chargebacks
        WHERE user_id = ${cb.user_id}
          AND (
            status = 'open'
            OR (status = 'lost' AND outstanding_debt_usd > 0)
          )
        LIMIT 1
      `);
      if (!restrictionRelevantDisputes.rows.length) {
        const appliedRestriction = await tx.execute(sql`
          SELECT stripe_dispute_id
          FROM chargebacks
          WHERE user_id = ${cb.user_id}
            AND restriction_applied = true
            AND status = 'won'
          ORDER BY created_at ASC
          LIMIT 1
        `);
        const ownerDisputeId = (appliedRestriction.rows[0] as any)?.stripe_dispute_id;
        if (ownerDisputeId) {
          await tx.execute(sql`
            UPDATE users
            SET is_restricted = false, restriction_reason = NULL
            WHERE id = ${cb.user_id}
              AND restriction_reason = ${"Chargeback dispute ouvè: " + ownerDisputeId}
          `);
        }
      }
    }
    return true;
  });
  if (!handled) {
    logger.warn({ disputeId: dispute.id }, "Dispute closed but no chargeback record found");
    throw new Error(`Chargeback record missing for closed dispute ${dispute.id}`);
  }

  logger.info({ disputeId: dispute.id, status: won ? "won" : "lost", amountUsd }, "Stripe dispute closed");
}

export async function handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  // Vendor subscription flow
  if (session.mode === "subscription" || session.metadata?.type === "vendor_subscription") {
    await handleSubscriptionCheckoutCompleted(session);
    return;
  }

  if (session.payment_status !== "paid") return;

  const sessionId = session.id;
  const paymentIntentId = typeof session.payment_intent === "string"
    ? session.payment_intent
    : session.payment_intent?.id ?? null;

  const meta = session.metadata ?? {};

  // ── Music track purchase ──────────────────────────────────────────────────
  if (meta.type === "music_purchase") {
    const trackId  = Number(meta.trackId);
    const buyerId  = Number(meta.buyerId);
    const artistId = meta.artistId ? Number(meta.artistId) : null;
    const priceUsd = Number(meta.priceUsd ?? 0);
    if (!trackId || !buyerId || priceUsd <= 0) {
      logger.warn({ meta, sessionId }, "music_purchase checkout missing required metadata");
      return;
    }

    const platformFee  = parseFloat((priceUsd * 0.20).toFixed(2));
    const artistAmount = parseFloat((priceUsd - platformFee).toFixed(2));

    try {
      // Idempotent: INSERT … ON CONFLICT DO NOTHING
      await db.execute(sql`
        INSERT INTO music_purchases (user_id, track_id, amount_usd, artist_amount_usd, platform_fee_usd, stripe_session_id)
        VALUES (${buyerId}, ${trackId}, ${priceUsd}, ${artistAmount}, ${platformFee}, ${sessionId})
        ON CONFLICT (user_id, track_id) DO NOTHING
      `);

      // Credit 80% to artist's music_earnings
      if (artistId) {
        await db.execute(sql`
          INSERT INTO music_earnings (artist_id, track_id, amount_usd, impressions_credited, milestone, description)
          VALUES (${artistId}, ${trackId}, ${artistAmount}, 0, 'purchase', 'Vann chante — 80% komisyon')
        `);
        // Notify artist
        await db.insert(notificationsTable).values({
          userId: artistId, actorId: buyerId, type: "system_alert",
          message: `🎵 Yon moun achte chante ou! Ou touche $${artistAmount.toFixed(2)} (80%).`,
        }).catch(() => {});
      }

      logger.info({ trackId, buyerId, artistId, priceUsd, artistAmount, platformFee }, "[music] track purchased via Stripe");
    } catch (purchaseErr: any) {
      logger.error({ err: purchaseErr?.message, trackId, buyerId }, "[music] purchase insert failed");
    }
    return;
  }

  // ── Artist Plan activation ────────────────────────────────────────────────
  if (meta.type === "artist_plan") {
    const userId = Number(meta.userId);
    if (!userId) { logger.warn({ meta, sessionId }, "artist_plan checkout missing userId"); return; }
    if (session.amount_total !== 5000 || session.currency?.toLowerCase() !== "usd") {
      logger.error({ userId, sessionId, amountTotal: session.amount_total, currency: session.currency }, "artist_plan checkout amount mismatch");
      return;
    }

    await ensureArtistPlanPaymentLedger();
    const outcome = await db.transaction(async (tx) => {
      const lockedUser = await tx.execute(sql`
        SELECT subscription_plan, subscription_expires_at
        FROM users
        WHERE id = ${userId}
        FOR UPDATE
      `);
      const user = lockedUser.rows[0] as {
        subscription_plan?: string;
        subscription_expires_at?: Date | string | null;
      } | undefined;
      if (!user) return { code: "missing_user" as const };

      const recorded = await tx.execute(sql`
        INSERT INTO music_artist_plan_payments
          (user_id, provider, provider_payment_id, amount_usd)
        VALUES
          (${userId}, 'stripe', ${sessionId}, 50.00)
        ON CONFLICT (provider, provider_payment_id) DO NOTHING
        RETURNING id
      `);
      if (!recorded.rows.length) return { code: "duplicate" as const };

      const expiresAt = getNextArtistPlanExpiry({
        subscriptionPlan: user.subscription_plan,
        subscriptionExpiresAt: user.subscription_expires_at,
      });
      await tx.update(usersTable)
        .set({
          subscriptionPlan: "artist",
          subscriptionExpiresAt: expiresAt,
          updatedAt: new Date(),
        })
        .where(eq(usersTable.id, userId));
      await tx.insert(notificationsTable).values({
        userId,
        actorId: userId,
        type: "system_alert",
        message: "🎵 Plan Artis ou aktive! Ou ka telechaje chante san limit pou 1 an. Kolekte 500 abone pou kòmanse touche revni chak mwa.",
      });
      return { code: "activated" as const, expiresAt };
    });

    if (outcome.code === "missing_user") {
      logger.error({ userId, sessionId }, "[music] Artist Plan payment references a missing user");
      return;
    }
    if (outcome.code === "duplicate") {
      logger.info({ userId, sessionId }, "[music] Duplicate Artist Plan Stripe completion ignored");
      return;
    }
    logger.info({ userId, sessionId, expiresAt: outcome.expiresAt }, "[music] Artist Plan activated or renewed via Stripe");
    return;
  }

  // ── Boost card payment ────────────────────────────────────────────────────
  if (meta.type === "boost") {
    const boostId   = meta.boostId   ? Number(meta.boostId)   : null;
    const listingId = meta.listingId ? Number(meta.listingId) : null;
    if (!boostId || !listingId) {
      logger.warn({ meta, sessionId }, "Boost checkout session missing metadata");
      return;
    }

    const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
    if (!boost) { logger.warn({ boostId }, "Boost not found for Stripe checkout"); return; }
    if (boost.paymentStatus === "paid") { logger.info({ boostId }, "Boost already paid (idempotent webhook)"); return; }

    const paymentRef = paymentIntentId ?? sessionId;
    const boostExpectedCents = Math.round(boost.price * 100);
    const boostProviderCents = session.amount_total ?? 0;
    const boostProviderCurrency = (session.currency ?? "").toUpperCase();
    if (boostProviderCents !== boostExpectedCents || boostProviderCurrency !== "USD") {
      await db.insert(transactionsTable).values({
        userId: boost.userId ?? 0,
        listingId,
        type: "boost",
        amount: boost.price,
        currency: "USD",
        paymentMethod: "stripe",
        paymentStatus: "amount_mismatch",
        paymentRef,
        stripeCheckoutSessionId: sessionId,
        stripePaymentIntentId: paymentIntentId,
        stripeVerifiedAmountCents: boostProviderCents,
        stripeVerifiedStatus: session.payment_status === "paid" ? "paid" : session.payment_status,
        stripeVerifiedCurrency: boostProviderCurrency,
        stripeVerifiedAt: new Date(),
        description: `Blocked boost ${boost.plan}: Stripe amount or currency mismatch`,
      }).onConflictDoNothing();
      logger.error({ boostId, boostExpectedCents, boostProviderCents, boostProviderCurrency }, "Boost activation blocked: Stripe verification mismatch");
      return;
    }

    await db.transaction(async (tx) => {
      await tx.update(boostsTable)
        .set({ paymentStatus: "paid", paymentRef })
        .where(eq(boostsTable.id, boostId));

      await tx.update(listingsTable)
        .set({
          isBoosted:                 true,
          boostStartAt:              new Date(),
          boostExpiresAt:            boost.expiresAt,
          boostAudienceCountry:      boost.audienceCountry,
          boostAudienceState:        boost.audienceState,
          boostAudienceCity:         boost.audienceCity,
          boostAudienceCities:       boost.audienceCities,
          boostAudienceNeighborhood: boost.audienceNeighborhood,
          boostAudienceRadiusKm:     boost.audienceRadiusKm,
        })
        .where(eq(listingsTable.id, listingId));

      // Audit transaction for the boost payment
      await tx.insert(transactionsTable).values({
        userId:                 boost.userId ?? 0,
        listingId,
        type:                   "boost",
        amount:                 boost.price,
        currency:               "USD",
        paymentMethod:          "stripe",
        paymentStatus:          "completed",
        paymentRef,
        stripeCheckoutSessionId: sessionId,
        stripePaymentIntentId:  paymentIntentId,
        stripeVerifiedAmountCents: boostProviderCents,
        stripeVerifiedStatus: session.payment_status === "paid" ? "paid" : session.payment_status,
        stripeVerifiedCurrency: boostProviderCurrency,
        stripeVerifiedAt: new Date(),
        description:            `Boost ${boost.plan} for listing #${listingId} via Stripe`,
      }).onConflictDoNothing();
    });

    if (boost.userId) {
      await db.insert(notificationsTable).values({
        userId: boost.userId, actorId: boost.userId, type: "boost_approved", listingId,
      }).catch(() => {});
    }

    logger.info({ boostId, listingId, sessionId }, "Boost activated via Stripe card payment");
    return;
  }

  // ── Wallet recharge via card ─────────────────────────────────────────────
  if (meta.type === "wallet_recharge") {
    const paymentRef = meta.paymentRef;
    const userId = meta.userId ? Number(meta.userId) : null;
    const amountUsd = session.amount_total ? session.amount_total / 100 : null;
    const metadataFeeRate = Number(meta.rechargeFeePct);
    const feeRateSnapshot = Number.isFinite(metadataFeeRate) && metadataFeeRate >= 0 && metadataFeeRate <= 0.99
      ? metadataFeeRate
      : null;

    if (!paymentRef || !userId || !amountUsd) {
      logger.warn({ meta, sessionId }, "Wallet recharge session missing metadata");
      return;
    }

    // Update wallet_transaction to completed — ONLY if still "pending".
    // The AND status='pending' clause is the idempotency gate: if Stripe retries
    // the webhook the row is already "completed" so .returning() yields nothing
    // and we return early — preventing a second wallet credit.
    const rechargeResult = await db.transaction(async (tx) => {
      const [updated] = await tx.update(walletTransactionsTable)
        .set({ status: "completed", note: `Card Stripe: ${sessionId}` })
        .where(and(
          eq(walletTransactionsTable.paymentRef, paymentRef),
          eq(walletTransactionsTable.status, "pending"),
        ))
        .returning();
      let credits: Awaited<ReturnType<typeof applyRechargeCredits>> | null = null;
      if (updated) {
        credits = await applyRechargeCredits(userId, amountUsd, paymentRef, tx, feeRateSnapshot ?? undefined);
      } else {
        // A paid session may have been credited by the wallet auto/admin retry
        // before this shared completion handler ran. Confirm that exact recharge
        // is already completed, then repair only the missing finance audit row.
        const [completedRecharge] = await tx.select({ id: walletTransactionsTable.id })
          .from(walletTransactionsTable)
          .where(and(
            eq(walletTransactionsTable.paymentRef, paymentRef),
            eq(walletTransactionsTable.type, "recharge"),
            eq(walletTransactionsTable.status, "completed"),
          ));
        if (!completedRecharge) return null;
      }

      const [feeRow] = await tx.select({
        total: sql<number>`coalesce(sum(abs(${walletTransactionsTable.amountUsd})), 0)::float`,
      }).from(walletTransactionsTable).where(and(
        inArray(walletTransactionsTable.paymentRef, [paymentRef, `${paymentRef}:fee`, `${paymentRef}:credit`]),
        eq(walletTransactionsTable.type, "recharge_fee"),
        eq(walletTransactionsTable.status, "completed"),
      ));
      let recordedFeeUsd = credits?.feeUsd ?? Number(feeRow?.total ?? 0);
      if (!credits && recordedFeeUsd === 0) {
        // Legacy auto/admin retry credited the net wallet amount before its fee
        // ledger insert collided with the parent paymentRef. Rebuild that
        // accounting row only; never credit or debit the wallet here.
        const historicalFeeRate = feeRateSnapshot ?? await getRechargeFeeRate();
        recordedFeeUsd = parseFloat((amountUsd * historicalFeeRate).toFixed(2));
        if (recordedFeeUsd > 0) {
          await tx.insert(walletTransactionsTable).values({
            userId,
            type: "recharge_fee",
            amountUsd: -recordedFeeUsd,
            status: "completed",
            paymentRef: `${paymentRef}:fee`,
            note: `Frè rechaj istorik ${(historicalFeeRate * 100).toFixed(1)}% — rekonsilye ak Stripe ${sessionId}`,
          }).onConflictDoNothing();
        }
      }

      await tx.insert(transactionsTable).values({
        userId,
        type: "wallet_recharge",
        amount: amountUsd,
        buyerTotal: amountUsd,
        currency: "USD",
        paymentMethod: "stripe",
        paymentStatus: "completed",
        paymentRef: sessionId,
        stripeCheckoutSessionId: sessionId,
        stripePaymentIntentId: paymentIntentId,
        stripeVerifiedAmountCents: session.amount_total ?? Math.round(amountUsd * 100),
        stripeVerifiedStatus: session.payment_status === "paid" ? "paid" : session.payment_status,
        stripeVerifiedCurrency: (session.currency ?? "usd").toUpperCase(),
        stripeVerifiedAt: new Date(),
        commissionAmount: recordedFeeUsd,
        description: `FM Card recharge via Stripe (${paymentRef})`,
      }).onConflictDoNothing();
      return { credits, creditedNow: Boolean(updated) };
    });

    if (!rechargeResult) {
      logger.warn({ paymentRef, sessionId }, "Wallet recharge already processed or not found — skipping (idempotent)");
      return;
    }

    if (rechargeResult.creditedNow) {
      await payReferralBonusIfEligible(userId, amountUsd);
      await db.insert(notificationsTable).values({
        userId, actorId: userId, type: "wallet_recharged",
      }).catch(() => {});
      logger.info({ userId, amountUsd, paymentRef, sessionId }, "Wallet card recharge completed");
    } else {
      logger.info({ userId, amountUsd, paymentRef, sessionId }, "Wallet recharge finance audit repaired");
    }
    return;
  }

  // ── Standard listing purchase ────────────────────────────────────────────
  const listingId = meta.listingId ? Number(meta.listingId) : null;
  const [pendingPurchase] = await db.select().from(transactionsTable)
    .where(eq(transactionsTable.stripeCheckoutSessionId, sessionId))
    .orderBy(transactionsTable.id).limit(1);
  if (!pendingPurchase) {
    if (listingId && meta.buyerUserId) {
      throw new Error("Paid listing session is awaiting its local order");
    }
    logger.warn({ sessionId }, "Stripe standard order: transaction not found");
    return;
  }
  const providerAmountCents = session.amount_total ?? 0;
  const expectedAmountCents = Math.round((pendingPurchase.buyerTotal ?? pendingPurchase.amount) * 100);
  const providerCurrency = (session.currency ?? "").toUpperCase();
  const expectedCurrency = pendingPurchase.currency.toUpperCase();
  if (providerAmountCents !== expectedAmountCents || providerCurrency !== expectedCurrency) {
    await db.update(transactionsTable).set({
      paymentStatus: "amount_mismatch",
      stripePaymentIntentId: paymentIntentId,
      stripeVerifiedAmountCents: providerAmountCents,
      stripeVerifiedStatus: session.payment_status === "paid" ? "paid" : session.payment_status,
      stripeVerifiedCurrency: providerCurrency,
      stripeVerifiedAt: new Date(),
      settlementError: `Stripe mismatch: expected ${expectedAmountCents} ${expectedCurrency}, provider reported ${providerAmountCents} ${providerCurrency}`,
    }).where(eq(transactionsTable.id, pendingPurchase.id));
    logger.error({ sessionId, expectedAmountCents, providerAmountCents, expectedCurrency, providerCurrency }, "Stripe order blocked: provider amount or currency mismatch");
    return;
  }

  // Update pending transaction → completed.
  // WHERE paymentStatus='pending' is the idempotency gate: duplicate webhook retries
  // find the row already 'completed' so .returning() yields nothing → early return.
  const updatedTx = await settleListingCheckout(pendingPurchase.id, listingId, session, paymentIntentId);
  if (!updatedTx) return;

  // Notify buyer: order confirmed
  const buyerUserId = meta.buyerUserId ? Number(meta.buyerUserId) : null;
  const sellerUserId = meta.sellerUserId ? Number(meta.sellerUserId) : null;
  if (buyerUserId && updatedTx) {
    await db.insert(notificationsTable).values({
      userId: buyerUserId,
      actorId: sellerUserId ?? buyerUserId,
      type: "order_confirmed",
      listingId: listingId ?? undefined,
      referenceId: updatedTx.id,
    }).catch(() => {});

    void sendPushToUser(buyerUserId, {
      title: "Kòmand ou konfime! ✅",
      body: "Peman ou resevwa. Vandè ap prepare pake a pou ou.",
      url: updatedTx ? `/orders/${updatedTx.id}` : "/orders",
      tag: `order-confirmed-${sessionId}`,
    });
    void sendExpoPushToUser(buyerUserId, {
      title: "Kòmand ou konfime! ✅",
      body: "Peman ou resevwa. Vandè ap prepare pake a pou ou.",
      data: { url: updatedTx ? `/orders/${updatedTx.id}` : "/orders" }, sound: "default",
    });
  }

  // Notify seller: new order received
  if (sellerUserId && updatedTx) {
    await db.insert(notificationsTable).values({
      userId: sellerUserId,
      actorId: buyerUserId ?? sellerUserId,
      type: "new_order",
      listingId: listingId ?? undefined,
      referenceId: updatedTx.id,
    }).catch(() => {});

    void sendNewOrderAlertsForSeller(sellerUserId, {
      title: "🛍️ New Order Received!",
      body: "You received a new order. Get the package ready! Payment is held until delivery is confirmed.",
      data: { url: updatedTx ? `/orders/${updatedTx.id}` : "/sales" },
      sound: "default",
      channelId: "orders",
      priority: "high",
      ttl: 300,
    });
  }

  // Congratulatory push notification to buyer (best-effort).
  if (buyerUserId && updatedTx) {
    void sendPushToUser(buyerUserId, {
      title: "Felisitasyon pou achte ou! 🎉",
      body: "Mèsi pou konfyans ou. Kòmand ou an konfime epi vandè ap prepare li pou ou.",
      url: `/orders/${updatedTx.id}`,
      tag: `purchase-congrats-${updatedTx.id}`,
    });
    void sendExpoPushToUser(buyerUserId, {
      title: "Felisitasyon pou achte ou! 🎉",
      body: "Mèsi pou konfyans ou. Kòmand ou an konfime!",
      data: { url: `/orders/${updatedTx.id}` }, sound: "default",
    });
  }

  // Fire-and-forget transactional emails for buyer + seller
  if (updatedTx && (buyerUserId || sellerUserId)) {
    void (async () => {
      try {
        const userIds = [buyerUserId, sellerUserId].filter((id): id is number => id !== null);
        const users = await db
          .select({ id: usersTable.id, name: usersTable.name, email: usersTable.email })
          .from(usersTable)
          .where(inArray(usersTable.id, userIds));
        const buyerUser  = users.find(u => u.id === buyerUserId);
        const sellerUser = users.find(u => u.id === sellerUserId);

        let listingTitle = `Anons #${listingId ?? updatedTx.listingId ?? "?"}`;
        if (listingId) {
          const [lst] = await db
            .select({ title: listingsTable.title })
            .from(listingsTable)
            .where(eq(listingsTable.id, listingId));
          if (lst?.title) listingTitle = lst.title;
        }

        if (buyerUser?.email) {
          const tpl = orderPlacedBuyerEmail({
            buyerName: buyerUser.name ?? "Achetè",
            orderId:   updatedTx.id,
            listingTitle,
            amount:    Number(updatedTx.buyerTotal ?? updatedTx.amount),
            sellerName: sellerUser?.name ?? "Vandè",
          });
          await sendEmail({ to: buyerUser.email, ...tpl });
        }

        if (sellerUser?.email) {
          const tpl = orderSoldSellerEmail({
            sellerName:  sellerUser.name ?? "Vandè",
            orderId:     updatedTx.id,
            listingTitle,
            amount:      Number(updatedTx.sellerEarnings ?? updatedTx.amount ?? 0),
            buyerName:   buyerUser?.name ?? "Achetè",
          });
          await sendEmail({ to: sellerUser.email, ...tpl });
        }
      } catch (emailErr) {
        logger.warn({ emailErr }, "Order email send failed (non-fatal)");
      }
    })();
  }

  logger.info({ sessionId, listingId, orderId: updatedTx?.id }, "Checkout completed — order created with seller funds pending");
}

/**
 * Fires when a Stripe Checkout session expires or an async payment fails.
 * Marks any pending boost or wallet_recharge records as "failed" so they
 * don't remain stuck in a "pending" state forever.
 */
async function handleCheckoutExpired(session: Stripe.Checkout.Session): Promise<void> {
  const meta = session.metadata ?? {};
  const sessionId = session.id;

  if (meta.type === "boost") {
    const boostId = meta.boostId ? Number(meta.boostId) : null;
    if (!boostId) return;

    await db
      .update(boostsTable)
      .set({ paymentStatus: "failed" })
      .where(and(eq(boostsTable.id, boostId), eq(boostsTable.paymentStatus, "pending")));

    logger.info({ boostId, sessionId }, "Boost marked failed — checkout session expired or async payment failed");
  }

  if (meta.type === "wallet_recharge") {
    const paymentRef = meta.paymentRef;
    if (!paymentRef) return;

    await db
      .update(walletTransactionsTable)
      .set({ status: "failed", note: "Peman echwe — sesyon Stripe ekspire" })
      .where(and(eq(walletTransactionsTable.paymentRef, paymentRef), eq(walletTransactionsTable.status, "pending")));

    logger.info({ paymentRef, sessionId }, "Wallet recharge marked failed — checkout session expired or async payment failed");
  }
}

async function handlePaymentIntentSucceeded(pi: Stripe.PaymentIntent): Promise<void> {
  // Flexa Restaurant food orders (business-managed delivery — never Flexa Driver).
  if (pi.metadata?.flexaModule === "restaurant") {
    if (pi.metadata?.restaurantReservationId) {
      const { markRestaurantReservationPaidFromStripe } = await import("../lib/restaurantStripe");
      await markRestaurantReservationPaidFromStripe(pi.id, pi.amount_received || pi.amount, pi.currency);
      return;
    }
    const { markRestaurantOrderPaidFromStripe } = await import("../lib/restaurantStripe");
    await markRestaurantOrderPaidFromStripe(pi.id, pi.amount_received || pi.amount, pi.currency);
    return;
  }
  // Séduire Beauty appointments
  if (pi.metadata?.flexaModule === "beauty") {
    const { markBeautyAppointmentPaidFromStripe } = await import("../lib/beautyStripe");
    await markBeautyAppointmentPaidFromStripe(pi.id, pi.amount_received || pi.amount, pi.currency);
    return;
  }
  // Flexa Autoparts orders (Haiti Livrezon / carrier / pickup)
  if (pi.metadata?.flexaModule === "autoparts") {
    const { markAutopartsOrderPaidFromStripe } = await import("../lib/autopartsStripe");
    await markAutopartsOrderPaidFromStripe(pi.id, pi.amount_received, pi.currency);
    return;
  }
  // Flexa Services bookings
  if (pi.metadata?.flexaModule === "services") {
    const { markServicesBookingPaidFromStripe } = await import("../lib/servicesStripe");
    await markServicesBookingPaidFromStripe(pi.id, pi.amount_received || pi.amount, pi.currency);
    return;
  }
  // Flexa Wholesale B2B quotation payments
  if (pi.metadata?.flexaModule === "wholesale" || pi.metadata?.wholesalePaymentRequestId) {
    const { markWholesalePaymentPaidFromStripe } = await import("../lib/wholesaleStripe");
    await markWholesalePaymentPaidFromStripe(
      pi.id,
      pi.amount_received || pi.amount,
      pi.currency,
      pi.metadata?.wholesalePaymentRequestId,
    );
    return;
  }
  // Flexa Market core listing purchases (native PaymentSheet)
  if (pi.metadata?.flexaModule === "market") {
    await markMarketOrderPaidFromStripe(pi);
    return;
  }
  await db.transaction(async tx => {
    const [locked] = await tx.select().from(transactionsTable)
      .where(eq(transactionsTable.stripePaymentIntentId, pi.id))
      .for("update");
    if (!locked || locked.escrowReleased || ["processing", "paid"].includes(locked.settlementStatus) ||
        locked.paymentStatus === "disputed") return;
    await tx.update(transactionsTable)
      .set({
        paymentStatus: sql`CASE
          WHEN ${transactionsTable.paymentStatus} IN ('partially_refunded', 'refunded', 'disputed')
          THEN ${transactionsTable.paymentStatus}
          WHEN ROUND(COALESCE(${transactionsTable.buyerTotal}, ${transactionsTable.amount}) * 100) = ${pi.amount_received || pi.amount}
           AND UPPER(${transactionsTable.currency}) = ${pi.currency.toUpperCase()}
          THEN 'completed'
          ELSE 'amount_mismatch'
        END`,
        stripePaymentIntentId: pi.id,
        stripeVerifiedAmountCents: pi.amount_received || pi.amount,
        stripeVerifiedStatus: pi.status,
        stripeVerifiedCurrency: pi.currency.toUpperCase(),
        stripeVerifiedAt: new Date(),
      })
      .where(eq(transactionsTable.id, locked.id));
  });
}

async function handlePaymentIntentFailed(pi: Stripe.PaymentIntent): Promise<void> {
  if (pi.metadata?.flexaModule === "restaurant") {
    const { markRestaurantOrderPaymentFailed } = await import("../lib/restaurantStripe");
    await markRestaurantOrderPaymentFailed(pi.id);
    return;
  }
  if (pi.metadata?.flexaModule === "beauty") {
    const { markBeautyAppointmentPaymentFailed } = await import("../lib/beautyStripe");
    await markBeautyAppointmentPaymentFailed(pi.id);
    return;
  }
  if (pi.metadata?.flexaModule === "autoparts") {
    const { markAutopartsOrderPaymentFailed } = await import("../lib/autopartsStripe");
    await markAutopartsOrderPaymentFailed(pi.id);
    return;
  }
  if (pi.metadata?.flexaModule === "services") {
    const { markServicesBookingPaymentFailed } = await import("../lib/servicesStripe");
    await markServicesBookingPaymentFailed(pi.id);
    return;
  }
  if (pi.metadata?.flexaModule === "market") {
    await markMarketOrderPaymentFailed(pi.id);
    return;
  }
  await db.transaction(async tx => {
    const [locked] = await tx.select().from(transactionsTable)
      .where(eq(transactionsTable.stripePaymentIntentId, pi.id))
      .for("update");
    if (!locked || locked.escrowReleased || ["processing", "paid"].includes(locked.settlementStatus)) return;
    await tx.update(transactionsTable).set({
      paymentStatus: "failed",
      stripeVerifiedAmountCents: pi.amount_received || pi.amount,
      stripeVerifiedStatus: pi.status,
      stripeVerifiedCurrency: pi.currency.toUpperCase(),
      stripeVerifiedAt: new Date(),
    }).where(eq(transactionsTable.id, locked.id));
  });
}

async function handlePaymentIntentCanceled(pi: Stripe.PaymentIntent): Promise<void> {
  if (pi.metadata?.flexaModule === "restaurant") {
    const { markRestaurantOrderPaymentCanceled } = await import("../lib/restaurantStripe");
    await markRestaurantOrderPaymentCanceled(pi.id);
  }
}

async function handlePaymentIntentProcessing(pi: Stripe.PaymentIntent): Promise<void> {
  if (pi.metadata?.flexaModule === "restaurant") {
    const { markRestaurantOrderPaymentProcessing } = await import("../lib/restaurantStripe");
    await markRestaurantOrderPaymentProcessing(pi.id);
  }
}

async function reconcileAutoPartsRefund(refund: Stripe.Refund) {
  const piId = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id;
  if (!piId || refund.status !== "succeeded") return;
  const { recordAutopartsRefund } = await import("../lib/autopartsStripe");
  await recordAutopartsRefund(piId, refund.id, refund.amount, refund.currency);
}

async function reconcileBookingRefundFromCharge(charge: Stripe.Charge): Promise<void> {
  if (!charge.refunded) return;
  const piId = typeof charge.payment_intent === "string"
    ? charge.payment_intent
    : charge.payment_intent?.id ?? null;
  if (!piId) return;
  const { markBeautyAppointmentRefundedFromStripe } = await import("../lib/beautyStripe");
  const { markServicesBookingRefundedFromStripe } = await import("../lib/servicesStripe");
  await markBeautyAppointmentRefundedFromStripe(piId);
  await markServicesBookingRefundedFromStripe(piId);
}

async function reconcileRestaurantRefundFromCharge(charge: Stripe.Charge): Promise<void> {
  const piId = typeof charge.payment_intent === "string"
    ? charge.payment_intent
    : charge.payment_intent?.id ?? null;
  if (!piId) return;
  const amountRefunded = Number(charge.amount_refunded || 0);
  const fullyRefunded = !!charge.refunded;
  const { markRestaurantOrderRefundedFromStripe } = await import("../lib/restaurantStripe");
  await markRestaurantOrderRefundedFromStripe(piId, { amountRefunded, fullyRefunded });
}

async function reconcileRestaurantRefundFromRefund(refund: Stripe.Refund): Promise<void> {
  if (refund.status && refund.status !== "succeeded") return;
  const piId = typeof refund.payment_intent === "string"
    ? refund.payment_intent
    : refund.payment_intent?.id ?? null;
  if (!piId) return;
  const { markRestaurantOrderRefundedFromStripe, markRestaurantReservationRefundedFromStripe } = await import("../lib/restaurantStripe");
  if (refund.status === "succeeded" && refund.metadata?.reservationCancellationRefund === "true") {
    await markRestaurantReservationRefundedFromStripe(piId);
    return;
  }
  await markRestaurantOrderRefundedFromStripe(piId, {
    amountRefunded: Number(refund.amount || 0),
    fullyRefunded: false,
  });
}

async function handleAccountUpdated(account: Stripe.Account): Promise<void> {
  const status = deriveStripeConnectStatus(account);

  // Find user by stripeAccountId
  const users = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.stripeAccountId, account.id));

  for (const user of users) {
    await db
      .update(usersTable)
      .set({ stripeAccountStatus: status })
      .where(eq(usersTable.id, user.id));
  }

  logger.info({ accountId: account.id, status }, "Account status updated");
}

export default router;
