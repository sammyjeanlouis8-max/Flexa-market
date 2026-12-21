import { drizzle } from "drizzle-orm/node-postgres";
import { userHasVerifiedIdentity } from "./userIdentityEligibility";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import type Stripe from "stripe";
import {
  check,
  fulfill,
  iso,
  termsSchema,
  type Selection,
} from "./marketFulfillment";
import { configuration, calculateTax, directCheckoutEnabled } from "./marketTax";
import { quoteStripeMarketplacePurchase } from "./commission";
import { requireSupportedStripeSellerCountry } from "./usSellerPayoutPolicy";
import { deriveStripeConnectStatus } from "./stripeConnectStatus";
import { hasContactOnlyListing } from "./contactOnlyCheckout";
import { getStripeClient } from "./stripeClient";
import { proofReady } from "./marketProof";

const connect = () => pool.connect();
export type Client = Awaited<ReturnType<typeof connect>>;
// Reuse the order connection so identity reads cannot exhaust the pool
// while concurrent requests hold row locks.
export async function requirePersonalIdentity(seller: number, c?: Client) {
  const identity = await userHasVerifiedIdentity(
    seller,
    c ? drizzle(c) : undefined,
  );
  check(identity.ok, "IDENTITY_REQUIRED");
  return identity.source;
}
export async function atomic<T>(work: (c: Client) => Promise<T>) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await work(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function audit(
  c: Client,
  id: string | null,
  actor: number | null,
  action: string,
  detail: object = {},
) {
  await c.query(
    "INSERT INTO market_fulfillment_audit(order_id,actor,action,detail) VALUES($1,$2,$3,$4)",
    [id, actor, action, detail],
  );
}
export async function notify(
  c: Client,
  id: string,
  recipient: number,
  actor: number,
  status: string,
) {
  await c.query(
    "INSERT INTO notifications(user_id,actor_id,type,message) VALUES($1,$2,'market_fulfillment',$3)",
    [recipient, actor, "Flexa Market · " + id.slice(0, 8) + " · " + status],
  );
}
export async function sellerTerms(
  buyer: number,
  seller: number,
  client: Client | typeof pool = pool,
) {
  const {
    rows: [row],
  } = await client.query(
    `SELECT t.*,s.stripe_account_id AS account,s.country AS origin,b.country AS destination
 FROM market_seller_terms t JOIN users s ON s.id=t.seller JOIN users b ON b.id=$1
 WHERE t.seller=$2 AND NOT s.is_banned AND NOT b.is_banned`,
    [buyer, seller],
  );
  check(
    row &&
      seller !== buyer &&
      row.country === iso(row.origin) &&
      row.country === iso(row.destination),
    "COUNTRY",
  );
  return { ...row, terms: termsSchema.parse(row.terms) };
}
async function jurisdiction(
  country: string,
  region: string,
  account: string,
  client: Client | typeof pool = pool,
) {
  const {
    rows: [j],
  } = await client.query(
    "SELECT * FROM market_jurisdictions WHERE country=$1 AND region=$2",
    [country, region],
  );
  check(j?.enabled && account, "TAX_UNVERIFIED");
  const { approval, errors } = configuration(j, account);
  check(!errors.length && approval, "TAX_UNVERIFIED");
  return { approval, pricing: j.pricing };
}
async function ready(account: string, country: string, seller: number) {
  const code = await requireSupportedStripeSellerCountry(country);
  const stripe = await getStripeClient("connect");
  const acct = await stripe.accounts.retrieve(account);
  check(
    acct.country === code &&
      acct.metadata?.flexaUserId === String(seller) &&
      acct.charges_enabled &&
      acct.capabilities?.card_payments === "active" &&
      deriveStripeConnectStatus(acct) === "active",
    "ACCOUNT_UNVERIFIED",
  );
  return stripe;
}
export async function makeQuote(
  buyer: number,
  s: Selection,
  requestKey: string,
) {
  check(directCheckoutEnabled(), "DIRECT_CHECKOUT_DISABLED");
  if (s.method === "personal") await requirePersonalIdentity(s.seller);
  const existing = await pool.query(
    "SELECT * FROM market_fulfillments WHERE buyer=$1 AND request_key=$2 AND snapshot->'selection'=$3::jsonb",
    [buyer, requestKey, s],
  );
  if (existing.rows.length) {
    check(
      existing.rows[0].payment === "pending" &&
        Date.now() - existing.rows[0].created_at.getTime() < 900000,
      "QUOTE_EXPIRED",
    );
    return existing.rows[0];
  }
  const { terms, revision, account, country } = await sellerTerms(
    buyer,
    s.seller,
  );
  check(terms.currency === "USD", "CURRENCY");
  const { rows } = await pool.query(
    "SELECT * FROM listings WHERE id=ANY($1::int[]) ORDER BY id",
    [s.items.map((i) => i.id)],
  );
  check(
    rows.length === s.items.length &&
      !(await hasContactOnlyListing(
        rows.map((l) => ({
          categoryId: l.category_id,
          subcategoryId: l.subcategory_id,
        })),
      )),
    "LISTING",
  );
  const items = rows.map((l) => {
    const qty = s.items.find((i) => i.id === l.id)!.qty;
    check(
      l.seller_id === s.seller &&
        iso(l.country) === country &&
        l.currency === "USD" &&
        l.status === "available" &&
        l.moderation_status === "approved" &&
        (l.stock_quantity ?? 1) >= qty &&
        l.price > 0,
      "LISTING",
    );
    const amount = Math.round(Number(l.price) * 100) * qty;
    check(Number.isSafeInteger(amount) && amount > 0, "PRICE");
    return {
      id: l.id,
      qty,
      amount,
      category: l.subcategory_id ?? l.category_id,
      title: l.title,
    };
  });
  const subtotal = items.reduce((sum, i) => sum + i.amount, 0);
  check(subtotal < 100000000, "PRICE");
  const destination = s.method === "pickup" ? terms.location : s.destination;
  check(destination?.country === country, "COUNTRY");
  const { approval, pricing } = await jurisdiction(
    country,
    destination.region,
    account,
  );
  check(approval.methods.includes(s.method), "UNAVAILABLE");
  const { delivery, location } = fulfill(
    terms,
    s,
    subtotal,
    proofReady() &&
      items.every((i) => approval.products[String(i.category)]?.unattended),
  );
  const fees = await quoteStripeMarketplacePurchase(
    { sellerId: s.seller, price: subtotal / 100 },
    delivery / 100,
  );
  const buyerFee = Math.round((fees.buyerFeeAmount ?? 0) * 100),
    commission = Math.round(fees.commissionAmount * 100);
  const stripe = await ready(account, country, s.seller);
  const tax = await calculateTax(
    stripe,
    approval,
    location,
    pricing,
    items,
    buyerFee,
    delivery,
  );
  check(tax.total > commission + buyerFee, "PRICE");
  const snapshot = {
    selection: s,
    items,
    terms,
    revision,
    policy: approval.revision,
    taxCodes: items.map((i) => approval.products[String(i.category)]!.code),
    location,
    subtotal,
    delivery,
    buyerFee,
    commission,
    rate: fees.rate,
    pricing,
  };
  const result = await pool.query(
    `INSERT INTO market_fulfillments(id,buyer,seller,country,region,currency,method,snapshot,account,request_key,tax_calculation,total_minor,tax_minor)
 VALUES($1,$2,$3,$4,$5,'USD',$6,$7,$8,$9,$10,$11,$12)
 ON CONFLICT(buyer,request_key) DO NOTHING RETURNING *`,
    [
      randomUUID(),
      buyer,
      s.seller,
      country,
      location.region,
      s.method,
      snapshot,
      account,
      requestKey,
      tax.id,
      tax.total,
      tax.tax,
    ],
  );
  check(result.rows.length, "DUPLICATE");
  return result.rows[0];
}

// Reserve inventory before contacting Checkout. A network timeout leaves the
// reservation intact and retries reuse the same provider key and parameters.
export async function startPayment(buyer: number, id: string) {
  check(directCheckoutEnabled(), "DIRECT_CHECKOUT_DISABLED");
  const origin = process.env.FRONTEND_URL;
  check(
    origin && /^https:\/\/[a-z0-9.-]+$/i.test(origin),
    "SERVER_CONFIGURATION",
  );
  const row = await atomic(async (c) => {
    const {
      rows: [r],
    } = await c.query(
      "SELECT * FROM market_fulfillments WHERE id=$1 AND buyer=$2 FOR UPDATE",
      [id, buyer],
    );
    check(
      r?.payment === "pending" &&
        r.status === "pending_payment" &&
        Date.now() - r.created_at.getTime() < 15 * 60000,
      "QUOTE_EXPIRED",
    );
    const t = await sellerTerms(buyer, r.seller, c);
    if (r.method === "personal") await requirePersonalIdentity(r.seller, c);
    const { approval } = await jurisdiction(r.country, r.region, r.account, c);
    check(
      t.revision === r.snapshot.revision &&
        t.account === r.account &&
        approval.revision === r.snapshot.policy &&
        approval.methods.includes(r.method) &&
        r.snapshot.items.every(
          (i: { id: number; category: number }, index: number) => {
            const product = approval.products[String(i.category)];
            return (
              product?.listings.includes(i.id) &&
              r.snapshot.taxCodes[index] === product.code &&
              (!r.snapshot.selection.unattended ||
                (product.unattended && proofReady()))
            );
          },
        ),
      "STALE",
    );
    const stripe = await ready(r.account, r.country, r.seller);
    if (!r.checkout_started) {
      // Lock every listing in deterministic order and reject any overlapping
      // unpaid Checkout session even when a second device uses a new quote.
      await c.query("SELECT pg_advisory_xact_lock($1,$2)", [buyer, r.seller]);
      const legacy = await c.query(
        `SELECT 1 FROM market_legacy_attempts a LEFT JOIN transactions t ON a.transaction_id=t.id
         WHERE a.buyer=$1 AND a.voided_at IS NULL AND a.listing_id=ANY($2::int[]) AND
         (a.transaction_id IS NULL OR t.payment_status IN ('pending','pending_review','processing')) LIMIT 1`,
        [buyer, r.snapshot.items.map((i: { id: number }) => i.id)],
      );
      check(!legacy.rowCount, "DUPLICATE");
      const open = await c.query(
        `SELECT 1 FROM market_fulfillments f,
        jsonb_array_elements(f.snapshot->'items') item WHERE f.buyer=$1 AND f.seller=$2
        AND f.payment='pending' AND f.checkout_started IS NOT NULL AND (item->>'id')::integer=ANY($3::integer[]) LIMIT 1`,
        [buyer, r.seller, r.snapshot.items.map((i: { id: number }) => i.id)],
      );
      check(!open.rowCount, "DUPLICATE");
      for (const i of r.snapshot.items) {
        const result = await c.query(
          `UPDATE listings SET stock_quantity=coalesce(stock_quantity,1)-$2
 WHERE id=$1 AND seller_id=$3 AND status='available' AND moderation_status='approved'
 AND coalesce(stock_quantity,1)>=$2 AND currency='USD' AND round(price::numeric*100)*$2=$4
 AND coalesce(subcategory_id,category_id)=$5 AND country=$6`,
          [i.id, i.qty, r.seller, i.amount, i.category, t.origin],
        );
        check(result.rowCount, "STALE");
      }
      await c.query(
        "UPDATE market_fulfillments SET checkout_started=now() WHERE id=$1",
        [id],
      );
      await audit(c, id, buyer, "reserved");
    }
    return { ...r, stripe };
  });
  const stripe: Stripe = row.stripe;
  const metadata = { marketOrder: id };
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      metadata,
      expires_at: Math.floor(row.created_at.getTime() / 1000) + 3300,
      success_url: origin + "/fulfillment",
      cancel_url: origin + "/fulfillment",
      payment_intent_data: {
        metadata,
        application_fee_amount: row.snapshot.commission + row.snapshot.buyerFee,
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: row.total_minor,
            product_data: { name: "Flexa Market · " + id.slice(0, 8) },
          },
        },
      ],
    },
    { stripeAccount: row.account, idempotencyKey: "market-direct-" + id },
  );
  const result = await pool.query(
    "UPDATE market_fulfillments SET session_id=$2 WHERE id=$1 AND payment='pending' AND (session_id IS NULL OR session_id=$2)",
    [id, session.id],
  );
  check(result.rowCount && session.url, "STALE");
  return session.url;
}

async function postBalance(
  c: Client,
  account: string,
  charge: Stripe.Charge,
  balance: Stripe.BalanceTransaction,
) {
  const intent =
    typeof charge.payment_intent === "string"
      ? charge.payment_intent
      : charge.payment_intent?.id;
  const source =
    typeof balance.source === "string" ? balance.source : balance.source?.id;
  check(
    intent &&
      source === charge.id &&
      balance.amount - balance.fee === balance.net,
    "MISMATCH",
  );
  await c.query(
    `INSERT INTO market_direct_balances(account,intent,charge,balance_id,currency,gross,seller_net,fees)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(account,intent) DO NOTHING`,
    [
      account,
      intent,
      charge.id,
      balance.id,
      balance.currency.toUpperCase(),
      balance.amount,
      balance.net,
      JSON.stringify(balance.fee_details),
    ],
  );
}

export async function directEvent(event: Stripe.Event) {
  if (!event.account) return false;
  const account = event.account;
  if (event.type === "charge.updated" || event.type === "charge.succeeded") {
    const charge = event.data.object as Stripe.Charge;
    if (
      charge.metadata?.marketOrder &&
      charge.paid &&
      charge.captured &&
      charge.balance_transaction
    ) {
      const balance =
        typeof charge.balance_transaction === "string"
          ? await (
              await getStripeClient("connect")
            ).balanceTransactions.retrieve(
              charge.balance_transaction,
              {},
              { stripeAccount: account },
            )
          : charge.balance_transaction;
      await atomic((c) => postBalance(c, account, charge, balance));
    }
    return true;
  }
  if (["refund.created", "refund.updated"].includes(event.type)) {
    const refund = event.data.object as Stripe.Refund;
    if (
      refund.status === "succeeded" &&
      typeof refund.payment_intent === "string"
    ) {
      await atomic(async (c) => {
        const {
          rows: [r],
        } = await c.query(
          "SELECT * FROM market_fulfillments WHERE intent=$1 AND account=$2 FOR UPDATE",
          [refund.payment_intent, event.account],
        );
        if (!r) {
          // A refund can arrive before Checkout completion. Require retry
          // for a recognized direct intent, ignore other seller business.
          const stripe = await getStripeClient("connect");
          const linked = await stripe.paymentIntents.retrieve(
            String(refund.payment_intent),
            {},
            { stripeAccount: event.account },
          );
          check(!linked.metadata.marketOrder, "ORDER_PENDING");
          return;
        }
        check(
          r.currency === refund.currency.toUpperCase() && refund.amount > 0,
          "MISMATCH",
        );
        const insert = await c.query(
          "INSERT INTO market_tax_adjustments(order_id,refund_id,amount_minor) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [r.id, refund.id, refund.amount],
        );
        if (!insert.rowCount) return;
        const {
          rows: [sum],
        } = await c.query(
          "SELECT sum(amount_minor)::int AS refunded FROM market_tax_adjustments WHERE order_id=$1",
          [r.id],
        );
        check(sum.refunded <= r.total_minor, "MISMATCH");
        if (sum.refunded === r.total_minor) {
          // No arbitrary proportional allocation of partial refunds. Reverse the
          // entire original calculation once cumulative refunds reach the total.
          const stripe = await getStripeClient("connect");
          const reversal = await stripe.tax.transactions.createReversal(
            {
              mode: "full",
              original_transaction: r.tax_transaction,
              reference: "full-" + r.id,
            },
            {
              stripeAccount: r.account,
              idempotencyKey: "market-reverse-" + r.id,
            },
          );
          await c.query(
            "UPDATE market_tax_adjustments SET reversal_id=$2,tax_minor=$3 WHERE refund_id=$1",
            [refund.id, reversal.id, r.tax_minor],
          );
          await c.query(
            "UPDATE market_fulfillments SET refund='refunded',tax_refunded=tax_minor,version=version+1 WHERE id=$1",
            [r.id],
          );
        } else
          await c.query(
            "UPDATE market_fulfillments SET refund='partial_review',version=version+1 WHERE id=$1",
            [r.id],
          );
        await c.query("UPDATE transactions SET payment_status=$2 WHERE id=$1", [
          r.transaction_id,
          sum.refunded === r.total_minor ? "refunded" : "partially_refunded",
        ]);
        await audit(c, r.id, null, "refund", {
          reference: refund.id,
          amount: refund.amount,
        });
        await notify(c, r.id, r.buyer, r.seller, "refund");
      });
    }
    return true;
  }
  if (
    event.type === "charge.dispute.created" ||
    event.type === "charge.dispute.closed"
  ) {
    const d = event.data.object as Stripe.Dispute;
    if (typeof d.payment_intent === "string")
      await atomic(async (c) => {
        const {
          rows: [r],
        } = await c.query(
          "UPDATE market_fulfillments SET dispute='open',version=version+1 WHERE intent=$1 AND account=$2 RETURNING id",
          [d.payment_intent, event.account],
        );
        if (!r) {
          // A dispute may arrive before the signed Checkout completion.
          const stripe = await getStripeClient("connect");
          const linked = await stripe.paymentIntents.retrieve(
            String(d.payment_intent),
            {},
            { stripeAccount: account },
          );
          check(!linked.metadata.marketOrder, "ORDER_PENDING");
          return;
        }
        await audit(c, r.id, null, event.type, {
          status: d.status,
          reference: d.id,
        });
      });
    return true;
  }
  const object = event.data.object as unknown as {
    metadata?: Record<string, string>;
  };
  const id = object.metadata?.marketOrder;
  if (!id) return false;
  if (
    !["checkout.session.completed", "checkout.session.expired"].includes(
      event.type,
    )
  )
    return true;
  const session = event.data.object as Stripe.Checkout.Session;
  await atomic(async (c) => {
    const {
      rows: [r],
    } = await c.query(
      "SELECT * FROM market_fulfillments WHERE id=$1 AND account=$2 FOR UPDATE",
      [id, event.account],
    );
    check(
      r?.checkout_started &&
        r.session_id === session.id &&
        session.amount_total === r.total_minor &&
        session.currency === "usd",
      "MISMATCH",
    );
    if (r.payment !== "pending") return;
    if (event.type === "checkout.session.expired") {
      check(
        session.status === "expired" && session.payment_status === "unpaid",
        "MISMATCH",
      );
      for (const i of r.snapshot.items)
        await c.query(
          "UPDATE listings SET stock_quantity=stock_quantity+$2 WHERE id=$1",
          [i.id, i.qty],
        );
      await c.query(
        "UPDATE market_fulfillments SET payment='expired',status='cancelled',session_id=$2 WHERE id=$1",
        [id, session.id],
      );
      await audit(c, id, null, "expired");
      return;
    }
    check(
      session.payment_status === "paid" &&
        typeof session.payment_intent === "string",
      "MISMATCH",
    );
    const stripe = await getStripeClient("connect");
    const opts = { stripeAccount: r.account };
    const pi = await stripe.paymentIntents.retrieve(
      session.payment_intent,
      { expand: ["latest_charge.balance_transaction"] },
      opts,
    );
    const s = r.snapshot;
    check(
      pi.status === "succeeded" &&
        pi.currency === "usd" &&
        pi.amount_received === r.total_minor &&
        pi.metadata.marketOrder === id &&
        pi.application_fee_amount === s.commission + s.buyerFee,
      "MISMATCH",
    );
    const tax = await stripe.tax.transactions.createFromCalculation(
      { calculation: r.tax_calculation, reference: id },
      { ...opts, idempotencyKey: "market-tax-" + id },
    );
    const {
      rows: [tx],
    } = await c.query(
      `INSERT INTO transactions(user_id,seller_user_id,type,amount,currency,payment_method,payment_status,commission_rate,commission_amount,buyer_fee_amount,buyer_total,delivery_fee_usd,order_status,settlement_method,settlement_status,stripe_payment_intent_id)
 VALUES($1,$2,'market_direct',$3,'USD','stripe','completed',$4,$5,$6,$7,$8,'paid','direct','direct',$9) RETURNING id`,
      [
        r.buyer,
        r.seller,
        s.subtotal / 100,
        s.rate,
        s.commission / 100,
        s.buyerFee / 100,
        r.total_minor / 100,
        s.delivery / 100,
        pi.id,
      ],
    );
    await c.query(
      "UPDATE market_fulfillments SET transaction_id=$2,paid_at=$6,payment='paid',status='paid',session_id=$3,intent=$4,tax_transaction=$5,version=version+1 WHERE id=$1",
      [id, tx.id, session.id, pi.id, tax.id, new Date(event.created * 1000)],
    );
    const charge = pi.latest_charge;
    const balance =
      charge && typeof charge !== "string" ? charge.balance_transaction : null;
    if (
      charge &&
      typeof charge !== "string" &&
      balance &&
      typeof balance !== "string"
    )
      await postBalance(c, r.account, charge, balance);
    await audit(c, id, null, "paid", {
      processor:
        balance && typeof balance !== "string" ? balance.fee_details : null,
    });
    await notify(c, id, r.seller, r.buyer, "paid");
  });
  return true;
}
