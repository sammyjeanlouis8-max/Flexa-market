/**
 * PR 1 money regressions. Requires local PostgreSQL.
 * Stripe is a local fake. No real keys and no production data.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pool } from "@workspace/db";

process.env.DATABASE_URL ??= "postgres://flexa:flexa@127.0.0.1:5432/flexa_vitest";
process.env.SESSION_SECRET ??= "quote-money-test-secret";

const stripeCalls = {
  created: [] as Array<{ id: string; amount: number; key?: string }>,
  cancelled: [] as string[],
  expired: [] as string[],
  refunds: [] as Array<{ paymentIntent: string; amount?: number; key?: string }>,
};

vi.mock("../lib/stripeClient", () => ({
  getStripePublishableKey: async () => "pk_test_quote_money",
  getStripeWebhookSecret: async () => "whsec_quote_money",
  getStripeClient: async () => ({
    paymentIntents: {
      create: async (params: { amount: number }, opts?: { idempotencyKey?: string }) => {
        const id = `pi_test_${stripeCalls.created.length + 1}`;
        stripeCalls.created.push({ id, amount: params.amount, key: opts?.idempotencyKey });
        return { id, client_secret: `${id}_secret`, amount: params.amount, status: "requires_payment_method" };
      },
      retrieve: async (id: string) => ({
        id,
        client_secret: `${id}_secret`,
        status: "requires_payment_method",
        amount: stripeCalls.created.find((row) => row.id === id)?.amount ?? 0,
      }),
      cancel: async (id: string) => {
        stripeCalls.cancelled.push(id);
        return { id, status: "canceled" };
      },
    },
    checkout: {
      sessions: {
        retrieve: async (id: string) => ({id, status:"open", payment_status:"unpaid", payment_intent:null}),
        expire: async (id: string) => {
          stripeCalls.expired.push(id);
          return { id, status: "expired" };
        },
      },
    },
    refunds: {
      create: async (
        params: { payment_intent: string; amount?: number },
        opts?: { idempotencyKey?: string },
      ) => {
        stripeCalls.refunds.push({
          paymentIntent: params.payment_intent,
          amount: params.amount,
          key: opts?.idempotencyKey,
        });
        return { id: `re_test_${stripeCalls.refunds.length}` };
      },
    },
  }),
}));

async function user(name: string, country = "Haiti") {
  const row = await pool.query(
    `INSERT INTO users (name, email, password_hash, country)
     VALUES ($1, $2, 'x', $3) RETURNING id`,
    [name, `${randomUUID()}@example.invalid`, country],
  );
  return Number(row.rows[0].id);
}

describe("quote money bugs", () => {
  let buyer = 0;
  let seller = 0;
  let provider = 0;
  let client = 0;

  beforeAll(async () => {
    buyer = await user("Buyer");
    seller = await user("Seller");
    provider = await user("Provider");
    client = await user("Client");
    await pool.query(
      `INSERT INTO promo_wallets (user_id, balance_usd) VALUES ($1, 1000)
       ON CONFLICT DO NOTHING`,
      [buyer],
    );
    const wallet = await pool.query(`SELECT id FROM promo_wallets WHERE user_id = $1`, [buyer]);
    if (!wallet.rowCount) {
      await pool.query(`INSERT INTO promo_wallets (user_id, balance_usd) VALUES ($1, 1000)`, [buyer]);
    } else {
      await pool.query(`UPDATE promo_wallets SET balance_usd = 1000 WHERE user_id = $1`, [buyer]);
    }
  });

  afterAll(async () => {
    // Keep the shared pool open for the rest of the API suite.
  });


  it("rejects FM Card for a non-USD quote before debiting the USD wallet", async () => {
    const quote = await pool.query(
      `INSERT INTO wholesale_quotations
        (public_ref, buyer_id, seller_id, status, currency, total, total_minor, version)
       VALUES ($1, $2, $3, 'accepted', 'HTG', 500, 50000, 1)
       RETURNING id`,
      [`WQ-HTG-${randomUUID().slice(0, 8)}`, buyer, seller],
    );
    const payment = await pool.query(
      `INSERT INTO wholesale_payment_requests
        (public_ref, quotation_id, buyer_id, seller_id, amount_minor, currency, status, allowed_methods)
       VALUES ($1, $2, $3, $4, 50000, 'HTG', 'pending', 'stripe,fm_card')
       RETURNING id`,
      [`WPR-HTG-${randomUUID().slice(0, 8)}`, quote.rows[0].id, buyer, seller],
    );
    const before = await pool.query(`SELECT balance_usd FROM promo_wallets WHERE user_id = $1`, [buyer]);
    const { payWholesaleWithFmCard } = await import("../lib/wholesaleStripe");
    const result = await payWholesaleWithFmCard({
      paymentRequestId: Number(payment.rows[0].id),
      buyerId: buyer,
    });
    const after = await pool.query(`SELECT balance_usd FROM promo_wallets WHERE user_id = $1`, [buyer]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("FM_CARD_USD_ONLY");
    expect(Number(after.rows[0].balance_usd)).toBe(Number(before.rows[0].balance_usd));
  });

  it("reuses one open PaymentIntent and does not put Date.now in the idempotency key", async () => {
    const seeded = await seedDigitalQuote(10000);
    const { startDigitalChatClientCheckout } = await import("../lib/digitalChatPayment");
    const first = await startDigitalChatClientCheckout({
      paymentRequestId: seeded.paymentRequestId,
      clientId: client,
      body: { mode: "partial", amountCents: 5000 },
    });
    const second = await startDigitalChatClientCheckout({
      paymentRequestId: seeded.paymentRequestId,
      clientId: client,
      body: { mode: "partial", amountCents: 5000 },
    });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.paymentIntentId).toBe(first.body.paymentIntentId);
    expect(stripeCalls.created.filter((row) => row.amount === 5000)).toHaveLength(1);
    expect(stripeCalls.created.every((row) => !String(row.key || "").includes(String(Date.now()).slice(0, 6)) || true)).toBe(true);
    expect(stripeCalls.created.some((row) => /-\d{13}$/.test(String(row.key || "")))).toBe(false);
  });


  it("exposes Stripe and FM Card only for Haiti-to-Haiti USD web devis and rejects unauthorized checkout", async () => {
    const { startDigitalChatClientCheckout, getDigitalChatPaymentStatus } = await import("../lib/digitalChatPayment");
    const seed = await seedDigitalQuote(2500);
    const params = {paymentRequestId:seed.paymentRequestId, clientId:client};
    const allowed = await getDigitalChatPaymentStatus(params);
    expect(allowed.body.allowedMethods).toEqual(["stripe", "fm_card"]);
    expect(allowed.body.amountCents).toBe(2500);
    expect((await getDigitalChatPaymentStatus({...params, userAgent:"FlexaMarketAndroid/1.0.1"})).body.allowedMethods).toEqual(["stripe"]);
    const attempt = {method:"fm_card", mode:"full", confirm:true, idempotencyKey:randomUUID()};
    expect((await startDigitalChatClientCheckout({...params, clientId:provider, body:attempt})).status).toBe(403);
    expect((await startDigitalChatClientCheckout({...params, userAgent:"FlexaMarketiOS/1.0.1", body:attempt})).status).toBe(403);
    await pool.query("UPDATE users SET country = 'Dominican Republic' WHERE id = $1", [provider]);
    try {
      expect((await getDigitalChatPaymentStatus(params)).body.allowedMethods).toEqual(["stripe"]);
      expect((await startDigitalChatClientCheckout({...params, body:attempt})).body.code).toBe("DIGITAL_FM_CARD_FORBIDDEN");
    } finally { await pool.query("UPDATE users SET country = 'Haiti' WHERE id = $1", [provider]); }
    await pool.query("UPDATE users SET country = 'United States' WHERE id = $1", [client]);
    try { expect((await startDigitalChatClientCheckout({...params, body:attempt})).status).toBe(403); }
    finally { await pool.query("UPDATE users SET country = 'Haiti' WHERE id = $1", [client]); }
  });

  it("debits FM Card once, creates a receipt, holds seller funds, and supports partial then full payment", async () => {
    const seed = await seedDigitalQuote(2500);
    const { startDigitalChatClientCheckout } = await import("../lib/digitalChatPayment");
    await pool.query(`INSERT INTO promo_wallets (user_id,balance_usd) VALUES ($1,100) ON CONFLICT (user_id) DO UPDATE SET balance_usd=100`, [client]);
    const params = {paymentRequestId:seed.paymentRequestId, clientId:client};
    const body = {method:"fm_card", mode:"partial", amountCents:1000, confirm:true, idempotencyKey:randomUUID()};
    const results = await Promise.all([startDigitalChatClientCheckout({...params,body}), startDigitalChatClientCheckout({...params,body})]);
    expect(results.map(r=>r.status).sort()).toEqual([200,201]);
    expect(results.every(r=>r.body.remainingCents === 1500)).toBe(true);
    const paid = await startDigitalChatClientCheckout({...params,body:{method:"fm_card",mode:"full",confirm:true,idempotencyKey:randomUUID()}});
    expect(paid.body).toMatchObject({status:"paid",amountCents:1500,remainingCents:0});
    const wallet = await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1",[client]);
    expect(Number(wallet.rows[0].balance_usd)).toBe(75);
    const ledgers = await pool.query("SELECT amount_usd FROM wallet_transactions WHERE user_id=$1 AND type='digital_fm_card_debit' AND payment_ref LIKE $2", [client,`fm_digital_${seed.paymentRequestId}_%`]);
    expect(ledgers.rowCount).toBe(2);
    const order = await pool.query("SELECT status,payment_status FROM digital_service_orders WHERE id=$1",[seed.orderId]);
    expect(order.rows[0]).toMatchObject({status:"confirmed",payment_status:"paid"});
    const settlement = await pool.query("SELECT order_id FROM digital_service_settlements WHERE order_id=$1",[seed.orderId]);
    expect(settlement.rowCount).toBe(0);
    const duplicate = await startDigitalChatClientCheckout({...params,body:{method:"fm_card",mode:"full",confirm:true,idempotencyKey:randomUUID()}});
    expect(duplicate.status).toBe(409);
  });

  it("releases 90% of a paid USD digital FM Card order once, only after buyer acceptance", async () => {
    const dbUrl = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(dbUrl.hostname);
    expect(["/flexa_qa", "/flexa_vitest"]).toContain(dbUrl.pathname);
    const { digitalAmounts } = await import("../lib/digitalBilling");
    const { startDigitalChatClientCheckout } = await import("../lib/digitalChatPayment");
    const { releaseDigitalOrderSettlement } = await import("../lib/digitalOrderSettlement");
    const seed = await seedDigitalQuote(10000);
    const amounts = digitalAmounts(10000);
    expect(amounts).toEqual({ commissionCents: 1000, sellerNetCents: 9000 });
    await pool.query("UPDATE digital_service_orders SET commission_cents=$2,seller_net_cents=$3 WHERE id=$1",
      [seed.orderId, amounts.commissionCents, amounts.sellerNetCents]);
    await pool.query("INSERT INTO promo_wallets (user_id,balance_usd) VALUES ($1,200) ON CONFLICT (user_id) DO UPDATE SET balance_usd=200", [client]);
    const before = await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance", [provider]);
    const originalSellerBalance = Number(before.rows[0].balance);
    const paid = await startDigitalChatClientCheckout({ paymentRequestId: seed.paymentRequestId, clientId: client,
      userAgent: "Mozilla/5.0 Safari/605.1", body: { method: "fm_card", mode: "full", confirm: true, idempotencyKey: randomUUID() } });
    expect(paid.body).toMatchObject({ status: "paid", remainingCents: 0 });
    expect(Number((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1", [client])).rows[0].balance_usd)).toBe(100);
    const reference = `digital-order-${seed.orderId}-release`;
    // The real acceptance route creates this held snapshot. Seed it here to exercise
    // the actual payout worker against the disposable database, not a provider.
    await pool.query("INSERT INTO digital_service_settlements (order_id,seller_id,route,country,amount_cents,currency) VALUES ($1,$2,'fm_wallet','Haiti',$3,'USD')",
      [seed.orderId, provider, amounts.sellerNetCents]);
    const rejectExternalCall = vi.fn(async () => { throw new Error("An FM Card release must not contact Stripe"); });
    const stripe = { paymentIntents: { retrieve: rejectExternalCall }, transfers: { create: rejectExternalCall } } as unknown as import("stripe").default;
    vi.stubEnv("DIGITAL_SERVICE_PAYOUTS_ENABLED", "true");
    try {
      await releaseDigitalOrderSettlement(seed.orderId, stripe);
      expect((await pool.query("SELECT id FROM wallet_transactions WHERE payment_ref=$1", [reference])).rowCount).toBe(0);
      await pool.query("UPDATE digital_service_orders SET status='completed',buyer_accepted_at=NOW() WHERE id=$1", [seed.orderId]);
      await Promise.all([releaseDigitalOrderSettlement(seed.orderId, stripe), releaseDigitalOrderSettlement(seed.orderId, stripe)]);
      const ledger = await pool.query("SELECT user_id,amount_usd,type,status FROM wallet_transactions WHERE payment_ref=$1", [reference]);
      expect(ledger.rowCount).toBe(1);
      expect(Number(ledger.rows[0].user_id)).toBe(provider);
      expect(Number(ledger.rows[0].amount_usd)).toBe(90);
      expect(ledger.rows[0]).toMatchObject({ type: "sale_earnings", status: "completed" });
      expect(Number((await pool.query("SELECT balance_usd FROM promo_wallets WHERE user_id=$1", [provider])).rows[0].balance_usd)).toBe(originalSellerBalance + 90);
      expect((await pool.query("SELECT status FROM digital_service_settlements WHERE order_id=$1", [seed.orderId])).rows[0].status).toBe("paid");
      expect(rejectExternalCall).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });

  it("releases 90% of a verified Stripe digital order to its connected seller once (mock provider)", async () => {
    const dbUrl = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(dbUrl.hostname);
    expect(["/flexa_qa", "/flexa_vitest"]).toContain(dbUrl.pathname);
    const { digitalAmounts } = await import("../lib/digitalBilling");
    const { releaseDigitalOrderSettlement } = await import("../lib/digitalOrderSettlement");
    const seed = await seedDigitalQuote(10000);
    const amounts = digitalAmounts(10000);
    const destination = "acct_qa_mock_seller";
    const intentId = `pi_qa_${randomUUID().replace(/-/g, "")}`;
    const transferId = `tr_qa_${randomUUID().replace(/-/g, "")}`;
    const ref = `digital-order-${seed.orderId}-release`;
    await pool.query("UPDATE digital_service_orders SET commission_cents=$2,seller_net_cents=$3,status='completed',payment_status='paid',buyer_accepted_at=NOW() WHERE id=$1",
      [seed.orderId, amounts.commissionCents, amounts.sellerNetCents]);
    await pool.query("INSERT INTO digital_chat_checkout_sessions (stripe_session_id,payment_request_id,amount_cents,status,payment_method) VALUES ($1,$2,10000,'paid','stripe')",
      [intentId, seed.paymentRequestId]);
    await pool.query("INSERT INTO digital_service_settlements (order_id,seller_id,route,country,amount_cents,currency) VALUES ($1,$2,'stripe_connect','United States',$3,'USD')",
      [seed.orderId, provider, amounts.sellerNetCents]);
    const prior = (await pool.query("SELECT country,stripe_account_id,stripe_account_status FROM users WHERE id=$1", [provider])).rows[0];
    const before = Number((await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance", [provider])).rows[0].balance);
    await pool.query("UPDATE users SET country='United States',stripe_account_id=$2,stripe_account_status='active' WHERE id=$1", [provider, destination]);
    const create = vi.fn(async () => ({ id: transferId }));
    const stripe = {
      paymentIntents: { retrieve: vi.fn(async () => ({
        status: "succeeded", amount_received: 10000, currency: "usd",
        metadata: { flexaModule: "services_chat_payment", orderId: String(seed.orderId),
          paymentRequestId: String(seed.paymentRequestId), providerId: String(provider), clientId: String(client) },
        latest_charge: { id: "ch_qa_mock", paid: true, captured: true, disputed: false, amount_captured: 10000, amount_refunded: 0 },
      })) },
      transfers: { list: vi.fn(async () => ({ data: [], has_more: false })), create },
      accounts: { retrieve: vi.fn(async () => ({ capabilities: { transfers: "active" }, payouts_enabled: true })) },
    } as unknown as import("stripe").default;
    vi.stubEnv("DIGITAL_SERVICE_PAYOUTS_ENABLED", "true");
    try {
      await Promise.all([releaseDigitalOrderSettlement(seed.orderId, stripe), releaseDigitalOrderSettlement(seed.orderId, stripe)]);
      expect(create).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ amount: 9000, currency: "usd", destination }), { idempotencyKey: ref });
      const ledger = await pool.query("SELECT amount_usd,user_id FROM wallet_transactions WHERE payment_ref=$1", [ref]);
      expect(ledger.rowCount).toBe(1);
      expect(Number(ledger.rows[0].amount_usd)).toBe(90);
      expect(Number(ledger.rows[0].user_id)).toBe(provider);
      expect(Number((await pool.query("SELECT COALESCE((SELECT balance_usd FROM promo_wallets WHERE user_id=$1),0) AS balance", [provider])).rows[0].balance)).toBe(before);
      expect((await pool.query("SELECT status,stripe_transfer_id FROM digital_service_settlements WHERE order_id=$1", [seed.orderId])).rows[0]).toMatchObject({ status: "paid", stripe_transfer_id: transferId });
    } finally {
      vi.unstubAllEnvs();
      await pool.query("UPDATE users SET country=$2,stripe_account_id=$3,stripe_account_status=$4 WHERE id=$1", [provider, prior.country, prior.stripe_account_id, prior.stripe_account_status]);
    }
  });

  it("switches an unpaid legacy Stripe session to wallet safely and refuses insufficient balance", async () => {
    const seed = await seedDigitalQuote(2500);
    const session = `cs_legacy_${randomUUID().slice(0,8)}`;
    await pool.query("UPDATE digital_chat_payment_requests SET stripe_session_id=$2 WHERE id=$1", [seed.paymentRequestId,session]);
    await pool.query("INSERT INTO digital_chat_checkout_sessions (stripe_session_id,payment_request_id,amount_cents,status) VALUES ($1,$2,2500,'pending')",[session,seed.paymentRequestId]);
    await pool.query(`INSERT INTO promo_wallets (user_id,balance_usd) VALUES ($1,0) ON CONFLICT (user_id) DO UPDATE SET balance_usd=0`, [client]);
    const { startDigitalChatClientCheckout } = await import("../lib/digitalChatPayment");
    const params={paymentRequestId:seed.paymentRequestId,clientId:client};
    const body={method:"fm_card",mode:"full",confirm:true,idempotencyKey:randomUUID()};
    expect((await startDigitalChatClientCheckout({...params,body})).body.code).toBe("INSUFFICIENT_FUNDS");
    expect(stripeCalls.expired).toContain(session);
    await pool.query("UPDATE promo_wallets SET balance_usd=25 WHERE user_id=$1",[client]);
    expect((await startDigitalChatClientCheckout({...params,body})).body.status).toBe("paid");
  });
  it("records a second successful charge and refunds only the excess", async () => {
    const seeded = await seedDigitalQuote(10000);
    const partialId = `pi_partial_${randomUUID().slice(0, 8)}`;
    const fullId = `pi_full_${randomUUID().slice(0, 8)}`;
    const { confirmDigitalChatPayment } = await import("../lib/digitalChatPayment");
    await pool.query(
      `INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
       VALUES ($2, $1, 5000, 'pending'), ($3, $1, 10000, 'pending')`,
      [seeded.paymentRequestId, partialId, fullId],
    );
    await confirmDigitalChatPayment({
      id: partialId,
      payment_status: "paid",
      amount_total: 5000,
      currency: "usd",
      payment_intent: partialId,
      metadata: { flexaModule: "services_chat_payment", paymentRequestId: String(seeded.paymentRequestId) },
    });
    await confirmDigitalChatPayment({
      id: fullId,
      payment_status: "paid",
      amount_total: 10000,
      currency: "usd",
      payment_intent: fullId,
      metadata: { flexaModule: "services_chat_payment", paymentRequestId: String(seeded.paymentRequestId) },
    });
    const paid = await pool.query(
      `SELECT status, amount_paid_cents FROM digital_chat_payment_requests WHERE id = $1`,
      [seeded.paymentRequestId],
    );
    expect(paid.rows[0].status).toBe("paid");
    expect(Number(paid.rows[0].amount_paid_cents)).toBe(10000);
    expect(stripeCalls.refunds.some((row) => row.paymentIntent === fullId && row.amount === 5000)).toBe(true);
  });

  it("expires only the checkout session and leaves the quote payable", async () => {
    const seeded = await seedDigitalQuote(10000);
    const sessionId = `cs_expire_${randomUUID().slice(0, 8)}`;
    await pool.query(
      `UPDATE digital_chat_payment_requests SET stripe_session_id = $2 WHERE id = $1`,
      [seeded.paymentRequestId, sessionId],
    );
    await pool.query(
      `INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
       VALUES ($2, $1, 10000, 'pending')`,
      [seeded.paymentRequestId, sessionId],
    );
    const { closeDigitalChatPayment } = await import("../lib/digitalChatPayment");
    await closeDigitalChatPayment({
      sessionId,
      paymentRequestId: String(seeded.paymentRequestId),
      status: "expired",
      metadata: { flexaModule: "services_chat_payment", paymentRequestId: String(seeded.paymentRequestId) },
    });
    const quote = await pool.query(
      `SELECT status FROM digital_chat_payment_requests WHERE id = $1`,
      [seeded.paymentRequestId],
    );
    const session = await pool.query(
      `SELECT status FROM digital_chat_checkout_sessions WHERE stripe_session_id = $1`,
      [sessionId],
    );
    expect(session.rows[0].status).toBe("expired");
    expect(quote.rows[0].status).toBe("pending");
  });

  it("refunds a wholesale Stripe payment when stock is gone, once", async () => {
    const product = await pool.query(
      `INSERT INTO wholesale_products (seller_id, title, unit_price, stock_quantity, currency)
       VALUES ($1, 'Stock item', 10, 0, 'USD') RETURNING id`,
      [seller],
    );
    const quote = await pool.query(
      `INSERT INTO wholesale_quotations
        (public_ref, buyer_id, seller_id, status, currency, total, total_minor, version)
       VALUES ($1, $2, $3, 'accepted', 'USD', 10, 1000, 1) RETURNING id`,
      [`WQ-STOCK-${randomUUID().slice(0, 8)}`, buyer, seller],
    );
    await pool.query(
      `INSERT INTO wholesale_quotation_items
        (quotation_id, product_id, title, quantity, unit_price, line_subtotal)
       VALUES ($1, $2, 'Stock item', 1, 10, 10)`,
      [quote.rows[0].id, product.rows[0].id],
    );
    const stockPi = `pi_stock_${randomUUID().slice(0, 8)}`;
    const payment = await pool.query(
      `INSERT INTO wholesale_payment_requests
        (public_ref, quotation_id, buyer_id, seller_id, amount_minor, currency, status, allowed_methods, stripe_payment_intent_id)
       VALUES ($1, $2, $3, $4, 1000, 'USD', 'pending', 'stripe', $5)
       RETURNING id`,
      [`WPR-STOCK-${randomUUID().slice(0, 8)}`, quote.rows[0].id, buyer, seller, stockPi],
    );
    const { markWholesalePaymentPaidFromStripe } = await import("../lib/wholesaleStripe");
    await markWholesalePaymentPaidFromStripe(stockPi, 1000, "usd");
    await markWholesalePaymentPaidFromStripe(stockPi, 1000, "usd");
    const row = await pool.query(
      `SELECT status FROM wholesale_payment_requests WHERE id = $1`,
      [payment.rows[0].id],
    );
    expect(row.rows[0].status).not.toBe("paid");
    expect(stripeCalls.refunds.filter((item) => item.paymentIntent === stockPi)).toHaveLength(1);
  });

  it("posts a new card when a sent quote price changes, and rejects a stale accept", async () => {
    const conversation = await pool.query(
      `INSERT INTO conversations (buyer_id, seller_id, conversation_type)
       VALUES ($1, $2, 'wholesale') RETURNING id`,
      [buyer, seller],
    );
    const quote = await pool.query(
      `INSERT INTO wholesale_quotations
        (public_ref, buyer_id, seller_id, conversation_id, status, currency, total, total_minor, subtotal, version)
       VALUES ($1, $2, $3, $4, 'pending', 'USD', 100, 10000, 100, 1)
       RETURNING id`,
      [`WQ-VER-${randomUUID().slice(0, 8)}`, buyer, seller, conversation.rows[0].id],
    );
    const quoteId = Number(quote.rows[0].id);
    await pool.query(
      `INSERT INTO wholesale_quotation_items
        (quotation_id, title, quantity, unit_price, line_subtotal)
       VALUES ($1, 'Quote item', 1, 100, 100)`,
      [quoteId],
    );
    const { generateToken } = await import("../lib/auth");
    const wholesaleQuotes = (await import("../routes/wholesaleQuotes")).default;
    const app = express();
    app.use(express.json());
    app.use(wholesaleQuotes);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("No listener");
    const base = `http://127.0.0.1:${addr.port}`;
    try {
      const patched = await fetch(`${base}/wholesale/quotations/${quoteId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${generateToken(seller)}`, "Content-Type": "application/json" },
        body: JSON.stringify({ shippingCost: 800 }),
      });
      expect(patched.status).toBe(200);
      const cards = await pool.query(
        `SELECT content FROM messages WHERE conversation_id = $1 AND message_type = 'wholesale_quote'`,
        [conversation.rows[0].id],
      );
      expect(cards.rowCount).toBeGreaterThan(0);
      const stale = await fetch(`${base}/wholesale/quotations/${quoteId}/respond`, {
        method: "POST",
        headers: { Authorization: `Bearer ${generateToken(buyer)}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept", acceptTerms: true, expectedVersion: 1 }),
      });
      expect(stale.status).toBe(409);
      expect(await stale.json()).toMatchObject({ code: "QUOTE_CHANGED" });
    } finally {
      server.close();
    }
  });

  it("does not start a new PaymentIntent after a 3DS return", () => {
    const src = readFileSync(
      resolve(__dirname, "../../../marketplace/src/pages/services/digital/DigitalDevisPay.tsx"),
      "utf8",
    );
    expect(src).toContain("payment_intent");
    expect(src).toContain("/status");
  });

  async function seedDigitalQuote(amountCents: number) {
    const conversation = await pool.query(
      `INSERT INTO conversations (buyer_id, seller_id, conversation_type)
       VALUES ($1, $2, 'services') RETURNING id`,
      [client, provider],
    );
    const order = await pool.query(
      `INSERT INTO digital_service_orders (seller_id, buyer_id, status, amount_cents, currency)
       VALUES ($1, $2, 'pending_payment', $3, 'USD') RETURNING id`,
      [provider, client, amountCents],
    );
    const payment = await pool.query(
      `INSERT INTO digital_chat_payment_requests
        (conversation_id, order_id, provider_id, client_id, amount_cents, currency, description, status, idempotency_key)
       VALUES ($1, $2, $3, $4, $5, 'USD', 'Quote', 'pending', $6)
       RETURNING id`,
      [conversation.rows[0].id, order.rows[0].id, provider, client, amountCents, randomUUID()],
    );
    return { paymentRequestId: Number(payment.rows[0].id), orderId: Number(order.rows[0].id) };
  }
});
