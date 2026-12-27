"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

// Exercise the actual webhook payment code, with no live Stripe or database.
function harness({ paymentStatus = "paid", intentStatus = "succeeded" } = {}) {
  const row = {
    id: 41, amount_cents: 10000, amount_paid_cents: 10000,
    status: paymentStatus, client_id: 7, provider_id: 9, open_payment_intent_id: "pi_second", currency: "USD", receipt_url: "https://example.invalid/receipt",
  };
  const session = { amount_cents: 5000, status: "pending" };
  const refunds = [];
  let failRefund = true;
  const sql = (parts, ...values) => ({ text: parts.join("?").replace(/\s+/g, " ").trim(), values });
  const db = {
    async execute({text}) {
      if (text.includes("FROM digital_chat_payment_requests WHERE stripe_session_id") || text.includes("FROM digital_chat_payment_requests WHERE id")) return { rows: [row] };
      if (text.includes("FROM digital_chat_checkout_sessions")) return { rows: [session] };
      if (text.includes("FROM users WHERE id IN")) return { rows: [{ id: 7, country: "Haiti" }, { id: 9, country: "United States" }] };
      throw new Error("Unexpected DB read: " + text);
    },
    async transaction(work) {
      const txSession = { ...session };
      const result = await work({
        async execute({ text, values }) {
          if (text.includes("FOR UPDATE")) return { rows: [row] };
          if (text.startsWith("SELECT status FROM digital_chat_checkout_sessions")) return { rows: [txSession] };
          if (text.startsWith("UPDATE digital_chat_checkout_sessions SET refund_id")) {
            txSession.refund_id = values[0];
            txSession.refunded_cents = values[1];
          } else if (text.startsWith("INSERT INTO digital_chat_checkout_sessions") && text.includes("refund_id")) {
            txSession.refund_id = values[3];
            txSession.refunded_cents = values[4];
          } else if (text.startsWith("INSERT INTO digital_chat_checkout_sessions")) {
            txSession.status = "paid";
          } else {
            throw new Error("Unexpected transaction write: " + text);
          }
          return { rows: [] };
        },
      });
      Object.assign(session, txSession);
      return result;
    },
  };
  const logger = { info() {}, warn() {}, error() {} };
  const modules = {
    "stripe": {},
    "node:crypto": require("node:crypto"),
    "./digitalChatPaymentMethods": {
      digitalChatPaymentMethods: ({ clientCountry, providerCountry, currency }) => {
        assert.deepEqual({ clientCountry, providerCountry, currency }, { clientCountry: "Haiti", providerCountry: "United States", currency: "USD" });
        return ["stripe"];
      },
    },
    "drizzle-orm": { sql },
    "@workspace/db": { db },
    "./digitalBilling": {},
    "./logger": { logger },
    "./stripeClient": {
      getStripeClient: async () => ({
        paymentIntents: { retrieve: async () => ({ id: "pi_second", status: intentStatus, amount: 5000, client_secret: "test_secret" }) },
        refunds: { create: async (params, options) => {
          refunds.push({ params, options });
          if (failRefund) throw new Error("Stripe temporarily unavailable");
          return { id: "re_excess" };
        }},
      }),
    },
    "./socketServer": {},
  };
  const source = fs.readFileSync(path.join(__dirname, "digitalChatPayment.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  });
  const input = {
    id: "pi_second", payment_status: "paid", payment_intent: "pi_second",
    amount_total: 5000, currency: "usd",
    metadata: { flexaModule: "services_chat_payment", paymentRequestId: "41" },
  };
  return { exports, input, session, refunds, recover: () => { failRefund = false; } };
}

test("failed excess refund must not be acknowledged as paid; retry is idempotent", async () => {
  const h = harness();
  await assert.rejects(h.exports.confirmDigitalChatPayment(h.input), /Stripe temporarily unavailable/);
  assert.equal(h.session.status, "pending");
  assert.equal(h.refunds.length, 1);
  h.recover();
  await h.exports.confirmDigitalChatPayment(h.input);
  assert.equal(h.session.status, "paid");
  assert.equal(h.session.refunded_cents, 5000);
  assert.equal(h.session.refund_id, "re_excess");
  await h.exports.confirmDigitalChatPayment(h.input);
  assert.equal(h.refunds.length, 2);
  assert.deepEqual(h.refunds[0], h.refunds[1]);
});

test("payment status exposes a payable intent amount only to its actual client", async () => {
  const h = harness({ paymentStatus: "partial", intentStatus: "requires_payment_method" });
  assert.equal((await h.exports.getDigitalChatPaymentStatus({ paymentRequestId: 41, clientId: 8 })).status, 403);
  const result = await h.exports.getDigitalChatPaymentStatus({ paymentRequestId: 41, clientId: 7 });
  assert.equal(result.body.paymentIntentStatus, "requires_payment_method");
  assert.equal(result.body.paymentIntentAmountCents, 5000);
  assert.equal(result.body.clientSecret, "test_secret");
});

test("processing or succeeded payment does not expose a payable client secret", async () => {
  for (const intentStatus of ["processing", "succeeded", "canceled"]) {
    const h = harness({ paymentStatus: "partial", intentStatus });
    const result = await h.exports.getDigitalChatPaymentStatus({ paymentRequestId: 41, clientId: 7 });
    assert.equal(result.body.paymentIntentStatus, intentStatus);
    assert.equal(result.body.clientSecret, null);
    assert.equal(result.body.paymentPendingConfirmation, intentStatus !== "canceled");
  }
});

test("web devis return does not trust redirect_status or render another intent", () => {
  const src = fs.readFileSync(path.join(__dirname, "../../../marketplace/src/pages/services/digital/DigitalDevisPay.tsx"), "utf8");
  assert.doesNotMatch(src, /params\.get\("redirect_status"\)/);
  assert.match(src, /data\.paymentIntentId === returnedIntent && data\.status === "partial" && data\.paymentIntentStatus === "succeeded" && !data\.paymentPendingConfirmation/);
  assert.match(src, /data\.paymentIntentId === returnedIntent && data\.clientSecret && data\.paymentIntentAmountCents != null/);
  assert.match(src, /setClientSecret\(data\.clientSecret\); setChargeAmount\(data\.paymentIntentAmountCents\)/);
  assert.match(src, /const data = await getStatus\(\)/);
  assert.match(src, /!quote\.paymentPendingConfirmation/);
  assert.doesNotMatch(src.slice(src.indexOf("if (returnedIntent)"), src.indexOf("} catch (err)", src.indexOf("if (returnedIntent)"))), /checkout|chooseStripe\(/);
});
