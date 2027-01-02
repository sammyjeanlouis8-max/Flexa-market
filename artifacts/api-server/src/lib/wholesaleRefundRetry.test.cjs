"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

test("wholesale refund failure leaves a durable retry instead of acknowledging the webhook", async () => {
  const row = { id: 6, status: "paid", paymentMethodUsed: "fm_card", buyerId: 1, sellerId: 2,
    conversationId: null, publicRef: "WPR-6", stripePaymentIntentId: "pi_duplicate" };
  let refundRecord;
  let failStripe = true;
  const stripeCalls = [];
  const sql = (parts, ...values) => ({ text: parts.join("?").replace(/\s+/g, " ").trim(), values });
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
    async execute({ text, values }) {
      if (text.startsWith("SELECT refund_id")) return { rows: refundRecord ? [refundRecord] : [] };
      if (text.startsWith("INSERT INTO wholesale_payment_refunds")) {
        if (refundRecord) return { rows: [] };
        refundRecord = { refund_id: "pending", reason: values[2] };
        return { rows: [{ payment_intent_id: values[0] }] };
      }
      if (text.startsWith("UPDATE wholesale_payment_refunds")) {
        refundRecord.refund_id = values[0];
        return { rows: [] };
      }
      if (text.startsWith("DELETE FROM wholesale_payment_refunds")) {
        refundRecord = undefined;
        return { rows: [] };
      }
      throw new Error("Unexpected SQL: " + text);
    },
    update: () => ({ set: values => ({ where: async () => Object.assign(row, values) }) }),
    transaction: async fn => fn(db),
  };
  const logger = { info() {}, warn() {}, error() {} };
  const modules = {
    // These refund regressions must not initiate a new seller settlement.
    "./moduleSellerSettlement": {
      modulePayoutsEnabled: () => false,
      prepareModulePayout: async () => { throw new Error("Unexpected settlement in refund path"); },
      storeModulePayout: async () => { throw new Error("Unexpected settlement in refund path"); },
    },
    "./moduleSellerPayoutPolicy": {},
    "drizzle-orm": { sql, eq: (...args) => args, and: (...args) => args },
    "@workspace/db": { db, wholesalePaymentRequestsTable: { id: "id", stripePaymentIntentId: "pi" } },
    "./stripeClient": { getStripeClient: async () => ({
      refunds: { create: async (params, options) => {
        stripeCalls.push({ params, options });
        if (failStripe) throw new Error("Stripe temporarily unavailable");
        return { id: "re_duplicate", status: "succeeded" };
      }},
    }) },
    "./logger": { logger },
    "./wholesaleQuoteChat": {}, "./wholesalePricing": {}, "./socketServer": {},
    "./wholesaleFulfillment": {}, "./commission": {},
  };
  const source = fs.readFileSync(path.join(__dirname, "wholesaleStripe.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  }}).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  });
  const process = () => exports.markWholesalePaymentPaidFromStripe("pi_duplicate", 1000, "usd", 6);
  await assert.rejects(process(), /Stripe temporarily unavailable/);
  assert.equal(refundRecord.refund_id, "pending");
  failStripe = false;
  await process();
  assert.equal(refundRecord.refund_id, "re_duplicate");
  assert.equal(row.refundId, "re_duplicate");
  await process();
  assert.equal(stripeCalls.length, 2);
  assert.deepEqual(stripeCalls[0], stripeCalls[1]);
});
