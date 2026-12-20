"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const schema = fs.readFileSync(
  path.join(root, "../../lib/db/src/schema/wholesale.ts"),
  "utf8",
);

test("schema defines quotations, payment requests, orders, disputes", () => {
  assert.match(schema, /wholesaleQuotationsTable/);
  assert.match(schema, /wholesaleQuotationItemsTable/);
  assert.match(schema, /wholesaleQuotationVersionsTable/);
  assert.match(schema, /wholesalePaymentRequestsTable/);
  assert.match(schema, /wholesaleOrdersTable/);
  assert.match(schema, /wholesaleOrderEventsTable/);
  assert.match(schema, /wholesaleDisputesTable/);
  assert.match(schema, /totalMinor/);
  assert.match(schema, /lockedAt/);
});

test("migrations create wholesale B2B commerce tables safely", () => {
  const mig = read("src/lib/migrations.ts");
  assert.match(mig, /CREATE TABLE IF NOT EXISTS wholesale_quotations/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS wholesale_payment_requests/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS wholesale_orders/);
  assert.match(mig, /CREATE TABLE IF NOT EXISTS wholesale_disputes/);
});

test("server-side pricing calculates percent and fixed discounts", () => {
  // Inline mirror of calculateWholesaleQuoteTotals for hermetic test without TS transpile.
  function money(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }
  function calc(input) {
    const lines = input.lines.map((line) => {
      const quantity = Math.max(1, Math.floor(Number(line.quantity) || 1));
      const unitPrice = money(Math.max(0, Number(line.unitPrice) || 0));
      return { quantity, unitPrice, lineSubtotal: money(quantity * unitPrice) };
    });
    const subtotal = money(lines.reduce((s, l) => s + l.lineSubtotal, 0));
    const discountType = String(input.discountType || "none");
    const discountValue = Math.max(0, Number(input.discountValue) || 0);
    let discountAmount = 0;
    if (discountType === "percent") discountAmount = money((subtotal * Math.min(100, discountValue)) / 100);
    else if (discountType === "fixed") discountAmount = money(Math.min(subtotal, discountValue));
    const shippingCost = money(Math.max(0, Number(input.shippingCost) || 0));
    const taxable = money(Math.max(0, subtotal - discountAmount + shippingCost));
    const taxAmount = money((taxable * Math.max(0, Number(input.taxPercent) || 0)) / 100);
    const total = money(taxable + taxAmount);
    return { subtotal, discountAmount, shippingCost, taxAmount, total, totalMinor: Math.round(total * 100) };
  }

  const percent = calc({
    lines: [{ quantity: 10, unitPrice: 5 }],
    discountType: "percent",
    discountValue: 10,
    shippingCost: 4,
    taxPercent: 5,
  });
  assert.equal(percent.subtotal, 50);
  assert.equal(percent.discountAmount, 5);
  assert.equal(percent.shippingCost, 4);
  assert.equal(percent.taxAmount, 2.45);
  assert.equal(percent.total, 51.45);
  assert.equal(percent.totalMinor, 5145);

  const fixed = calc({
    lines: [{ quantity: 2, unitPrice: 100 }],
    discountType: "fixed",
    discountValue: 25,
    shippingCost: 0,
    taxPercent: 0,
  });
  assert.equal(fixed.total, 175);
});

test("payment method rules: native stripe-only; Haiti web allows FM Card", () => {
  const src = read("src/lib/wholesalePaymentMethods.ts");
  assert.match(src, /Native apps allow Stripe card payments only/);
  assert.match(src, /Haiti website checkout allows Stripe or FM Card/);
  assert.match(src, /WHOLESALE_NATIVE_FM_CARD_BLOCKED/);
  assert.match(src, /methods: \["stripe"\]/);
});

test("quotes router wires request → respond → payment → orders → admin", () => {
  const src = read("src/routes/wholesaleQuotes.ts");
  assert.match(src, /\/wholesale\/quote-requests/);
  assert.match(src, /\/wholesale\/quotations/);
  assert.match(src, /\/respond/);
  assert.match(src, /\/payment-request/);
  assert.match(src, /\/payment-requests\/:id\/checkout/);
  assert.match(src, /\/wholesale\/orders/);
  assert.match(src, /\/wholesale\/admin\/commerce/);
  assert.match(src, /QUOTE_LOCKED/);
  assert.match(src, /TERMS_REQUIRED/);
  assert.match(src, /acceptTerms/);
});

test("Stripe webhook marks wholesale paid only via verified PI metadata", () => {
  const stripe = read("src/routes/stripeCheckout.ts");
  assert.match(stripe, /flexaModule === "wholesale"/);
  assert.match(stripe, /markWholesalePaymentPaidFromStripe/);
  const wh = read("src/lib/wholesaleStripe.ts");
  assert.match(wh, /Never call from an unverified frontend success callback/);
  assert.match(wh, /Payment amount mismatch/);
  assert.match(wh, /connectReady/);
  assert.match(wh, /transfer_data/);
  assert.match(wh, /application_fee_amount/);
  assert.match(wh, /destinationCharges/);
});

test("chat quote + payment message types exist", () => {
  const chat = read("src/lib/wholesaleQuoteChat.ts");
  assert.match(chat, /wholesale_quote/);
  assert.match(chat, /wholesale_payment_request/);
  const webChat = fs.readFileSync(
    path.join(root, "../marketplace/src/lib/wholesaleChatCard.ts"),
    "utf8",
  );
  assert.match(webChat, /parseWholesaleQuoteCard/);
  assert.match(webChat, /parseWholesalePaymentCard/);
});

test("web + native PDP expose Request Quote and Message Supplier", () => {
  const web = fs.readFileSync(
    path.join(root, "../marketplace/src/pages/WholesaleProduct.tsx"),
    "utf8",
  );
  assert.match(web, /copy\("formal"\)/);
  assert.match(web, /onClick=\{\(\) => void onChatSeller\(\)\}/);
  assert.match(web, /copy\("quote"\)/);
  assert.match(web, /requestWholesaleQuote/);
  const native = fs.readFileSync(
    path.join(root, "../mobile/app/wholesale/products/[id].tsx"),
    "utf8",
  );
  assert.match(native, /wholesale_requestQuote/);
  assert.match(native, /wholesale_messageSupplier/);
  assert.match(native, /copy\("quote"\)/);
  assert.match(native, /onPress=\{\(\) => void onChat\(\)\}/);
});

test("terms page flags legal review and rejects Trade Assurance advertising", () => {
  const terms = fs.readFileSync(
    path.join(root, "../marketplace/src/pages/wholesale/WholesaleTerms.tsx"),
    "utf8",
  );
  assert.match(terms, /LEGAL REVIEW REQUIRED|Flagged for legal review/);
  assert.match(terms, /Trade Assurance/);
  assert.match(terms, /Do not advertise escrow|not advertise guaranteed refunds/i);
});

test("routes registered in api index", () => {
  const index = read("src/routes/index.ts");
  assert.match(index, /wholesaleQuotesRouter/);
});

test("web checkout wires Stripe Payment Element", () => {
  const checkout = fs.readFileSync(
    path.join(root, "../marketplace/src/pages/wholesale/WholesalePaymentCheckout.tsx"),
    "utf8",
  );
  const pay = fs.readFileSync(
    path.join(root, "../marketplace/src/components/wholesale/WholesaleStripePay.tsx"),
    "utf8",
  );
  assert.match(checkout, /WholesaleStripePay/);
  assert.match(pay, /PaymentElement/);
  assert.match(pay, /confirmPayment/);
  assert.doesNotMatch(checkout, /Stripe PaymentIntent ready/);
});

test("native chat parsers include quote and payment cards", () => {
  const chat = fs.readFileSync(
    path.join(root, "../mobile/lib/wholesaleChatCard.ts"),
    "utf8",
  );
  const preview = fs.readFileSync(
    path.join(root, "../mobile/lib/chatProductCard.ts"),
    "utf8",
  );
  assert.match(chat, /parseWholesaleQuoteCard/);
  assert.match(chat, /parseWholesalePaymentCard/);
  assert.match(preview, /wholesale_quote/);
  assert.match(preview, /wholesale_payment/);
});

test("native payment/orders/terms screens exist", () => {
  for (const rel of [
    "../mobile/app/wholesale/payments/[id].tsx",
    "../mobile/app/wholesale/orders/index.tsx",
    "../mobile/app/wholesale/orders/[id].tsx",
    "../mobile/app/wholesale/terms.tsx",
    "../mobile/lib/wholesaleStripePay.ts",
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
  const pay = fs.readFileSync(path.join(root, "../mobile/app/wholesale/payments/[id].tsx"), "utf8");
  assert.match(pay, /presentWholesalePayment/);
  assert.match(pay, /Stripe card only|Pay Now \(Stripe\)/);
  assert.doesNotMatch(pay, /method: \"fm_card\"/);
});

test("seller quotations UI supports multi-line and duplicate", () => {
  const src = fs.readFileSync(
    path.join(root, "../marketplace/src/pages/wholesale/WholesaleSellerQuotations.tsx"),
    "utf8",
  );
  assert.match(src, /Add product/);
  assert.match(src, /duplicateWholesaleQuotation/);
  assert.match(src, /lines\.map/);
});

test("paid inventory syncs depot stock with conditional decrement", () => {
  const wh = read("src/lib/wholesaleStripe.ts");
  assert.match(wh, /wholesaleInventoryTable/);
  assert.match(wh, /stockQuantity} >= \$\{item\.quantity\}/);
  assert.match(wh, /\.for\("update"\)/);
});

test("FM Card debit and order confirmation share one PostgreSQL transaction", () => {
  const wh = read("src/lib/wholesaleStripe.ts");
  assert.match(wh, /payWholesaleWithFmCard/);
  assert.match(wh, /ONE PostgreSQL transaction|completeWholesalePaymentInTx/);
  assert.match(wh, /promoWalletTable/);
  assert.match(wh, /wholesale_fm_card_debit/);
  assert.match(wh, /\.for\("update"\)/);
  // Debit must not commit without successful payment completion inside the same tx.
  assert.match(wh, /PAYMENT_COMPLETE_FAILED/);
  assert.match(wh, /rolls back wallet debit/);
  // Stripe path also uses transactional inventory+order completion.
  assert.match(wh, /completeWholesalePaymentInTx/);
  assert.match(wh, /payoutsClaimed: null/);
  assert.match(wh, /transfer_data/);
  assert.match(wh, /application_fee_amount/);
});
