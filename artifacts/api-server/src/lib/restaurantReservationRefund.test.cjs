"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function harness({ status = "cancelled", paymentStatus = "paid", paymentIntentId = "pi_reservation",
  intentStatus = "succeeded", refundStatus = "succeeded", failRefund = false, existingRefunds = [] } = {}) {
  const row = { id: 9, status, paymentStatus, stripePaymentIntentId: paymentIntentId,
    restaurantId: 3, customerId: 7, stripeChargeMinor: 1500, currency: "USD" };
  const fields = Object.fromEntries(Object.keys(row).map(k => [k, k]));
  const eq = (field, value) => r => r[field] === value;
  const ne = (field, value) => r => r[field] !== value;
  const inArray = (field, values) => r => values.includes(r[field]);
  const and = (...conditions) => r => conditions.every(c => c(r));
  const refunds = [], cancels = [], notifications = [];
  let fail = failRefund, currentIntentStatus = intentStatus;
  let ledger = [...existingRefunds];
  let raceOnPaid = false;
  const db = {
    select: () => ({ from: () => ({ where: predicate => ({
      limit: async () => predicate(row) ? [{ ...row }] : [],
      orderBy: () => ({ limit: async () => predicate(row) ? [{ ...row }] : [] }),
    }) }) }),
    update: () => ({ set: values => ({ where: predicate => {
      if (raceOnPaid && values.paymentStatus === "paid") {
        raceOnPaid = false;
        row.status = "cancelled";
        row.paymentStatus = "refund_pending";
      }
      const updated = predicate(row) ? [{ ...Object.assign(row, values) }] : [];
      const result = Promise.resolve(updated);
      result.returning = async () => updated;
      return result;
    } }) }),
    insert: () => ({ values: async value => { notifications.push(value); } }),
  };
  const stripe = {
    paymentIntents: {
      retrieve: async () => ({ status: currentIntentStatus, amount_received: currentIntentStatus === "succeeded" ? 1500 : 0 }),
      cancel: async (id, _params, options) => {
        cancels.push({ id, options }); currentIntentStatus = "canceled";
        return { status: "canceled", amount_received: 0 };
      },
    },
    refunds: {
      list: async () => ({ data: ledger, has_more: false }),
      create: async (params, options) => {
        refunds.push({ params, options });
        if (fail) throw new Error("temporary Stripe failure");
        const result = { id: "re_reservation", status: refundStatus, amount: 1500 };
        ledger.push(result);
        return result;
      },
    },
  };
  const modules = {
    // These refund regressions must not initiate a new seller settlement.
    "./moduleSellerSettlement": {
      modulePayoutsEnabled: () => false,
      prepareModulePayout: async () => { throw new Error("Unexpected settlement in refund path"); },
      storeModulePayout: async () => { throw new Error("Unexpected settlement in refund path"); },
    },
    "./moduleSellerPayoutPolicy": {},
    "drizzle-orm": { eq, ne, inArray, and, asc: x => x, sql: () => ({}) },
    "node:crypto": require("node:crypto"),
    "@workspace/db": { db, restaurantReservationsTable: fields, restaurantOrdersTable: {}, restaurantNotificationsTable: {} },
    "./stripeClient": { getStripeClient: async () => stripe },
    "./logger": { logger: { error() {}, warn() {}, info() {} } },
    "./restaurantStripeCharge": {},
    "./restaurantOrderStock": {},
  };
  const source = fs.readFileSync(path.join(__dirname, "restaurantStripe.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  });
  return { exports, row, refunds, cancels, notifications, recover: () => { fail = false; },
    race: () => { raceOnPaid = true; } };
}

test("paid cancelled reservation refunds once, then retries without a second charge or notification", async () => {
  const h = harness();
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.row.paymentStatus, "refunded");
  assert.equal(h.refunds.length, 1);
  assert.equal(h.refunds[0].options.idempotencyKey, "restaurant-reservation-refund-pi_reservation");
  await h.exports.refundCancelledRestaurantReservation(9);
  await h.exports.markRestaurantReservationPaidFromStripe("pi_reservation", 1500, "usd");
  assert.equal(h.refunds.length, 1);
  assert.equal(h.notifications.length, 1);
});

test("transient failure leaves a durable pending refund; retry uses the same key", async () => {
  const h = harness({ failRefund: true });
  await assert.rejects(h.exports.refundCancelledRestaurantReservation(9), /temporary Stripe failure/);
  assert.equal(h.row.paymentStatus, "refund_pending");
  assert.equal(h.notifications.length, 0);
  h.recover();
  await h.exports.retryPendingRestaurantReservationRefunds();
  assert.equal(h.row.paymentStatus, "refunded");
  assert.deepEqual(h.refunds[0], h.refunds[1]);
});

test("pending refund is not marked refunded or recreated; successful webhook completes it", async () => {
  const h = harness({ refundStatus: "pending" });
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.row.paymentStatus, "refund_pending");
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.refunds.length, 1);
  await h.exports.markRestaurantReservationRefundedFromStripe("pi_reservation");
  assert.equal(h.row.paymentStatus, "refunded");
});

test("failed refund does not falsely report success", async () => {
  const h = harness({ refundStatus: "failed" });
  await assert.rejects(h.exports.refundCancelledRestaurantReservation(9), /administrator review/);
  assert.equal(h.row.paymentStatus, "refund_pending");
  assert.equal(h.notifications.length, 0);
});

test("an uncollected PaymentIntent is cancelled, not refunded", async () => {
  const h = harness({ paymentStatus: "requires_payment", intentStatus: "requires_payment_method" });
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.row.paymentStatus, "canceled");
  assert.equal(h.cancels.length, 1);
  assert.equal(h.refunds.length, 0);
});

test("a late successful payment after cancellation is refunded rather than marked paid", async () => {
  const h = harness({ paymentStatus: "canceled" });
  await h.exports.markRestaurantReservationPaidFromStripe("pi_reservation", 1500, "usd");
  assert.equal(h.row.paymentStatus, "refunded");
  assert.equal(h.notifications.some(n => n.type === "reservation_paid"), false);
});

test("a cancellation that races a successful-payment webhook is not overwritten", async () => {
  const h = harness({ status: "pending", paymentStatus: "requires_payment" });
  h.race();
  await h.exports.markRestaurantReservationPaidFromStripe("pi_reservation", 1500, "usd");
  assert.equal(h.row.status, "cancelled");
  assert.equal(h.row.paymentStatus, "refunded");
});

test("already-refunded Stripe payment is reconciled without another refund", async () => {
  const h = harness({ existingRefunds: [{ status: "succeeded", amount: 1500 }] });
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.row.paymentStatus, "refunded");
  assert.equal(h.refunds.length, 0);
});

test("missing reference for paid reservation is never reported refunded", async () => {
  const h = harness({ paymentIntentId: null });
  await assert.rejects(h.exports.refundCancelledRestaurantReservation(9), /reference missing/);
  assert.equal(h.row.paymentStatus, "refund_pending");
  assert.equal(h.refunds.length, 0);
});

test("confirmed reservation cannot be refunded by cancellation worker", async () => {
  const h = harness({ status: "confirmed" });
  await h.exports.refundCancelledRestaurantReservation(9);
  assert.equal(h.row.paymentStatus, "paid");
  assert.equal(h.refunds.length, 0);
});
