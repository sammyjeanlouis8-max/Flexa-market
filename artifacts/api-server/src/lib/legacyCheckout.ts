import { createHash } from "node:crypto";
import type { RequestHandler, Response } from "express";
import { pool } from "@workspace/db";
import { iso, check, MarketError } from "./marketFulfillment";
import { requireSupportedStripeSellerCountry } from "./usSellerPayoutPolicy";
import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";

const routes = new Map([
  ["/stripe/checkout", "checkout"],
  ["/stripe/payment-intent", "intent"],
  ["/listings/:id/purchase", "purchase"],
  ["/cart/checkout", "cart"],
  ["/bnpl/checkout", "bnpl"],
]);
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const clean = (v: unknown) =>
  typeof v === "string" ? v.trim().toUpperCase() : "";
const positive = (v: unknown) => {
  if (typeof v === "string" && /^[1-9]\d*$/.test(v)) v = Number(v);
  check(
    typeof v === "number" &&
      Number.isSafeInteger(v) &&
      v > 0 &&
      v <= 2147483647,
    "INVALID_INPUT",
  );
  return v;
};
type Line = {
  id: number;
  qty: number;
  seller: number;
  price: number;
  approval: string;
  revision: string;
  fee: number;
};
type Review = {
  buyer: number;
  route: string;
  lines: Line[];
  attempt: string;
  method: string;
};
function deny(res: Response, code: string) {
  res
    .status(code === "INVALID_INPUT" ? 400 : 409)
    .json({
      code,
      error:
        code === "CHECKOUT_IN_PROGRESS"
          ? "Check your orders before retrying this purchase."
          : "Review fulfillment and taxes in the latest checkout before paying.",
      reviewPath: "/fulfillment",
    });
}
// Called after authentication on the actual handler, never an unscoped URL
// prefix. Legacy clients cannot display added tax or consent to a new method.
export const legacyCheckoutGate: RequestHandler = async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  const route = routes.get(req.route?.path);
  if (!route) {
    deny(res, "FULFILLMENT_REQUIRED");
    return;
  }
  if (!req.userId) {
    res.sendStatus(401);
    return;
  }
  try {
    const buyer = req.userId;
    const b = req.body ?? {};
    const cart = route === "cart";
    const rail = cart
      ? (b.paymentMethod ?? "wallet")
      : route === "purchase"
        ? b.paymentMethod
        : route === "bnpl"
          ? b.bnplMethod
          : "stripe";
    if (rail === "wallet" && isStoreNativeApp(req.get("user-agent"))) {
      res
        .status(403)
        .json({
          code: "NATIVE_WALLET_CHECKOUT_DISABLED",
          error: "Use card checkout for physical products.",
        });
      return;
    }
    if (route === "bnpl")
      check(
        ["affirm", "klarna", "afterpay_clearpay"].includes(rail),
        "BNPL_METHOD_REQUIRED",
      );
    if (route === "purchase")
      check(
        ["wallet", "usdt", "natcash", "moncash"].includes(rail),
        "USE_STRIPE_CHECKOUT",
      );
    if (cart) check(rail === "wallet", "INVALID_INPUT");
    const method =
      b.deliveryMethod ?? (b.deliveryType === "pickup" ? "pickup" : null);
    check(
      ["pickup", "motorcycle", "car"].includes(method) &&
        !b.unattended &&
        !b.buyerProposedDeliveryFee &&
        (!b.deliveryType ||
          b.deliveryType === (method === "pickup" ? "pickup" : "delivery")),
      "FULFILLMENT_REQUIRED",
    );
    if (method !== "pickup")
      check(clean(b.shippingStreet ?? b.shipping?.street), "ADDRESS_REQUIRED");
    if (b.deliveryFeeUsd != null)
      check(
        typeof b.deliveryFeeUsd === "number" &&
          Number.isFinite(b.deliveryFeeUsd) &&
          b.deliveryFeeUsd >= 0,
        "INVALID_INPUT",
      );
    const raw = cart
      ? b.items
      : [
          {
            listingId: route === "purchase" ? req.params.id : b.listingId,
            quantity: b.quantity,
          },
        ];
    check(
      Array.isArray(raw) && raw.length > 0 && raw.length <= 40,
      "INVALID_INPUT",
    );
    const items = raw.map((x) => ({
      id: positive(x?.listingId),
      qty: positive(x?.quantity ?? 1),
    }));
    check(
      new Set(items.map((i) => i.id)).size === items.length &&
        items.every(
          (i) =>
            i.qty <= 999 &&
            (!["purchase", "bnpl"].includes(route) || i.qty === 1),
        ),
      "INVALID_INPUT",
    );
    const ship = route === "purchase" ? b.shipping : null;
    const destination = ship?.country ?? b.shippingCountry;
    check(destination == null || typeof destination === "string", "COUNTRY");
    const country = iso(destination);
    const city = clean(ship?.city ?? b.shippingCity),
      region = clean(ship?.region ?? b.shippingRegion);
    const lines: Line[] = [];
    for (const item of items) {
      const { rows } = await pool.query(
        `SELECT a.*,a.xmin::text AS revision,l.country AS market,l.city AS origin_city,
 s.country AS origin,b.country AS destination, coalesce(l.stock_quantity,1) AS stock
 FROM market_legacy_approvals a JOIN listings l ON l.id=a.listing_id AND l.seller_id=a.seller
 JOIN users b ON b.id=$1 JOIN users s ON s.id=a.seller
 WHERE a.listing_id=$2 AND a.route=$3 AND a.rail=$4 AND a.method=$5 AND a.enabled
 AND a.expires_at>now() AND a.approved_by<>$1 AND a.seller<>$1 AND NOT s.is_banned AND NOT b.is_banned
 AND l.currency='USD' AND l.status='available' AND l.moderation_status='approved'
 AND coalesce(l.subcategory_id,l.category_id)=a.category AND round(l.price::numeric*100)=a.price_minor
 AND NOT EXISTS(SELECT 1 FROM market_seller_terms t WHERE t.seller=a.seller)`,
        [buyer, item.id, route, rail, method],
      );
      const candidates = rows.filter((r) =>
        method === "pickup"
          ? clean(r.origin_city) === clean(r.city)
          : clean(r.city) === city && clean(r.region) === region,
      );
      check(candidates.length === 1, "LEGACY_REVIEW_REQUIRED");
      const r = candidates[0];
      check(
        r.country === iso(r.market) &&
          r.country === iso(r.origin) &&
          r.country === iso(r.destination) &&
          (!country || country === r.country),
        "COUNTRY",
      );
      check(item.qty <= r.stock, "OUT_OF_STOCK");
      if (route === "checkout" || route === "intent" || route === "bnpl") {
        try {
          await requireSupportedStripeSellerCountry(r.market);
        } catch {
          throw new MarketError("STRIPE_COUNTRY_UNSUPPORTED");
        }
      }
      if (b.deliveryPickupCity)
        check(clean(b.deliveryPickupCity) === clean(r.origin_city), "AREA");
      if (!cart)
        check(
          Math.round(Number(b.deliveryFeeUsd ?? 0) * 100) === r.delivery_minor,
          "QUOTE_CHANGED",
        );
      lines.push({
        ...item,
        seller: r.seller,
        price: r.price_minor,
        approval: r.id,
        revision: r.revision,
        fee: r.delivery_minor,
      });
    }
    // Older clients may omit an attempt identifier. Never use changed addresses
    // or a different fallback endpoint to turn an unresolved charge into a new one.
    const supplied =
      b.checkoutAttemptId ?? req.get("Idempotency-Key") ?? b.paymentRef;
    check(
      supplied == null ||
        (typeof supplied === "string" &&
          supplied.trim() &&
          supplied.length <= 256),
      "INVALID_INPUT",
    );
    const attempt = hash([
      buyer,
      supplied ?? "legacy",
      items.map((i) => i.id).sort((a, b) => a - b),
    ]);
    res.locals.legacy = {
      buyer,
      route,
      lines,
      attempt,
      method,
    } satisfies Review;
    if (!cart) b.deliveryFeeUsd = lines[0].fee / 100;
    if (!b.deliveryMethod) b.deliveryMethod = method;
    if (route === "purchase" && method === "pickup") b.deliveryType = "pickup";
  } catch (e) {
    if (e instanceof MarketError) deny(res, e.message);
    else res.status(503).json({ error: "Checkout verification unavailable" });
    return;
  }
  next();
};

export async function claimLegacy(
  res: Response,
  charges: {
    id: number;
    seller: number;
    price: number;
    fee: number;
    amount: number;
  }[],
  params: unknown,
) {
  const review: Review = res.locals.legacy;
  const { buyer, route, lines, attempt } = review;
  const fingerprint = hash([route, lines, charges, params]);
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    for (const seller of [...new Set(lines.map((i) => i.seller))].sort(
      (a, b) => a - b,
    ))
      await c.query("SELECT pg_advisory_xact_lock($1,$2)", [buyer, seller]);
    check(charges.length === lines.length, "QUOTE_CHANGED");
    for (const l of lines) {
      const charge = charges.find((i) => i.id === l.id);
      check(
        charge &&
          charge.seller === l.seller &&
          Math.round(charge.price * 100) === l.price &&
          charge.fee === l.fee &&
          Number.isSafeInteger(charge.amount) &&
          charge.amount > 0,
        "QUOTE_CHANGED",
      );
      const match = await c.query(
        `SELECT id FROM market_legacy_approvals WHERE id=$1 AND enabled AND expires_at>now() AND xmin::text=$3
 AND NOT EXISTS(SELECT 1 FROM market_seller_terms WHERE seller=$2) FOR SHARE`,
        [l.approval, l.seller, l.revision],
      );
      check(match.rowCount, "LEGACY_REVIEW_REQUIRED");
      const direct = await c.query(
        `SELECT 1 FROM market_fulfillments f,jsonb_array_elements(f.snapshot->'items') i
 WHERE buyer=$1 AND seller=$2 AND payment='pending' AND checkout_started IS NOT NULL AND (i->>'id')::int=$3`,
        [buyer, l.seller, l.id],
      );
      check(!direct.rowCount, "CHECKOUT_IN_PROGRESS");
      const previous = await c.query(
        `SELECT a.*,t.payment_status FROM market_legacy_attempts a LEFT JOIN transactions t ON a.transaction_id=t.id
 WHERE a.buyer=$1 AND a.listing_id=$2 AND a.voided_at IS NULL AND (attempt=$3 OR a.transaction_id IS NULL OR t.payment_status IN ('pending','pending_review','processing'))`,
        [buyer, l.id, attempt],
      );
      if (previous.rows.length) {
        const r = previous.rows[0];
        check(
          previous.rows.length === 1 &&
            ["checkout", "intent", "bnpl"].includes(route) &&
            r.attempt === attempt &&
            r.fingerprint === fingerprint &&
            (!r.transaction_id || r.payment_status === "pending") &&
            Date.now() - r.created_at.getTime() < 23 * 3600000,
          "CHECKOUT_IN_PROGRESS",
        );
      } else {
        const pending = await c.query(
          `SELECT 1 FROM transactions WHERE user_id=$1 AND listing_id=$2 AND type='purchase' AND payment_status IN ('pending','pending_review','processing') LIMIT 1`,
          [buyer, l.id],
        );
        check(!pending.rowCount, "CHECKOUT_IN_PROGRESS");
        await c.query(
          `INSERT INTO market_legacy_attempts(buyer,listing_id,attempt,fingerprint,approval,amount_minor)
 VALUES($1,$2,$3,$4,$5,$6)`,
          [buyer, l.id, attempt, fingerprint, l.approval, charge.amount],
        );
      }
    }
    await c.query("COMMIT");
    return true;
  } catch (e) {
    await c.query("ROLLBACK");
    if (!(e instanceof MarketError)) throw e;
    deny(res, e.message);
    return false;
  } finally {
    c.release();
  }
}
export async function finishLegacy(
  res: Response,
  listing: number,
  order: number,
) {
  const { buyer, attempt }: Review = res.locals.legacy;
  const result = await pool.query(
    `UPDATE market_legacy_attempts SET transaction_id=$4
 WHERE buyer=$1 AND listing_id=$2 AND attempt=$3 AND voided_at IS NULL AND (transaction_id IS NULL OR transaction_id=$4)`,
    [buyer, listing, attempt, order],
  );
  check(result.rowCount, "CHECKOUT_IN_PROGRESS");
}

// Only for known local rollbacks or a declined debit. Ambiguous provider
// outcomes must retain their claim until reconciliation.
export async function voidLocalClaim(res: Response) {
  const { buyer, attempt, route }: Review = res.locals.legacy;
  check(route === "cart" || route === "purchase", "INVALID_ROUTE");
  await pool.query(
    "UPDATE market_legacy_attempts SET voided_at=now() WHERE buyer=$1 AND attempt=$2 AND transaction_id IS NULL AND voided_at IS NULL",
    [buyer, attempt],
  );
}
