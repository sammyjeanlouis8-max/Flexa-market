import { Router } from "express";
import { subscriptionEnvironmentAllowed } from "../lib/storePurchasePolicy";
import { db, usersTable, vendorSubscriptionsTable, listingsTable, notificationsTable, platformSettingsTable, transactionsTable } from "@workspace/db";
import { PLAN_CONFIG, type SubscriptionPlan } from "@workspace/db";
import { eq, desc, and, sql, gte, lte, isNotNull, isNull, lt, asc, notInArray, or, inArray } from "drizzle-orm";
import { requireAuth, requireSuperAdmin } from "../middlewares/auth";
import { getStripeClient } from "../lib/stripeClient";
import { logger } from "../lib/logger";
import type { Request } from "express";
import Stripe from "stripe";
import { deductWalletHybrid } from "./wallet";
import { sendPushToUser } from "../lib/push";
import { getAndroidRevenueCatPlan } from "./androidSubscriptionMapping";
import { access, catalog, paid, validPrice } from "../lib/webPlans";
import { webEnabled } from "../middlewares/webSeller";
import {
  IOS_REVENUECAT_PRODUCTS,
  NATIVE_PLAN_STORE_PRODUCTS,
} from "../lib/nativeRevenueCatProducts";
import {
  nativePlansPublic,
  sellerSubscriptionsEnabled,
  planRank,
  planTargetCents,
  resolveSellerEntitlement,
} from "../lib/sellerPlans";
import { countActiveMarketListings } from "../lib/marketQuota";

const GRACE_PERIOD_DAYS = 5;

// Apple products are mapped server-side only. Never accept a plan or entitlement
// claim from the mobile client. Configure RevenueCat's webhook Authorization
// header to exactly REVENUECAT_WEBHOOK_AUTH and use:
// POST /api/subscription/revenuecat/webhook
const REVENUECAT_PRODUCTS = IOS_REVENUECAT_PRODUCTS;
const REVENUECAT_ACTIVE_EVENTS = new Set([
  "INITIAL_PURCHASE",
  "RENEWAL",
  "PRODUCT_CHANGE",
  "UNCANCELLATION",
]);
const REVENUECAT_END_EVENTS = new Set(["EXPIRATION", "REFUND", "REVOCATION"]);
const REVENUECAT_CANCEL_EVENTS = new Set(["CANCELLATION"]);
const REVENUECAT_BILLING_ISSUE_EVENTS = new Set(["BILLING_ISSUE"]);
const REVENUECAT_HANDLED_EVENTS = new Set([
  ...REVENUECAT_ACTIVE_EVENTS,
  ...REVENUECAT_END_EVENTS,
  ...REVENUECAT_CANCEL_EVENTS,
  ...REVENUECAT_BILLING_ISSUE_EVENTS,
]);

// ── Dynamic plan price lookup (DB override > PLAN_CONFIG fallback) ────────────
async function getDynamicPlanPrice(plan: SubscriptionPlan): Promise<number> {
  const key = `sub_price_${plan}`;
  try {
    const [row] = await db.select({ value: platformSettingsTable.value })
      .from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, key));
    const parsed = row ? parseFloat(row.value) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : PLAN_CONFIG[plan].priceUsd;
  } catch {
    return PLAN_CONFIG[plan].priceUsd;
  }
}

const router = Router();

// Pause only seller purchases. Leave cancellation, reconciliation and webhooks reachable.
router.post([
  "/subscription/checkout", "/subscription/web/checkout", "/subscription/web/retain",
  "/subscription/wallet-pay", "/subscription/wallet-retry", "/subscription/uncancel",
], (_req, res, next) => {
  if (!sellerSubscriptionsEnabled()) {
    res.status(409).json({ error: "SELLER_SUBSCRIPTIONS_PAUSED" });
    return;
  }
  next();
});

router.get("/subscription/policy", (_req, res) => {
  res.set("Cache-Control", "no-store").json({ sellerSubscriptionsEnabled: sellerSubscriptionsEnabled() });
});

router.use("/subscription", (req, res, next) => {
  if (req.path.toLowerCase().startsWith("/web") && !webEnabled()) {
    res.sendStatus(404);
    return;
  }
  if (
    webEnabled() &&
    ["/checkout", "/wallet-pay"].includes(req.path.replace(/\/$/, "").toLowerCase())
  ) {
    res.sendStatus(410);
    return;
  }
  next();
});

// ── Helper: get or create Stripe customer, auto-clearing stale test-mode IDs ──
async function getOrCreateStripeCustomer(
  stripe: Stripe,
  user: { id: number; email: string; name: string; stripeCustomerId: string | null }
): Promise<string> {
  if (user.stripeCustomerId) {
    try {
      await stripe.customers.retrieve(user.stripeCustomerId);
      return user.stripeCustomerId;
    } catch (err: any) {
      const isStale =
        err?.code === "resource_missing" ||
        (err?.message ?? "").toLowerCase().includes("no such customer") ||
        (err?.message ?? "").toLowerCase().includes("test mode");
      if (!isStale) throw err;
      // Stale test-mode ID — clear it and fall through to create a new one
      await db.update(usersTable)
        .set({ stripeCustomerId: null })
        .where(eq(usersTable.id, user.id));
      logger.warn({ userId: user.id, oldId: user.stripeCustomerId }, "Cleared stale Stripe customer ID (test/live mode mismatch)");
    }
  }
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name,
    metadata: { userId: String(user.id) },
  });
  await db.update(usersTable)
    .set({ stripeCustomerId: customer.id })
    .where(eq(usersTable.id, user.id));
  return customer.id;
}

const BASE_URL = (() => {
  if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
  const domain = process.env.REPLIT_DOMAINS?.split(",")[0];
  return domain ? `https://${domain}` : "https://flexamarket.com";
})();

const priceKey = (id: string) =>
  process.env["STRIPE_PRICE_" + id.toUpperCase()];
router.get("/subscription/web", requireAuth, async (req: any, res, next) => {
  try {
    const [u] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, req.userId));
    if (!u) {
      res.sendStatus(404);
      return;
    }
    const current = access(u.subscriptionPlan, u.subscriptionExpiresAt);
    const [usage] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(listingsTable)
      .where(
        and(
          eq(listingsTable.sellerId, u.id),
          eq(listingsTable.status, "available"),
          eq(listingsTable.moderationStatus, "approved"),
          notInArray(listingsTable.lifecycleStatus, ["suspended", "archived"]),
        ),
      );
    res
      .set("Cache-Control", "no-store")
      .json({
        sellerSubscriptionsEnabled: sellerSubscriptionsEnabled(),
        catalog: sellerSubscriptionsEnabled() ? catalog : [{ ...catalog[0], limit: null, modules: true }],
        current: current.id,
        used: usage.n,
        end: u.subscriptionExpiresAt,
      });
  } catch (e) {
    next(e);
  }
});

router.post(
  "/subscription/web/checkout",
  requireAuth,
  async (req: any, res, next) => {
    const p = paid(req.body?.plan);
    if (!p) {
      res.sendStatus(400);
      return;
    }
    const price = priceKey(p.id);
    if (!price) {
      res.sendStatus(503);
      return;
    }
    try {
      const stripe = await getStripeClient();
      const actual = await stripe.prices.retrieve(price);
      if (
        !actual.active ||
        !validPrice(p, { price: actual, quantity: 1 }, price)
      ) {
        res.sendStatus(503);
        return;
      }
      const result = await db.transaction(async (tx) => {
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(7711,${req.userId}::int)`,
        );
        const [u] = await tx
          .select()
          .from(usersTable)
          .where(eq(usersTable.id, req.userId));
        if (
          !u ||
          access(u.subscriptionPlan, u.subscriptionExpiresAt).id !== "free"
        )
          return null;
        const [open] = await tx
          .select()
          .from(vendorSubscriptionsTable)
          .where(
            and(
              eq(vendorSubscriptionsTable.userId, u.id),
              inArray(vendorSubscriptionsTable.status, [
                "active",
                "grace_period",
                "pending",
              ]),
              notInArray(vendorSubscriptionsTable.plan, ["basic", "free"]),
            ),
          )
          .orderBy(desc(vendorSubscriptionsTable.id))
          .limit(1);
        if (open) {
          if (
            open.status !== "pending" ||
            open.source !== "web_v2" ||
            !open.providerSubscriptionId
          )
            return null;
          const old = await stripe.checkout.sessions.retrieve(
            open.providerSubscriptionId,
          );
          if (old.status === "open" && open.plan === p.id) return old.url;
          if (old.status === "open")
            await stripe.checkout.sessions.expire(old.id);
          else if (old.status !== "expired") return null;
          await tx
            .update(vendorSubscriptionsTable)
            .set({ status: "expired" })
            .where(eq(vendorSubscriptionsTable.id, open.id));
        }
        const customer = await getOrCreateStripeCustomer(stripe, u);
        const subs = await stripe.subscriptions.list({
          customer,
          status: "all",
          limit: 100,
        });
        if (
          subs.has_more ||
          subs.data.some(
            (s) => !["canceled", "incomplete_expired"].includes(s.status),
          )
        )
          return null;
        const [row] = await tx
          .insert(vendorSubscriptionsTable)
          .values({
            userId: u.id,
            plan: p.id,
            status: "pending",
            source: "web_v2",
            billingProvider: "stripe",
            amountUsd: p.cents / 100,
            stripeCustomerId: customer,
          })
          .returning();
        const metadata = {
          type: "web_v2",
          userId: String(u.id),
          record: String(row.id),
          plan: p.id,
        };
        const session = await stripe.checkout.sessions.create(
          {
            mode: "subscription",
            customer,
            metadata,
            subscription_data: { metadata },
            line_items: [{ price, quantity: 1 }],
            payment_method_types: ["card"],
            success_url: BASE_URL + "/subscription?confirm=1",
            cancel_url: BASE_URL + "/subscription",
          },
          { idempotencyKey: "flexa-web-" + row.id },
        );
        await tx
          .update(vendorSubscriptionsTable)
          .set({ providerSubscriptionId: session.id })
          .where(eq(vendorSubscriptionsTable.id, row.id));
        return session.url;
      });
      if (!result) {
        res.status(409).json({ error: "MANAGE_EXISTING_SUBSCRIPTION" });
        return;
      }
      res.json({ url: result });
    } catch (e) {
      next(e);
    }
  },
);

/**
 * Seller selects which Market listings to keep when over the plan cap.
 * Others become subscription_hidden (no delete). Web plans flag must be on.
 */
router.post("/subscription/web/retain", requireAuth, async (req: any, res, next) => {
  try {
    const ids: number[] = Array.isArray(req.body?.listingIds)
      ? req.body.listingIds
          .map((n: unknown) => Number(n))
          .filter((n: number): n is number => Number.isFinite(n) && n > 0)
      : [];
    const [u] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!u) {
      res.sendStatus(404);
      return;
    }
    const plan = access(u.subscriptionPlan, u.subscriptionExpiresAt);
    const cap = typeof plan.limit === "number" ? plan.limit : 3;
    if (ids.length === 0 || ids.length > cap) {
      res.status(400).json({ error: "INVALID_RETAIN_SELECTION", listingLimit: cap });
      return;
    }
    const unique: number[] = Array.from(new Set(ids));
    if (unique.length !== ids.length || unique.length > cap) {
      res.status(400).json({ error: "INVALID_RETAIN_SELECTION", listingLimit: cap });
      return;
    }
    await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7711,${req.userId}::int)`);
      const owned = await tx
        .select({ id: listingsTable.id })
        .from(listingsTable)
        .where(
          and(
            eq(listingsTable.sellerId, req.userId),
            inArray(listingsTable.id, unique),
            inArray(listingsTable.status, ["available", "subscription_hidden"]),
            eq(listingsTable.moderationStatus, "approved"),
            notInArray(listingsTable.lifecycleStatus, ["suspended", "archived"]),
          ),
        );
      if (owned.length !== unique.length) {
        throw Object.assign(new Error("LISTING_OWNERSHIP"), { status: 403 });
      }
      await tx
        .update(listingsTable)
        .set({ status: "subscription_hidden" })
        .where(
          and(
            eq(listingsTable.sellerId, req.userId),
            eq(listingsTable.status, "available"),
            eq(listingsTable.moderationStatus, "approved"),
            notInArray(listingsTable.lifecycleStatus, ["suspended", "archived"]),
            notInArray(listingsTable.id, unique),
          ),
        );
      await tx
        .update(listingsTable)
        .set({ status: "available" })
        .where(
          and(
            eq(listingsTable.sellerId, req.userId),
            inArray(listingsTable.id, unique),
            inArray(listingsTable.status, ["available", "subscription_hidden"]),
          ),
        );
    });
    res.json({ ok: true, kept: unique.length, listingLimit: cap });
  } catch (e: any) {
    if (e?.status === 403) {
      res.status(403).json({ error: e.message });
      return;
    }
    next(e);
  }
});

// Called inside the existing verified Stripe event lease. Re-read Stripe state on retries.
export async function syncWebPlan(event: Stripe.Event) {
  const obj: any = event.data.object;
  const invoice =
    event.type === "invoice.paid" || event.type === "invoice.payment_failed";
  const change = event.type.startsWith("customer.subscription.");
  const checkout = event.type === "checkout.session.completed";
  if (!invoice && !change && !checkout) return false;
  if ((change || checkout) && obj.metadata?.type !== "web_v2") return false;
  const ref = change
    ? obj.id
    : (obj.subscription ?? obj.parent?.subscription_details?.subscription);
  const sid = typeof ref === "string" ? ref : ref?.id;
  if (!sid) return false;
  if (
    invoice &&
    (
      obj.parent?.subscription_details?.metadata ??
      obj.subscription_details?.metadata
    )?.type !== "web_v2"
  ) {
    const [known] = await db
      .select({ id: vendorSubscriptionsTable.id })
      .from(vendorSubscriptionsTable)
      .where(
        and(
          eq(vendorSubscriptionsTable.source, "web_v2"),
          eq(vendorSubscriptionsTable.stripeSubscriptionId, sid),
        ),
      )
      .limit(1);
    if (!known) return false;
  }
  return reconcileWebSubscription(sid);
}
async function reconcileWebSubscription(sid: string) {
  const stripe = await getStripeClient();
  const initial = await stripe.subscriptions.retrieve(sid);
  if (initial.metadata.type !== "web_v2") return false;
  const uid = Number(initial.metadata.userId);
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(7711,${uid}::int)`);
    const sub = await stripe.subscriptions.retrieve(sid, {
      expand: ["latest_invoice"],
    });
    const [r] = await tx
      .select()
      .from(vendorSubscriptionsTable)
      .where(eq(vendorSubscriptionsTable.id, Number(sub.metadata.record)))
      .for("update");
    if (
      !r ||
      r.source !== "web_v2" ||
      r.userId !== uid ||
      r.stripeCustomerId !== sub.customer ||
      (r.stripeSubscriptionId && r.stripeSubscriptionId !== sid)
    )
      throw Error("Subscription ownership mismatch");
    if (["revoked", "cancelled", "expired"].includes(r.status)) return;
    const item = sub.items.data[0];
    const p = catalog.find(
      (x) => x.cents > 0 && priceKey(x.id) === item?.price.id,
    );
    if (
      !p ||
      sub.items.data.length !== 1 ||
      !validPrice(p, item, priceKey(p.id))
    )
      throw Error("Unexpected web price");
    const bill = sub.latest_invoice as Stripe.Invoice | null;
    const end = new Date(
      ((item as any).current_period_end ?? (sub as any).current_period_end) *
        1000,
    );
    const ended = [
      "canceled",
      "incomplete_expired",
      "unpaid",
      "paused",
    ].includes(sub.status);
    if (
      !ended &&
      (sub.status !== "active" ||
        bill?.status !== "paid" ||
        !(end.getTime() > Date.now()))
    ) {
      if (
        r.status === "active" &&
        r.expiresAt &&
        r.expiresAt.getTime() <= Date.now()
      ) {
        await tx
          .update(usersTable)
          .set({
            subscriptionPlan: "basic",
            subscriptionExpiresAt: null,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(usersTable.id, uid),
              eq(usersTable.subscriptionPlan, r.plan),
              lte(usersTable.subscriptionExpiresAt, new Date()),
            ),
          );
        await tx
          .update(vendorSubscriptionsTable)
          .set({ status: "past_due", updatedAt: new Date() })
          .where(eq(vendorSubscriptionsTable.id, r.id));
      }
      return;
    }
    await tx
      .update(vendorSubscriptionsTable)
      .set({
        plan: p.id,
        amountUsd: p.cents / 100,
        status: ended ? "cancelled" : "active",
        stripeSubscriptionId: sid,
        expiresAt: ended ? new Date() : end,
        nextBillingDate: ended ? null : end,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        updatedAt: new Date(),
      })
      .where(eq(vendorSubscriptionsTable.id, r.id));
    if (ended && !r.stripeSubscriptionId) return;
    await tx
      .update(usersTable)
      .set({
        subscriptionPlan: ended ? "basic" : p.id,
        subscriptionExpiresAt: ended ? null : end,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(usersTable.id, uid),
          inArray(
            usersTable.subscriptionPlan,
            ended ? [r.plan] : ["basic", r.plan, p.id],
          ),
        ),
      );

    // Safe restore after paid activation / upgrade — fill free slots only.
    if (!ended && typeof p.limit === "number") {
      const [usage] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(listingsTable)
        .where(
          and(
            eq(listingsTable.sellerId, uid),
            eq(listingsTable.status, "available"),
            eq(listingsTable.moderationStatus, "approved"),
            notInArray(listingsTable.lifecycleStatus, ["suspended", "archived"]),
          ),
        );
      const slots = Math.max(0, p.limit - Number(usage?.n ?? 0));
      if (slots > 0) {
        await tx.execute(sql`
          UPDATE listings SET status = 'available'
          WHERE id IN (
            SELECT id FROM listings
            WHERE seller_id = ${uid}
              AND status = 'subscription_hidden'
            ORDER BY created_at ASC, id ASC
            LIMIT ${slots}
          )
        `);
      }
    }

    // Accounting ledger — exactly once per Stripe invoice id (web_v2).
    if (!ended && bill && bill.status === "paid" && Number(bill.amount_paid ?? 0) > 0) {
      const amountUsd = Number(bill.amount_paid) / 100;
      const paymentIntentId =
        typeof (bill as any).payment_intent === "string"
          ? (bill as any).payment_intent
          : (bill as any).payment_intent?.id ?? null;
      const [ledger] = await tx
        .select({ id: transactionsTable.id })
        .from(transactionsTable)
        .where(eq(transactionsTable.paymentRef, bill.id))
        .limit(1);
      if (ledger) {
        await tx
          .update(transactionsTable)
          .set({
            amount: amountUsd,
            buyerTotal: amountUsd,
            paymentStatus: "completed",
            stripePaymentIntentId: paymentIntentId,
            stripeVerifiedAmountCents: Number(bill.amount_paid ?? 0),
            stripeVerifiedStatus: "paid",
            stripeVerifiedCurrency: String(bill.currency ?? "usd").toUpperCase(),
            stripeVerifiedAt: new Date(),
            description: `web_v2 ${p.id} Stripe invoice`,
          })
          .where(eq(transactionsTable.id, ledger.id));
      } else {
        await tx.insert(transactionsTable).values({
          userId: uid,
          type: "vendor_subscription",
          amount: amountUsd,
          buyerTotal: amountUsd,
          currency: String(bill.currency ?? "usd").toUpperCase(),
          paymentMethod: "stripe",
          paymentStatus: "completed",
          paymentRef: bill.id,
          stripePaymentIntentId: paymentIntentId,
          stripeVerifiedAmountCents: Number(bill.amount_paid ?? 0),
          stripeVerifiedStatus: "paid",
          stripeVerifiedCurrency: String(bill.currency ?? "usd").toUpperCase(),
          stripeVerifiedAt: new Date(),
          description: `web_v2 ${p.id} Stripe invoice`,
        }).onConflictDoNothing();
      }
    }
  });
  return true;
}

// Plan metadata exposed to clients
const PLANS_PUBLIC = (Object.entries(PLAN_CONFIG) as [SubscriptionPlan, typeof PLAN_CONFIG[SubscriptionPlan]][]).map(([id, p]) => ({
  id,
  name: p.name,
  priceUsd: p.priceUsd,
  tier: p.tier,
  videoEnabled: p.videoEnabled,
  maxListings: p.maxListings,
  featuredBadge: p.featuredBadge,
  features: buildFeatureList(id, p),
}));

type FeatureKey = { key: string; count?: number };

function buildFeatureList(id: SubscriptionPlan, p: typeof PLAN_CONFIG[SubscriptionPlan]): FeatureKey[] {
  const base: FeatureKey[] = p.maxListings
    ? [{ key: "subscription.feature.maxListings", count: p.maxListings }]
    : [{ key: "subscription.feature.unlimitedListings" }];
  base.push(
    { key: "subscription.feature.sellerProfile" },
    { key: "subscription.feature.messaging" },
    { key: "subscription.feature.basicStats" },
  );
  if (p.videoEnabled) base.push({ key: "subscription.feature.videoListings" });
  if (p.tier >= 2) base.push({ key: "subscription.feature.superiorVisibility" });
  if (p.tier >= 2) base.push({ key: "subscription.feature.categoryPriority" });
  if (p.featuredBadge) base.push({ key: "subscription.feature.vipBadge" });
  if (p.tier >= 3) base.push({ key: "subscription.feature.prioritySupport" });
  return base;
}

// ── GET /api/subscription/plans ──────────────────────────────────────────────
router.get("/subscription/plans", (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (sellerSubscriptionsEnabled()) {
    res.json(PLANS_PUBLIC);
    return;
  }
  const free = { ...PLAN_CONFIG.basic, videoEnabled: true, maxListings: null };
  res.json([{ ...PLANS_PUBLIC.find(p => p.id === "basic"), videoEnabled: true,
    maxListings: null, professionalModules: true, features: buildFeatureList("basic", free) }]);
});

// ── Native seller catalog (Free / Basic / Business / Professional) ───────────
router.get("/subscription/native/plans", (_req, res) => {
  res.set("Cache-Control", "no-store").json({
    sellerSubscriptionsEnabled: sellerSubscriptionsEnabled(),
    plans: nativePlansPublic(),
    storeProducts: sellerSubscriptionsEnabled() ? NATIVE_PLAN_STORE_PRODUCTS : {},
  });
});

router.get("/subscription/native/entitlement", requireAuth, async (req: any, res: any) => {
  try {
    const [user] = await db.select({
      id: usersTable.id,
      subscriptionPlan: usersTable.subscriptionPlan,
      subscriptionExpiresAt: usersTable.subscriptionExpiresAt,
    }).from(usersTable).where(eq(usersTable.id, req.userId));
    if (!user) return res.status(404).json({ error: "User not found" });

    const subs = await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.userId, req.userId),
        sql`${vendorSubscriptionsTable.status} IN ('active', 'grace_period', 'cancelled')`,
      ))
      .orderBy(desc(vendorSubscriptionsTable.createdAt));

    const now = Date.now();
    const verified = subs.find((s) => {
      if (!s.expiresAt || !(s.expiresAt.getTime() > now)) return false;
      if (s.status === "grace_period" && s.graceUntil && !(s.graceUntil.getTime() > now)) return false;
      return s.status === "active" || s.status === "grace_period" || (s.status === "cancelled" && s.cancelAtPeriodEnd);
    }) ?? null;

    const rawPlan = verified?.plan ?? user.subscriptionPlan ?? "basic";
    const expiresAt = verified?.expiresAt ?? user.subscriptionExpiresAt;
    const entitlement = resolveSellerEntitlement(rawPlan, expiresAt, now);
    const activeCount = await countActiveMarketListings(req.userId);

    // Block a second paid subscription that would double-charge.
    const paidActive = !!(verified && planTargetCents(verified.plan) > 0 && verified.expiresAt && verified.expiresAt.getTime() > now);
    const billingProvider = verified?.billingProvider ?? null;
    const source = verified?.source ?? null;

    res.set("Cache-Control", "no-store").json({
      sellerSubscriptionsEnabled: sellerSubscriptionsEnabled(),
      entitlement: {
        planId: entitlement.planId,
        rawPlan: entitlement.rawPlan,
        displayName: entitlement.displayName,
        marketListingLimit: entitlement.marketListingLimit,
        professionalModules: entitlement.professionalModules,
        videoEnabled: entitlement.videoEnabled,
        targetPriceUsd: entitlement.targetCents / 100,
      },
      activeMarketListings: activeCount,
      expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      status: verified?.status ?? (entitlement.planId === "free" ? "free" : "none"),
      cancelAtPeriodEnd: verified?.cancelAtPeriodEnd ?? false,
      billingProvider,
      source,
      paidActive,
      canPurchaseNative: sellerSubscriptionsEnabled() && !paidActive,
      revenueCatAppUserId: String(req.userId),
      pendingSync: false,
    });
  } catch (err) {
    logger.error({ err }, "GET /subscription/native/entitlement error");
    res.status(500).json({ error: "Internal server error" });
  }
});

/** Poll after store purchase while webhook sync catches up. Never grants access itself. */
router.get("/subscription/native/purchase-status", requireAuth, async (req: any, res: any) => {
  try {
    const expected = typeof req.query.plan === "string" ? req.query.plan : null;
    const rows = await db.select().from(vendorSubscriptionsTable).where(and(
      eq(vendorSubscriptionsTable.userId, req.userId),
      eq(vendorSubscriptionsTable.billingProvider, "revenuecat"),
      sql`${vendorSubscriptionsTable.status} IN ('active', 'grace_period')`,
      gte(vendorSubscriptionsTable.expiresAt, new Date()),
    ));
    const latest = rows.sort((a, b) => planRank(b.plan) - planRank(a.plan))[0];
    const matched = !!latest && (!expected || latest.plan === expected);
    res.json({
      active: matched,
      plan: latest?.plan ?? null,
      expiresAt: latest?.expiresAt?.toISOString() ?? null,
      pending: !matched,
    });
  } catch {
    res.status(503).json({ error: "Could not verify store subscription sync" });
  }
});

// ── POST /api/subscription/revenuecat/webhook ──────────────────────────────────
// RevenueCat is the source of truth for Apple billing. This endpoint intentionally
// does not use requireAuth: RevenueCat calls it server-to-server with the exact
// secret configured in REVENUECAT_WEBHOOK_AUTH.
router.get("/subscription/android/status", (_req, res) => {
  res.json({ enabled: !!process.env.REVENUECAT_ANDROID_WEBHOOK_AUTH });
});

router.get("/subscription/android/purchase-status", requireAuth, async (req: any, res: any) => {
  try {
    const rows = await db.select().from(vendorSubscriptionsTable).where(and(
      eq(vendorSubscriptionsTable.userId, req.userId),
      eq(vendorSubscriptionsTable.source, "revenuecat_android"),
      eq(vendorSubscriptionsTable.status, "active"),
      gte(vendorSubscriptionsTable.expiresAt, new Date()),
    ));
    const latest = rows.sort((a, b) => planRank(b.plan) - planRank(a.plan))[0];
    res.json({ active: !!latest, plan: latest?.plan ?? null });
  } catch {
    res.status(503).json({ error: "Could not verify the Google Play subscription" });
  }
});

router.post(["/subscription/revenuecat/webhook", "/subscription/revenuecat/android/webhook"], async (req: any, res: any): Promise<void> => {
  const androidEvent = req.path.endsWith("/android/webhook");
  const configuredSecret = androidEvent ? process.env.REVENUECAT_ANDROID_WEBHOOK_AUTH : process.env.REVENUECAT_WEBHOOK_AUTH;
  if (!configuredSecret || req.get("authorization") !== configuredSecret) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const event = req.body?.event;
  const type = typeof event?.type === "string" ? event.type : "";
  const productId = typeof event?.product_id === "string" ? event.product_id : "";
  const eventId = typeof event?.id === "string" ? event.id : "";
  const storeOriginalId = typeof event?.original_transaction_id === "string"
    ? event.original_transaction_id
    : (typeof event?.transaction_id === "string" ? event.transaction_id : "");
  const rawUserId = event?.app_user_id;
  const userId = typeof rawUserId === "string" && /^\d+$/.test(rawUserId) ? Number(rawUserId) : NaN;
  const plan = androidEvent ? getAndroidRevenueCatPlan(event ?? {}) : REVENUECAT_PRODUCTS[productId];

  if (
    !eventId ||
    !storeOriginalId ||
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !plan ||
    !REVENUECAT_HANDLED_EVENTS.has(type)
  ) {
    res.status(400).json({ error: "Unsupported or invalid RevenueCat event" });
    return;
  }
  if (!subscriptionEnvironmentAllowed(event.environment, userId)) {
    // Acknowledge genuine sandbox webhooks without ever granting a live plan.
    if (event.environment === "SANDBOX") {
      logger.warn({ androidEvent, type }, "Sandbox purchase ignored. Check the dedicated review account in REVENUECAT_SANDBOX_USER_IDS.");
      res.json({ ignored: "sandbox_account_not_enabled" });
    } else {
      res.status(400).json({ error: "Missing or invalid purchase environment" });
    }
    return;
  }
  const sandbox = event.environment === "SANDBOX";
  const originalTransactionId = sandbox ? "sandbox:" + storeOriginalId : storeOriginalId;
  const expiryMs = Number(event?.expiration_at_ms);
  const expiresAt = Number.isFinite(expiryMs) && expiryMs > 0 ? new Date(expiryMs) : null;
  if (REVENUECAT_ACTIVE_EVENTS.has(type) && !expiresAt) {
    res.status(400).json({ error: "RevenueCat active event missing expiration" });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
    if (androidEvent) await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${originalTransactionId}, 0))`);
    const userQuery = tx.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    const [user] = await (androidEvent ? userQuery.for("update") : userQuery);
    if (!user) {
      // Do not retry a valid provider event forever for a deleted/nonexistent user.
      return { ignored: "user_not_found" };
    }

    const storeSubscriptionId = typeof event?.transaction_id === "string"
      ? event.transaction_id
      : storeOriginalId;
    const providerSubscriptionId = sandbox ? "sandbox:" + storeSubscriptionId : storeSubscriptionId;
    const eventAtMs = Number(event?.event_timestamp_ms);
    const providerEventAt = Number.isFinite(eventAtMs) && eventAtMs > 0 ? new Date(eventAtMs) : new Date();
    const now = new Date();
    const insertedEvent = await tx.execute(sql`
      INSERT INTO revenuecat_webhook_events (event_id, event_type, original_transaction_id, event_at)
      VALUES (${eventId}, ${type}, ${originalTransactionId}, ${providerEventAt})
      ON CONFLICT (event_id) DO NOTHING
      RETURNING event_id
    `);
    if (insertedEvent.rows.length === 0) {
      return { duplicate: true };
    }
    const [existing] = await tx.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.billingProvider, "revenuecat"),
        eq(vendorSubscriptionsTable.originalTransactionId, originalTransactionId),
      ))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(1);

    if (existing) {
      if (androidEvent && existing.source !== "revenuecat_android") throw new Error("Android transaction collides with a different billing source");
      if (existing.userId !== userId) {
        throw new Error("RevenueCat original transaction belongs to a different user");
      }
      // RevenueCat retries and out-of-order delivery must never let an older
      // terminal event revoke a newer purchase state.
      if (existing.lastProviderEventAt && providerEventAt <= existing.lastProviderEventAt) {
        return { stale: true };
      }
      // Ignore an out-of-order renewal/initial event that would shorten access.
      const nextExpiry = expiresAt && (!existing.expiresAt || expiresAt > existing.expiresAt)
        ? expiresAt
        : existing.expiresAt;
      const update: any = {
        updatedAt: now,
        lastProviderEventAt: providerEventAt,
        // PRODUCT_CHANGE moves the existing provider subscription in place.
        plan,
        providerSubscriptionId,
        originalTransactionId,
      };

      if (REVENUECAT_ACTIVE_EVENTS.has(type)) {
        update.status = "active";
        update.expiresAt = nextExpiry;
        update.nextBillingDate = nextExpiry;
        update.graceUntil = null;
        update.cancelAtPeriodEnd = false;
        update.cancelledAt = null;
      } else if (REVENUECAT_CANCEL_EVENTS.has(type)) {
        // Cancellation means no renewal; access remains until the verified expiry.
        update.status = existing.expiresAt && existing.expiresAt > now ? "active" : "expired";
        update.cancelAtPeriodEnd = true;
        update.cancelledAt = now;
      } else if (REVENUECAT_BILLING_ISSUE_EVENTS.has(type)) {
        const graceUntil = new Date(now.getTime() + GRACE_PERIOD_DAYS * 86_400_000);
        update.status = "grace_period";
        update.graceUntil = graceUntil;
        if (nextExpiry) update.expiresAt = nextExpiry;
      } else {
        // EXPIRATION / REFUND / REVOCATION
        update.status = type === "REFUND" || type === "REVOCATION" ? "revoked" : "expired";
        update.cancelAtPeriodEnd = false;
        update.cancelledAt = now;
      }
      await tx.update(vendorSubscriptionsTable).set(update).where(eq(vendorSubscriptionsTable.id, existing.id));
    } else if (REVENUECAT_HANDLED_EVENTS.has(type)) {
      const insertActive =
        REVENUECAT_ACTIVE_EVENTS.has(type) ||
        (REVENUECAT_CANCEL_EVENTS.has(type) && !!expiresAt && expiresAt > now);
      await tx.insert(vendorSubscriptionsTable).values({
        userId,
        plan,
        status: insertActive
          ? "active"
          : REVENUECAT_BILLING_ISSUE_EVENTS.has(type)
            ? "grace_period"
            : type === "REFUND" || type === "REVOCATION"
              ? "revoked"
              : "expired",
        startedAt: now,
        expiresAt,
        nextBillingDate: expiresAt,
        graceUntil: REVENUECAT_BILLING_ISSUE_EVENTS.has(type)
          ? new Date(now.getTime() + GRACE_PERIOD_DAYS * 86_400_000)
          : null,
        amountUsd: sandbox ? 0 : planTargetCents(plan) / 100,
        interval: "month",
        billingProvider: "revenuecat",
        source: androidEvent ? "revenuecat_android" : "revenuecat",
        providerSubscriptionId,
        originalTransactionId,
        lastProviderEventAt: providerEventAt,
        cancelledAt:
          REVENUECAT_END_EVENTS.has(type) || REVENUECAT_CANCEL_EVENTS.has(type) ? now : null,
        cancelAtPeriodEnd: REVENUECAT_CANCEL_EVENTS.has(type),
      });
    }

    // Re-read the provider record after the idempotent update and derive access
    // from its verified expiration, never from the webhook's client-visible claim.
    const activeSubscriptions = await tx.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.userId, userId),
        sql`${vendorSubscriptionsTable.status} IN ('active', 'grace_period')`,
        isNotNull(vendorSubscriptionsTable.expiresAt),
      ));
    const active = activeSubscriptions
      .filter((subscription) => {
        if (!subscription.expiresAt || !(subscription.expiresAt > now)) return false;
        if (subscription.status === "grace_period" && subscription.graceUntil && !(subscription.graceUntil > now)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => planRank(b.plan) - planRank(a.plan))[0];
    const hasAccess = !!active;
    await tx.update(usersTable).set({
      // Store canonical plan id (native_* / legacy). Free falls back to legacy "basic".
      subscriptionPlan: hasAccess ? active.plan : "basic",
      subscriptionExpiresAt: hasAccess ? active.expiresAt : null,
      updatedAt: now,
    }).where(eq(usersTable.id, userId));

    if (hasAccess) {
      await tx.update(listingsTable)
        .set({ status: "available" })
        .where(and(eq(listingsTable.sellerId, userId), eq(listingsTable.status, "subscription_hidden")));
    } else {
      // Downgrade: preserve all listings (never delete / auto-hide excess).
      await clearPaidSubscriptionFlags(userId, tx);
    }
    return { hasAccess, plan: active?.plan };
    });
    logger.info({ userId, plan, type, productId }, "RevenueCat subscription webhook synchronized");
    res.json({ ok: true, ...result });
  } catch (err) {
    logger.error({ err, type, productId, userId }, "RevenueCat webhook synchronization failed");
    res.status(500).json({ error: "Webhook processing failed" });
  }
});

// ── GET /api/subscription/my ─────────────────────────────────────────────────
router.get("/subscription/my", requireAuth, async (req: any, res: any) => {
  try {
    const [user] = await db.select({
      id: usersTable.id,
      subscriptionPlan: usersTable.subscriptionPlan,
      subscriptionExpiresAt: usersTable.subscriptionExpiresAt,
    }).from(usersTable).where(eq(usersTable.id, req.userId));

    if (!user) return res.status(404).json({ error: "User not found" });

    const [latest] = await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.userId, req.userId),
        sql`${vendorSubscriptionsTable.status} IN ('active', 'grace_period', 'cancelled')`
      ))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(1);

    const plan = user.subscriptionPlan as string;
    const entitlement = resolveSellerEntitlement(plan, user.subscriptionExpiresAt);
    const legacyConfig = PLAN_CONFIG[plan as SubscriptionPlan];
    const gracePeriodActive = latest?.status === "grace_period";
    const isExpired = user.subscriptionExpiresAt ? new Date(user.subscriptionExpiresAt) < new Date() : false;

    // Sync nextBillingDate from Stripe if we have a live subscription ID
    let nextBillingDate = latest?.nextBillingDate?.toISOString() ?? null;
    if (latest?.stripeSubscriptionId && latest.status === "active" && !nextBillingDate) {
      try {
        const stripe = await getStripeClient();
        const sub = await stripe.subscriptions.retrieve(latest.stripeSubscriptionId);
        const subAny = sub as any;
        nextBillingDate = new Date(subAny.current_period_end * 1000).toISOString();
        await db.update(vendorSubscriptionsTable)
          .set({ nextBillingDate: new Date(subAny.current_period_end * 1000), cancelAtPeriodEnd: sub.cancel_at_period_end, updatedAt: new Date() })
          .where(eq(vendorSubscriptionsTable.id, latest.id));
      } catch { /* non-fatal */ }
    }

    const activeCount = await countActiveMarketListings(req.userId);

    res.set("Cache-Control", "no-store").json({
      sellerSubscriptionsEnabled: sellerSubscriptionsEnabled(),
      plan,
      planName: entitlement.displayName || legacyConfig?.name || plan,
      tier: legacyConfig?.tier ?? entitlement.rank,
      videoEnabled: entitlement.videoEnabled,
      maxListings: entitlement.marketListingLimit,
      featuredBadge: legacyConfig?.featuredBadge ?? false,
      priceUsd: entitlement.targetCents / 100,
      expiresAt: user.subscriptionExpiresAt?.toISOString() ?? null,
      isExpired,
      gracePeriodActive,
      graceUntil: latest?.graceUntil?.toISOString() ?? null,
      nextBillingDate,
      cancelAtPeriodEnd: latest?.cancelAtPeriodEnd ?? false,
      status: latest?.status ?? "none",
      stripeSubscriptionId: latest?.stripeSubscriptionId ?? null,
      billingProvider: latest?.billingProvider ?? null,
      source: latest?.source ?? null,
      activeMarketListings: activeCount,
      professionalModules: entitlement.professionalModules,
      entitlementPlanId: entitlement.planId,
      latestSubscription: latest ?? null,
    });
  } catch (err) {
    logger.error({ err }, "GET /subscription/my error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/subscription/checkout ──────────────────────────────────────────
router.post("/subscription/checkout", requireAuth, async (req: any, res: any) => {
  try {
    const { plan } = req.body as { plan: SubscriptionPlan };
    if (!plan || !PLAN_CONFIG[plan]) return res.status(400).json({ error: "Invalid plan" });
    if (plan === "basic") return res.status(400).json({ error: "Basic plan is free" });

    const config = PLAN_CONFIG[plan];

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    if (!user) return res.status(404).json({ error: "User not found" });

    const stripe = await getStripeClient();

    // Get or create Stripe customer (auto-clears stale test-mode IDs)
    const customerId = await getOrCreateStripeCustomer(stripe, user);

    // Insert pending subscription record
    const [pending] = await db.insert(vendorSubscriptionsTable).values({
      userId: user.id,
      plan,
      status: "pending",
      amountUsd: config.priceUsd,
      stripeCustomerId: customerId,
      billingProvider: "stripe",
      source: "stripe",
    }).returning();

    const { modernCheckoutSessionExtras } = await import("../lib/stripePaymentCapabilities");
    const modern = modernCheckoutSessionExtras({
      customerId,
      allowSaveCard: true,
    });

    const session = await stripe.checkout.sessions.create({
      ...modern,
      mode: "subscription",
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: Math.round(config.priceUsd * 100),
          recurring: { interval: "month" },
          product_data: {
            name: `FLEXA MARKET ${config.name} Plan`,
            description: `$${config.priceUsd}/month · ${config.maxListings ? `Up to ${config.maxListings} listings` : "Unlimited listings"}${config.videoEnabled ? " · Video" : ""}`,
          },
        },
      }],
      metadata: {
        type: "vendor_subscription",
        userId: String(user.id),
        plan,
        subscriptionRecordId: String(pending.id),
      },
      success_url: `${BASE_URL}/subscription?success=1&plan=${plan}&return_app=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${BASE_URL}/subscription?cancelled=1&return_app=1`,
    });

    res.json({ url: session.url });
  } catch (err: any) {
    const stripeCode = err?.code ?? err?.type ?? "unknown";
    const stripeMsg = err?.message ?? "unknown";
    logger.error({ err, stripeCode, stripeMsg }, "POST /subscription/checkout error");
    if (stripeCode === "authentication_required" || stripeCode === "api_key_expired" || err?.message?.includes("No API key")) {
      return res.status(503).json({ error: "Payment service not configured. Contact support." });
    }
    res.status(500).json({ error: `Checkout failed: ${stripeMsg}` });
  }
});

// ── POST /api/subscription/wallet-pay ────────────────────────────────────────
// Pay for a vendor subscription using FM Wallet balance (promo-first hybrid).
router.post("/subscription/wallet-pay", requireAuth, async (req: any, res: any) => {
  try {
    const { plan } = req.body as { plan: SubscriptionPlan };
    if (!plan || !PLAN_CONFIG[plan]) return res.status(400).json({ error: "Plan envalid" });
    if (plan === "basic") return res.status(400).json({ error: "Plan Basic gratis" });

    const config = PLAN_CONFIG[plan];
    // Use DB-overridable price (falls back to PLAN_CONFIG if not set)
    const priceUsd = await getDynamicPlanPrice(plan);
    const userId: number = req.userId;

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (!user) return res.status(404).json({ error: "Itilizatè pa jwenn" });

    // Deduct from wallet (promo first, then real balance)
    const deduction = await deductWalletHybrid(
      userId,
      priceUsd,
      `Abònman ${config.name} — 1 mwa`,
      "vendor_subscription",
      userId,
    );
    if (!deduction.ok) {
      return res.status(402).json({
        error: "Balans pa ase",
        needed: priceUsd,
        promoBalance: deduction.promoBalance,
        realBalance: deduction.realBalance,
      });
    }

    // Calculate expiry (1 month from now)
    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + 1);

    // Insert active subscription record
    await db.insert(vendorSubscriptionsTable).values({
      userId,
      plan,
      status: "active",
      expiresAt,
      amountUsd: priceUsd,
      interval: "month",
    });

    // Update user record
    await db.update(usersTable)
      .set({ subscriptionPlan: plan, subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
      .where(eq(usersTable.id, userId));

    // Unhide any listings hidden by expired subscription
    await db.update(listingsTable)
      .set({ status: "available" })
      .where(and(eq(listingsTable.sellerId, userId), eq(listingsTable.status, "subscription_hidden")));

    logger.info({ userId, plan, expiresAt, promoUsed: deduction.promoUsed, realUsed: deduction.realUsed }, "Subscription activated via FM Wallet");

    // Welcome notification
    try {
      await db.insert(notificationsTable).values({
        userId,
        actorId: userId,
        type: "subscription_welcome",
      });
      void sendPushToUser(userId, {
        title: "🎉 Byenveni nan fanmi FlexaMarket!",
        body: `Plan ${config.name} ou a aktif. Ou ka pibliye jiska ${config.maxListings ?? "ilimite"} pwodwi kounye a!`,
      });
    } catch { /* non-fatal */ }

    res.json({ ok: true, plan, expiresAt });
  } catch (err) {
    logger.error({ err }, "POST /subscription/wallet-pay error");
    res.status(500).json({ error: "Erè entèn" });
  }
});

// ── POST /api/subscription/portal ────────────────────────────────────────────
router.post("/subscription/portal", requireAuth, async (req: any, res: any) => {
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId));
    const stripe = await getStripeClient();
    const customerId = await getOrCreateStripeCustomer(stripe, user);
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      ...(paid(user.subscriptionPlan) && process.env.STRIPE_WEB_PORTAL_CONFIG ? {configuration:process.env.STRIPE_WEB_PORTAL_CONFIG} : {}),
      return_url: `${BASE_URL}/subscription`,
    });
    res.json({ url: session.url });
  } catch (err) {
    logger.error({ err }, "POST /subscription/portal error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/subscription/cancel ────────────────────────────────────────────
// Sets cancel_at_period_end on Stripe. Access continues until expiresAt.
router.post("/subscription/cancel", requireAuth, async (req: any, res: any) => {
  try {
    const [latest] = await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(eq(vendorSubscriptionsTable.userId, req.userId), eq(vendorSubscriptionsTable.status, "active")))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(1);

    if (!latest) return res.status(404).json({ error: "No active subscription" });

    if (latest.stripeSubscriptionId) {
      try {
        const stripe = await getStripeClient();
        await stripe.subscriptions.update(latest.stripeSubscriptionId, { cancel_at_period_end: true });
      } catch (stripeErr) {
        logger.warn({ stripeErr }, "Could not set cancel_at_period_end on Stripe");
      }
    }

    // Keep status=active — user keeps access until period end. Just flag it locally.
    await db.update(vendorSubscriptionsTable)
      .set({ cancelAtPeriodEnd: true, cancelledAt: new Date(), updatedAt: new Date() })
      .where(eq(vendorSubscriptionsTable.id, latest.id));

    res.json({ ok: true, accessUntil: latest.expiresAt?.toISOString() ?? null });
  } catch (err) {
    logger.error({ err }, "POST /subscription/cancel error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/subscription/uncancel ──────────────────────────────────────────
// Reactivates a subscription that was set to cancel at period end.
router.post("/subscription/uncancel", requireAuth, async (req: any, res: any) => {
  try {
    const [latest] = await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(eq(vendorSubscriptionsTable.userId, req.userId), eq(vendorSubscriptionsTable.status, "active")))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(1);

    if (!latest) return res.status(404).json({ error: "No active subscription" });
    if (!latest.cancelAtPeriodEnd) return res.status(400).json({ error: "Subscription is not scheduled for cancellation" });

    if (latest.stripeSubscriptionId) {
      try {
        const stripe = await getStripeClient();
        await stripe.subscriptions.update(latest.stripeSubscriptionId, { cancel_at_period_end: false });
      } catch (stripeErr) {
        logger.warn({ stripeErr }, "Could not reactivate Stripe subscription");
        return res.status(502).json({ error: "Could not reactivate with billing provider" });
      }
    }

    await db.update(vendorSubscriptionsTable)
      .set({ cancelAtPeriodEnd: false, cancelledAt: null, updatedAt: new Date() })
      .where(eq(vendorSubscriptionsTable.id, latest.id));

    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /subscription/uncancel error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /api/subscription/hidden-listings ────────────────────────────────────
// Returns the count and IDs of listings hidden due to expired subscription.
router.get("/subscription/hidden-listings", requireAuth, async (req: any, res: any) => {
  try {
    const hidden = await db.select({ id: listingsTable.id, title: listingsTable.title, createdAt: listingsTable.createdAt })
      .from(listingsTable)
      .where(and(eq(listingsTable.sellerId, req.userId), eq(listingsTable.status, "subscription_hidden")))
      .orderBy(asc(listingsTable.createdAt));
    res.json({ count: hidden.length, listings: hidden });
  } catch (err) {
    logger.error({ err }, "GET /subscription/hidden-listings error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/subscription/wallet-retry ──────────────────────────────────────
// Manual retry: user pays their lapsed wallet subscription immediately.
router.post("/subscription/wallet-retry", requireAuth, async (req: any, res: any) => {
  try {
    const userId: number = req.userId;

    // Find the most recent active wallet subscription (no Stripe ID)
    const [sub] = await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.userId, userId),
        eq(vendorSubscriptionsTable.status, "active"),
        sql`${vendorSubscriptionsTable.stripeSubscriptionId} IS NULL`,
      ))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(1);

    if (!sub) return res.status(404).json({ error: "Okenn abònman aktif FM Wallet jwenn" });

    const config = PLAN_CONFIG[sub.plan as SubscriptionPlan];
    if (!config || config.priceUsd <= 0) return res.status(400).json({ error: "Plan envalid" });

    const deduction = await deductWalletHybrid(
      userId,
      config.priceUsd,
      `Renouvèlman manyèl abònman ${config.name}`,
      "vendor_subscription",
      userId,
    );

    if (!deduction.ok) {
      return res.status(402).json({
        error: "Balans pa ase",
        needed: config.priceUsd,
        promoBalance: deduction.promoBalance,
        realBalance: deduction.realBalance,
      });
    }

    // Extend from now (if already expired) or from current expiresAt (if still active)
    const base = sub.expiresAt && sub.expiresAt > new Date() ? sub.expiresAt : new Date();
    const newExpiry = new Date(base);
    newExpiry.setMonth(newExpiry.getMonth() + 1);

    await db.update(vendorSubscriptionsTable)
      .set({
        expiresAt: newExpiry,
        nextBillingDate: newExpiry,
        walletPaymentAttempts: 0,
        nextWalletRetryAt: null,
        status: "active",
        updatedAt: new Date(),
      })
      .where(eq(vendorSubscriptionsTable.id, sub.id));

    await db.update(usersTable)
      .set({ subscriptionPlan: sub.plan as SubscriptionPlan, subscriptionExpiresAt: newExpiry, updatedAt: new Date() })
      .where(eq(usersTable.id, userId));

    // Unhide any hidden listings
    await db.update(listingsTable)
      .set({ status: "available" })
      .where(and(eq(listingsTable.sellerId, userId), eq(listingsTable.status, "subscription_hidden")));

    logger.info({ userId, plan: sub.plan, newExpiry }, "Wallet subscription manually retried");
    res.json({ ok: true, plan: sub.plan, expiresAt: newExpiry.toISOString() });
  } catch (err) {
    logger.error({ err }, "POST /subscription/wallet-retry error");
    res.status(500).json({ error: "Erè entèn" });
  }
});

// ── Admin: GET /api/admin/subscriptions ──────────────────────────────────────
router.get("/admin/subscriptions", requireSuperAdmin, async (req: any, res: any) => {
  try {
    const rows = await db.select({
      sub: vendorSubscriptionsTable,
      user: { id: usersTable.id, name: usersTable.name, email: usersTable.email, avatar: usersTable.avatar },
    })
      .from(vendorSubscriptionsTable)
      .leftJoin(usersTable, eq(vendorSubscriptionsTable.userId, usersTable.id))
      .orderBy(desc(vendorSubscriptionsTable.createdAt))
      .limit(200);

    res.json(rows);
  } catch (err) {
    logger.error({ err }, "GET /admin/subscriptions error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Admin: POST /api/admin/subscriptions/grant ───────────────────────────────
router.post("/admin/subscriptions/grant", requireSuperAdmin, async (req: any, res: any) => {
  try {
    const { userId, plan, months = 1 } = req.body as { userId: number; plan: SubscriptionPlan; months?: number };
    if (!userId || !plan || !PLAN_CONFIG[plan]) return res.status(400).json({ error: "userId and plan required" });

    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + Number(months));

    await db.insert(vendorSubscriptionsTable).values({
      userId: Number(userId),
      plan,
      status: "active",
      expiresAt,
      amountUsd: 0,
      interval: "month",
    });

    await db.update(usersTable)
      .set({ subscriptionPlan: plan, subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
      .where(eq(usersTable.id, Number(userId)));

    // Unhide any listings that were hidden due to expired subscription
    await db.update(listingsTable)
      .set({ status: "available" })
      .where(and(eq(listingsTable.sellerId, Number(userId)), eq(listingsTable.status, "subscription_hidden")));

    res.json({ ok: true, expiresAt });
  } catch (err) {
    logger.error({ err }, "POST /admin/subscriptions/grant error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Admin: POST /api/admin/subscriptions/revoke ──────────────────────────────
router.post("/admin/subscriptions/revoke", requireSuperAdmin, async (req: any, res: any) => {
  try {
    const { userId } = req.body as { userId: number };
    if (!userId) return res.status(400).json({ error: "userId required" });

    await db.update(usersTable)
      .set({ subscriptionPlan: "basic", subscriptionExpiresAt: null, updatedAt: new Date() })
      .where(eq(usersTable.id, Number(userId)));

    await db.update(vendorSubscriptionsTable)
      .set({ status: "revoked", updatedAt: new Date() })
      .where(and(eq(vendorSubscriptionsTable.userId, Number(userId)), eq(vendorSubscriptionsTable.status, "active")));

    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /admin/subscriptions/revoke error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── POST /api/subscription/checkout/verify ───────────────────────────────────
// Called by the frontend after Stripe redirects back with ?session_id=...
// Idempotent: safe to call multiple times — skips if already activated.
router.post("/subscription/checkout/verify", async (req: any, res: any): Promise<void> => {
  try {
    const { sessionId } = req.body as { sessionId?: string };
    if (!sessionId) { res.status(400).json({ error: "sessionId required" }); return; }

    const stripe = await getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });

    if (session.payment_status !== "paid") {
      res.json({ ok: false, reason: "not_paid" }); return;
    }

    const meta = session.metadata ?? {};
    const userId = meta.userId ? Number(meta.userId) : null;
    const plan = meta.plan as SubscriptionPlan | undefined;
    const recordId = meta.subscriptionRecordId ? Number(meta.subscriptionRecordId) : null;

    if (!userId || !plan || !PLAN_CONFIG[plan]) {
      res.status(400).json({ error: "Missing metadata in session" }); return;
    }

    // Idempotency: check if already activated
    const [existing] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
    if (
      existing?.subscriptionPlan === plan &&
      existing?.subscriptionExpiresAt &&
      existing.subscriptionExpiresAt > new Date()
    ) {
      res.json({ ok: true, alreadyActive: true }); return;
    }

    // Determine expiry from Stripe subscription
    const stripeSubscriptionId = typeof session.subscription === "string"
      ? session.subscription
      : (session.subscription as any)?.id ?? null;

    let expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    if (stripeSubscriptionId) {
      try {
        const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
        expiresAt = new Date((sub as any).current_period_end * 1000);
      } catch { /* fallback already set */ }
    }

    // Activate the pending subscription record
    if (recordId) {
      await db.update(vendorSubscriptionsTable)
        .set({ status: "active", expiresAt, stripeSubscriptionId, startedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(vendorSubscriptionsTable.id, recordId), eq(vendorSubscriptionsTable.status, "pending")));
    }

    // Update user plan
    await db.update(usersTable)
      .set({ subscriptionPlan: plan, subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
      .where(eq(usersTable.id, userId));

    // Unhide any subscription-hidden listings
    await db.update(listingsTable)
      .set({ status: "available" })
      .where(and(eq(listingsTable.sellerId, userId), eq(listingsTable.status, "subscription_hidden")));

    logger.info({ userId, plan, expiresAt, sessionId }, "Subscription auto-activated via checkout verify");
    res.json({ ok: true, plan, expiresAt });
  } catch (err: any) {
    logger.error({ err }, "POST /subscription/checkout/verify error");
    res.status(500).json({ error: "Verify failed" });
  }
});

// ── Admin: POST /api/admin/subscriptions/activate ───────────────────────────
// Manually activates a pending subscription record (e.g. Stripe never confirmed).
router.post("/admin/subscriptions/activate", requireSuperAdmin, async (req: any, res: any) => {
  try {
    const { subscriptionId } = req.body as { subscriptionId: number };
    if (!subscriptionId) return res.status(400).json({ error: "subscriptionId required" });

    const [sub] = await db.select().from(vendorSubscriptionsTable)
      .where(eq(vendorSubscriptionsTable.id, Number(subscriptionId)));
    if (!sub) return res.status(404).json({ error: "Subscription not found" });

    const expiresAt = new Date();
    expiresAt.setMonth(expiresAt.getMonth() + 1);

    await db.update(vendorSubscriptionsTable)
      .set({ status: "active", expiresAt, startedAt: new Date(), updatedAt: new Date() })
      .where(eq(vendorSubscriptionsTable.id, sub.id));

    await db.update(usersTable)
      .set({ subscriptionPlan: sub.plan as SubscriptionPlan, subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
      .where(eq(usersTable.id, sub.userId));

    // Unhide any listings hidden by expired subscription
    await db.update(listingsTable)
      .set({ status: "available" })
      .where(and(eq(listingsTable.sellerId, sub.userId), eq(listingsTable.status, "subscription_hidden")));

    logger.info({ subscriptionId: sub.id, userId: sub.userId, plan: sub.plan, expiresAt }, "Subscription manually activated by admin");
    res.json({ ok: true });
  } catch (err) {
    logger.error({ err }, "POST /admin/subscriptions/activate error");
    res.status(500).json({ error: "Internal server error" });
  }
});

// ── Webhook helper (called from stripeCheckout.ts) ───────────────────────────

export async function handleSubscriptionCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
  const meta = session.metadata ?? {};
  const userId = meta.userId ? Number(meta.userId) : null;
  const plan = meta.plan as SubscriptionPlan | undefined;
  const recordId = meta.subscriptionRecordId ? Number(meta.subscriptionRecordId) : null;

  if (!userId || !plan || !PLAN_CONFIG[plan]) {
    logger.warn({ meta }, "Subscription checkout missing metadata");
    return;
  }

  const stripeSubscriptionId = typeof session.subscription === "string"
    ? session.subscription
    : (session.subscription as any)?.id ?? null;

  let expiresAt: Date | null = null;
  if (stripeSubscriptionId) {
    try {
      const stripe = await getStripeClient();
      const sub = await stripe.subscriptions.retrieve(stripeSubscriptionId);
      expiresAt = new Date((sub as any).current_period_end * 1000);
    } catch {
      expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }
  } else {
    expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  if (recordId) {
    await db.update(vendorSubscriptionsTable)
      .set({ status: "active", expiresAt, stripeSubscriptionId, startedAt: new Date(), updatedAt: new Date() })
      .where(eq(vendorSubscriptionsTable.id, recordId));
  }

  await db.update(usersTable)
    .set({ subscriptionPlan: plan, subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
    .where(eq(usersTable.id, userId));

  // Unhide any previously hidden listings
  await db.update(listingsTable)
    .set({ status: "available" })
    .where(and(eq(listingsTable.sellerId, userId), eq(listingsTable.status, "subscription_hidden")));

  logger.info({ userId, plan, expiresAt, stripeSubscriptionId }, "Vendor subscription activated");

  // Welcome notification
  const config = PLAN_CONFIG[plan];
  try {
    await db.insert(notificationsTable).values({
      userId,
      actorId: userId,
      type: "subscription_welcome",
    });
    void sendPushToUser(userId, {
      title: "🎉 Byenveni nan fanmi FlexaMarket!",
      body: `Plan ${config.name} ou a aktif. Ou ka pibliye jiska ${config.maxListings ?? "ilimite"} pwodwi kounye a!`,
    });
  } catch { /* non-fatal */ }
}

export async function handleSubscriptionInvoicePaid(invoice: Stripe.Invoice): Promise<void> {
  const subId = typeof (invoice as any).subscription === "string" ? (invoice as any).subscription as string : null;
  if (!subId) return;

  const [existing] = await db.select()
    .from(vendorSubscriptionsTable)
    .where(eq(vendorSubscriptionsTable.stripeSubscriptionId, subId))
    .limit(1);

  if (!existing) return;

  try {
    const stripe = await getStripeClient();
    const sub = await stripe.subscriptions.retrieve(subId);
    const newExpiry = new Date((sub as any).current_period_end * 1000);
    // Next billing = 1 month after current period end
    const nextBilling = new Date((sub as any).current_period_end * 1000);

    await db.update(vendorSubscriptionsTable)
      .set({
        expiresAt: newExpiry,
        nextBillingDate: nextBilling,
        cancelAtPeriodEnd: sub.cancel_at_period_end,
        graceUntil: null,           // Clear any grace period on successful payment
        status: "active",
        updatedAt: new Date(),
      })
      .where(eq(vendorSubscriptionsTable.id, existing.id));

    await db.update(usersTable)
      .set({ subscriptionExpiresAt: newExpiry, updatedAt: new Date() })
      .where(eq(usersTable.id, existing.userId));

    const paymentIntentId = typeof (invoice as any).payment_intent === "string"
      ? (invoice as any).payment_intent
      : (invoice as any).payment_intent?.id ?? null;
    const amountUsd = Number((invoice as any).amount_paid ?? 0) / 100;
    if (amountUsd > 0) {
      const [ledger] = await db.select().from(transactionsTable)
        .where(eq(transactionsTable.paymentRef, invoice.id));
      if (ledger) {
        await db.update(transactionsTable).set({
          amount: amountUsd,
          buyerTotal: amountUsd,
          paymentStatus: "completed",
          stripePaymentIntentId: paymentIntentId,
          stripeVerifiedAmountCents: Number((invoice as any).amount_paid ?? 0),
          stripeVerifiedStatus: "paid",
          stripeVerifiedCurrency: String((invoice as any).currency ?? "usd").toUpperCase(),
          stripeVerifiedAt: new Date(),
        }).where(eq(transactionsTable.id, ledger.id));
      } else {
        await db.insert(transactionsTable).values({
          userId: existing.userId,
          type: "vendor_subscription",
          amount: amountUsd,
          buyerTotal: amountUsd,
          currency: String((invoice as any).currency ?? "usd").toUpperCase(),
          paymentMethod: "stripe",
          paymentStatus: "completed",
          paymentRef: invoice.id,
          stripePaymentIntentId: paymentIntentId,
          stripeVerifiedAmountCents: Number((invoice as any).amount_paid ?? 0),
          stripeVerifiedStatus: "paid",
          stripeVerifiedCurrency: String((invoice as any).currency ?? "usd").toUpperCase(),
          stripeVerifiedAt: new Date(),
          description: `Vendor subscription ${existing.plan} Stripe invoice`,
        }).onConflictDoNothing();
      }
    }

    logger.info({ userId: existing.userId, newExpiry }, "Subscription renewed");
  } catch (err) {
    logger.error({ err, subId }, "handleSubscriptionInvoicePaid error");
  }
}

// ── Called when a subscription invoice payment fails ─────────────────────────
export async function handleSubscriptionPaymentFailed(invoice: Stripe.Invoice): Promise<void> {
  const subId = typeof (invoice as any).subscription === "string" ? (invoice as any).subscription as string : null;
  if (!subId) return;

  const [existing] = await db.select()
    .from(vendorSubscriptionsTable)
    .where(eq(vendorSubscriptionsTable.stripeSubscriptionId, subId))
    .limit(1);

  if (!existing) return;

  const graceUntil = new Date(Date.now() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);

  await db.update(vendorSubscriptionsTable)
    .set({ status: "grace_period", graceUntil, updatedAt: new Date() })
    .where(eq(vendorSubscriptionsTable.id, existing.id));

  const paymentIntentId = typeof (invoice as any).payment_intent === "string"
    ? (invoice as any).payment_intent
    : (invoice as any).payment_intent?.id ?? null;
  const amountUsd = Number((invoice as any).amount_due ?? 0) / 100;
  const [ledger] = await db.select().from(transactionsTable)
    .where(eq(transactionsTable.paymentRef, invoice.id));
  if (ledger) {
    await db.update(transactionsTable).set({
      paymentStatus: "failed",
      stripePaymentIntentId: paymentIntentId,
      stripeVerifiedAmountCents: Number((invoice as any).amount_due ?? 0),
      stripeVerifiedStatus: "failed",
      stripeVerifiedCurrency: String((invoice as any).currency ?? "usd").toUpperCase(),
      stripeVerifiedAt: new Date(),
    }).where(eq(transactionsTable.id, ledger.id));
  } else if (amountUsd > 0) {
    await db.insert(transactionsTable).values({
      userId: existing.userId,
      type: "vendor_subscription",
      amount: amountUsd,
      buyerTotal: amountUsd,
      currency: String((invoice as any).currency ?? "usd").toUpperCase(),
      paymentMethod: "stripe",
      paymentStatus: "failed",
      paymentRef: invoice.id,
      stripePaymentIntentId: paymentIntentId,
      stripeVerifiedAmountCents: Number((invoice as any).amount_due ?? 0),
      stripeVerifiedStatus: "failed",
      stripeVerifiedCurrency: String((invoice as any).currency ?? "usd").toUpperCase(),
      stripeVerifiedAt: new Date(),
      description: `Failed vendor subscription ${existing.plan} Stripe invoice`,
    }).onConflictDoNothing();
  }

  // Insert in-app notification — use user's own ID as actorId (system notification)
  try {
    await db.insert(notificationsTable).values({
      userId: existing.userId,
      actorId: existing.userId,
      type: "subscription_payment_failed",
    });
  } catch { /* non-fatal */ }

  logger.warn({ userId: existing.userId, graceUntil }, "Subscription payment failed — grace period started");
}

// ── Called when Stripe subscription metadata updates (cancel_at_period_end etc) ─
export async function handleSubscriptionUpdated(subscription: Stripe.Subscription): Promise<void> {
  const subId = subscription.id;

  const [existing] = await db.select()
    .from(vendorSubscriptionsTable)
    .where(eq(vendorSubscriptionsTable.stripeSubscriptionId, subId))
    .limit(1);

  if (!existing) return;

  const nextBillingDate = new Date((subscription as any).current_period_end * 1000);
  const cancelAtPeriodEnd = subscription.cancel_at_period_end;

  await db.update(vendorSubscriptionsTable)
    .set({ nextBillingDate, cancelAtPeriodEnd, updatedAt: new Date() })
    .where(eq(vendorSubscriptionsTable.id, existing.id));

  logger.info({ userId: existing.userId, nextBillingDate, cancelAtPeriodEnd }, "Subscription updated via webhook");
}

export async function handleSubscriptionDeleted(subscription: Stripe.Subscription): Promise<void> {
  const subId = subscription.id;

  const [existing] = await db.select()
    .from(vendorSubscriptionsTable)
    .where(eq(vendorSubscriptionsTable.stripeSubscriptionId, subId))
    .limit(1);

  if (!existing) return;

  await db.update(vendorSubscriptionsTable)
    .set({ status: "expired", updatedAt: new Date() })
    .where(eq(vendorSubscriptionsTable.id, existing.id));

  await expireUserSubscription(existing.userId);
  logger.info({ userId: existing.userId }, "Subscription expired via Stripe deletion");
}

/** Downgrade flags only — never delete or auto-hide excess Market listings. */
async function clearPaidSubscriptionFlags(userId: number, client: any = db): Promise<void> {
  await client.update(usersTable)
    .set({ subscriptionPlan: "basic", subscriptionExpiresAt: null, updatedAt: new Date() })
    .where(eq(usersTable.id, userId));
  logger.info({ userId }, "User subscription expired: plan cleared; listings preserved");
}

async function enforceListingLimit(userId: number, client: any = db): Promise<void> {
  // Preserve listings and business data on downgrade. Quota blocks new activations only.
  // Excess active listings stay visible; new activations are blocked by Market quota.
  await clearPaidSubscriptionFlags(userId, client);
}

export async function expireUserSubscription(userId: number): Promise<void> {
  await enforceListingLimit(userId);
}

/** Retry interval between wallet payment attempts: 2 days */
const WALLET_RETRY_DAYS = 2;
/** Max wallet payment attempts before subscription is killed */
const WALLET_MAX_ATTEMPTS = 3;

// ── Background job: expire stale subscriptions + grace periods + reminders ───
export async function runSubscriptionExpiryJob(): Promise<void> {
  try {
    const overdue=await db.select({sid:vendorSubscriptionsTable.stripeSubscriptionId}).from(vendorSubscriptionsTable)
      .where(and(eq(vendorSubscriptionsTable.source,"web_v2"),eq(vendorSubscriptionsTable.status,"active"),
        lte(vendorSubscriptionsTable.expiresAt,new Date()))).limit(100)
    for(const row of overdue)if(row.sid)await reconcileWebSubscription(row.sid).catch(err=>logger.error({err},"Web subscription reconciliation failed"))
    // 0. FM-wallet auto-renewal: try to charge wallet for subscriptions that
    //    have no Stripe ID (wallet-paid) and have reached their billing date.
    //    Up to WALLET_MAX_ATTEMPTS retries spaced WALLET_RETRY_DAYS apart.
    //    Both "active" (first attempt) and "grace_period" (retry within grace) are queried.
    const walletDue = !sellerSubscriptionsEnabled() ? [] : await db.select()
      .from(vendorSubscriptionsTable)
      .where(and(
        inArray(vendorSubscriptionsTable.status, ["active", "grace_period"]),
        eq(vendorSubscriptionsTable.billingProvider, "fm_wallet"),
        sql`${vendorSubscriptionsTable.stripeSubscriptionId} IS NULL`,
        isNotNull(vendorSubscriptionsTable.expiresAt),
        // Due if: expiresAt < now AND (no retryAt OR retryAt < now)
        lt(vendorSubscriptionsTable.expiresAt, new Date()),
        or(
          sql`${vendorSubscriptionsTable.nextWalletRetryAt} IS NULL`,
          lt(vendorSubscriptionsTable.nextWalletRetryAt, new Date()),
        ),
        lt(vendorSubscriptionsTable.walletPaymentAttempts, WALLET_MAX_ATTEMPTS),
      ));

    for (const sub of walletDue) {
      const config = PLAN_CONFIG[sub.plan as SubscriptionPlan];
      if (!config || config.priceUsd <= 0) continue;

      const attempt = (sub.walletPaymentAttempts ?? 0) + 1;
      let renewed = false;

      try {
        const result = await deductWalletHybrid(
          sub.userId,
          config.priceUsd,
          `Renouvèlman abònman ${config.name} — mwa`,
          "vendor_subscription",
          sub.userId,
        );
        renewed = result.ok;
      } catch { /* non-fatal */ }

      if (renewed) {
        // Extend subscription by 1 month
        const newExpiry = new Date(sub.expiresAt ?? new Date());
        newExpiry.setMonth(newExpiry.getMonth() + 1);
        await db.update(vendorSubscriptionsTable)
          .set({
            expiresAt: newExpiry,
            nextBillingDate: newExpiry,
            walletPaymentAttempts: 0,
            nextWalletRetryAt: null,
            status: "active",
            updatedAt: new Date(),
          })
          .where(eq(vendorSubscriptionsTable.id, sub.id));
        await db.update(usersTable)
          .set({ subscriptionExpiresAt: newExpiry, updatedAt: new Date() })
          .where(eq(usersTable.id, sub.userId));
        // Unhide any previously hidden listings
        await db.update(listingsTable)
          .set({ status: "available" })
          .where(and(eq(listingsTable.sellerId, sub.userId), eq(listingsTable.status, "subscription_hidden")));
        // Remind user of renewal
        try {
          await db.insert(notificationsTable).values({
            userId: sub.userId, actorId: sub.userId, type: "subscription_billing_reminder",
          });
        } catch { /* non-fatal */ }
        logger.info({ userId: sub.userId, plan: sub.plan, newExpiry }, "Wallet subscription auto-renewed");
      } else {
        // Payment failed — schedule retry or expire
        if (attempt >= WALLET_MAX_ATTEMPTS) {
          // Final attempt failed → hard expire, remove from VIP
          await db.update(vendorSubscriptionsTable)
            .set({ status: "expired", walletPaymentAttempts: attempt, graceUntil: null, updatedAt: new Date() })
            .where(eq(vendorSubscriptionsTable.id, sub.id));
          await expireUserSubscription(sub.userId);
          try {
            await db.insert(notificationsTable).values({
              userId: sub.userId, actorId: sub.userId, type: "subscription_grace_expired",
            });
          } catch { /* non-fatal */ }
          logger.warn({ userId: sub.userId, attempt }, "Wallet subscription expired after max attempts");
        } else {
          // First failure: enter grace_period with 5-day hard deadline
          // Subsequent failures within grace: just reschedule retry
          const retryAt = new Date(Date.now() + WALLET_RETRY_DAYS * 24 * 60 * 60 * 1000);
          if (sub.status === "active") {
            // Transition into grace_period — user keeps VIP access for GRACE_PERIOD_DAYS
            const graceUntil = new Date((sub.expiresAt ?? new Date()).getTime() + GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000);
            await db.update(vendorSubscriptionsTable)
              .set({ status: "grace_period", graceUntil, walletPaymentAttempts: attempt, nextWalletRetryAt: retryAt, updatedAt: new Date() })
              .where(eq(vendorSubscriptionsTable.id, sub.id));
            logger.warn({ userId: sub.userId, attempt, graceUntil, retryAt }, "Wallet subscription payment failed — entered 5-day grace period");
          } else {
            // Already in grace_period — just reschedule retry
            await db.update(vendorSubscriptionsTable)
              .set({ walletPaymentAttempts: attempt, nextWalletRetryAt: retryAt, updatedAt: new Date() })
              .where(eq(vendorSubscriptionsTable.id, sub.id));
            logger.warn({ userId: sub.userId, attempt, retryAt }, "Wallet subscription payment failed in grace period — retry scheduled");
          }
          try {
            await db.insert(notificationsTable).values({
              userId: sub.userId, actorId: sub.userId, type: "subscription_payment_failed",
            });
          } catch { /* non-fatal */ }
        }
      }
    }
    if (walletDue.length > 0) logger.info({ count: walletDue.length }, "Subscription expiry job: wallet renewals processed");

    // 1. Expire active subscriptions that have passed their expiresAt date
    //    (Stripe-billed or wallet subs that exhausted retries above)
    const expired = await db.select({ userId: vendorSubscriptionsTable.userId, id: vendorSubscriptionsTable.id })
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.status, "active"),
        isNotNull(vendorSubscriptionsTable.expiresAt),
        lt(vendorSubscriptionsTable.expiresAt, new Date()),
        sql`${vendorSubscriptionsTable.source} <> 'web_v2'`,
        // Without wallet renewals, expire due wallet plans instead of billing them later.
        or(
          !sellerSubscriptionsEnabled() ? eq(vendorSubscriptionsTable.billingProvider, "fm_wallet") : undefined,
          isNotNull(vendorSubscriptionsTable.stripeSubscriptionId),
          sql`(${vendorSubscriptionsTable.walletPaymentAttempts} >= ${WALLET_MAX_ATTEMPTS})`,
        ),
      ));

    for (const row of expired) {
      await db.update(vendorSubscriptionsTable)
        .set({ status: "expired", updatedAt: new Date() })
        .where(eq(vendorSubscriptionsTable.id, row.id));
      await expireUserSubscription(row.userId);
    }
    if (expired.length > 0) logger.info({ count: expired.length }, "Subscription expiry job: expired active");

    // 2. Expire grace periods that have run out → downgrade & notify
    const graceExpired = await db.select({
      userId: vendorSubscriptionsTable.userId,
      id: vendorSubscriptionsTable.id,
    })
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.status, "grace_period"),
        isNotNull(vendorSubscriptionsTable.graceUntil),
        lt(vendorSubscriptionsTable.graceUntil, new Date())
      ));

    for (const row of graceExpired) {
      await db.update(vendorSubscriptionsTable)
        .set({ status: "expired", graceUntil: null, updatedAt: new Date() })
        .where(eq(vendorSubscriptionsTable.id, row.id));
      await expireUserSubscription(row.userId);
      try {
        await db.insert(notificationsTable).values({
          userId: row.userId,
          actorId: row.userId,
          type: "subscription_grace_expired",
        });
      } catch { /* non-fatal */ }
    }
    if (graceExpired.length > 0) logger.info({ count: graceExpired.length }, "Subscription expiry job: grace periods expired");

    // 3. Pre-billing reminders: notify users 3 days before next billing
    const in3Days = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const in4Days = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
    const upcomingBilling = await db.select({
      userId: vendorSubscriptionsTable.userId,
      id: vendorSubscriptionsTable.id,
      nextBillingDate: vendorSubscriptionsTable.nextBillingDate,
    })
      .from(vendorSubscriptionsTable)
      .where(and(
        eq(vendorSubscriptionsTable.status, "active"),
        eq(vendorSubscriptionsTable.cancelAtPeriodEnd, false),
        sellerSubscriptionsEnabled() ? undefined : sql`${vendorSubscriptionsTable.billingProvider} <> 'fm_wallet'`,
        isNotNull(vendorSubscriptionsTable.nextBillingDate),
        gte(vendorSubscriptionsTable.nextBillingDate, in3Days),
        lte(vendorSubscriptionsTable.nextBillingDate, in4Days)
      ));

    for (const row of upcomingBilling) {
      try {
        await db.insert(notificationsTable).values({
          userId: row.userId,
          actorId: row.userId,
          type: "subscription_billing_reminder",
        });
      } catch { /* non-fatal */ }
    }
    if (upcomingBilling.length > 0) logger.info({ count: upcomingBilling.length }, "Subscription expiry job: billing reminders sent");

  } catch (err) {
    logger.error({ err }, "Subscription expiry job failed");
  }
}

export default router;
