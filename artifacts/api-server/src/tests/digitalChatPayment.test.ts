import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import Stripe from "stripe";
import {
  applyPaidTransition,
  clientChargeCents,
  buildCheckoutSessionDraft,
  createStripeCheckoutSession,
  parsePaymentRequestInput,
  paymentReceiptMessageText,
  paymentRequestMessageText,
  stripeChatIdempotencyKey,
  verifyStripeWebhookPayload,
  type CheckoutSessionDraft,
} from "../lib/digitalChatPayment";

const root = join(__dirname, "..");

describe("digital chat Stripe payment", () => {
  it("validates order, amount, currency, description, and idempotency key", () => {
    expect(parsePaymentRequestInput({
      orderId: 12,
      amountCents: 2500,
      currency: "usd",
      description: "Site web",
    }, "pay-key-01").ok).toBe(true);

    expect(parsePaymentRequestInput({
      serviceId: 4,
      amountCents: 2500,
      currency: "DOP",
      description: "App",
      idempotencyKey: "pay-key-02",
    }).ok).toBe(true);

    expect(parsePaymentRequestInput({
      amountCents: 2500,
      currency: "USD",
      description: "App",
      idempotencyKey: "pay-key-03",
    }).ok).toBe(false);

    expect(parsePaymentRequestInput({
      orderId: 12,
      amountCents: 2500,
      currency: "EUR",
      description: "App",
      idempotencyKey: "pay-key-04",
    }).ok).toBe(false);
  });

  it("creates a Checkout Session with payment metadata and an idempotency key", async () => {
    const draft = buildCheckoutSessionDraft({
      paymentRequestId: 9,
      orderId: 44,
      conversationId: 18,
      providerId: 3,
      clientId: 7,
      serviceId: 2,
      amountCents: 2500,
      currency: "USD",
      description: "Développement web",
      origin: "https://flexamarket.com",
    });
    expect(draft.mode).toBe("payment");
    expect(draft.line_items[0]?.price_data.unit_amount).toBe(2500);
    expect(draft.line_items[0]?.price_data.currency).toBe("usd");
    expect(draft.metadata).toMatchObject({
      orderId: "44",
      conversationId: "18",
      providerId: "3",
      clientId: "7",
      serviceId: "2",
      paymentRequestId: "9",
      flexaModule: "services_chat_payment",
    });
    expect(draft.success_url).toContain("/messages/18");
    expect(draft.cancel_url).toContain("payment=cancel");

    const calls: Array<{ draft: CheckoutSessionDraft; key?: string }> = [];
    const session = await createStripeCheckoutSession(
      draft,
      stripeChatIdempotencyKey(3, "pay-key-01"),
      {
        checkout: {
          sessions: {
            create: async (params, options) => {
              calls.push({ draft: params, key: options?.idempotencyKey });
              return { id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" };
            },
          },
        },
      },
    );
    expect(session.url).toContain("checkout.stripe.com");
    expect(calls).toHaveLength(1);
    expect(calls[0]?.key).toBe("digital-chat-pay-3-pay-key-01");
  });

  it("rejects an invalid Stripe webhook signature with 400", async () => {
    const payload = JSON.stringify({ id: "evt_test", object: "event", type: "checkout.session.completed" });
    const missing = await verifyStripeWebhookPayload(payload, undefined, "whsec_test");
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.status).toBe(400);

    const invalid = await verifyStripeWebhookPayload(payload, "t=1,v1=deadbeef", "whsec_test");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.status).toBe(400);

    const stripe = new Stripe("sk_test_webhook_verify", { apiVersion: "2024-06-20" as any });
    const header = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_test",
    });
    const valid = await verifyStripeWebhookPayload(payload, header, "whsec_test");
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.event.id).toBe("evt_test");
  });

  it("lets the client pay the full remaining amount or a partial amount", () => {
    expect(clientChargeCents({ remainingCents: 18000, mode: "full" })).toEqual({ ok: true, amountCents: 18000 });
    expect(clientChargeCents({ remainingCents: 18000, mode: "partial", amountCents: 5000 })).toEqual({ ok: true, amountCents: 5000 });
    expect(clientChargeCents({ remainingCents: 18000, mode: "partial", amountCents: 17980 }).ok).toBe(false);
    expect(clientChargeCents({ remainingCents: 18000, mode: "partial", amountCents: 20000 }).ok).toBe(false);
  });

  it("sends one receipt and ignores a replayed paid webhook", () => {
    const first = applyPaidTransition({ status: "pending", receiptCount: 0 });
    expect(first).toEqual({ status: "paid", receiptCount: 1, receiptSent: true });
    const replay = applyPaidTransition({ status: first.status, receiptCount: first.receiptCount });
    expect(replay.receiptSent).toBe(false);
    expect(replay.receiptCount).toBe(1);

    const pending = paymentRequestMessageText({
      orderId: 44,
      amountCents: 2500,
      currency: "USD",
      description: "Développement web",
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_1",
      status: "pending",
    });
    expect(pending).toContain("En attente");
    expect(pending).toContain("https://checkout.stripe.com/c/pay/cs_test_1");

    const paid = paymentRequestMessageText({
      orderId: 44,
      amountCents: 2500,
      currency: "USD",
      description: "Développement web",
      checkoutUrl: "https://checkout.stripe.com/c/pay/cs_test_1",
      status: "paid",
    });
    expect(paid).toContain("Payé");
    expect(paid).not.toContain("En attente");

    const receipt = paymentReceiptMessageText({
      orderId: 44,
      amountCents: 2500,
      currency: "USD",
      paidAt: new Date("2026-12-26T12:00:00.000Z"),
      receiptUrl: "https://pay.stripe.com/receipts/test",
    });
    expect(receipt).toContain("Commande FS-44");
    expect(receipt).toContain("25.00 USD");
    expect(receipt).toContain("Payé");
    expect(receipt).toContain("https://pay.stripe.com/receipts/test");
  });

  it("wires the provider route, raw webhook, and env-only Stripe secrets", () => {
    const route = readFileSync(join(root, "routes/digitalChatPayments.ts"), "utf8");
    const app = readFileSync(join(root, "app.ts"), "utf8");
    const webhook = readFileSync(join(root, "routes/stripeCheckout.ts"), "utf8");
    const lib = readFileSync(join(root, "lib/digitalChatPayment.ts"), "utf8");
    expect(route).toContain("/chat/:conversationId/payment-requests");
    expect(route).toContain("requireAuth");
    expect(app).toContain('"/api/webhooks/stripe"');
    expect(app).toContain("express.raw");
    expect(webhook).toContain("handleDigitalChatStripeEvent");
    expect(webhook).toContain("constructEvent");
    expect(lib).toContain("STRIPE_SECRET_KEY");
    expect(lib).not.toMatch(/sk_live_/);
    expect(lib).toContain("receipt_message_id IS NULL");
  });
});
