import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { digitalOrderTransition, digitalPayoutRoute, digitalSettlementAmount } from "../lib/digitalOrderSettlementPolicy";
import { verifyDigitalSettlementPayments, releaseDigitalOrderSettlement } from "../lib/digitalOrderSettlement";

const base = { role: "buyer" as const, current: "delivered", next: "completed", payment: "paid", hasPaymentRequest: true, openDispute: false };
const order = { id: 12, seller_id: 9, buyer_id: 8, buyer_accepted_at: new Date(), status: "completed",
  payment_status: "paid", amount_cents: 1000, currency: "USD", commission_cents: 150, seller_net_cents: 850 };
const session = { stripe_session_id: "pi_qa", payment_request_id: 14, amount_cents: 1000,
  refunded_cents: 0, provider_id: 9, client_id: 8, currency: "USD" };
const intent = { id: "pi_qa", status: "succeeded", amount_received: 1000, currency: "usd",
  metadata: { flexaModule: "services_chat_payment", orderId: "12", providerId: "9", clientId: "8", paymentRequestId: "14" },
  latest_charge: { id: "ch_qa", paid: true, captured: true, disputed: false, amount_captured: 1000, amount_refunded: 0 } };
function mockStripe(overrides: Record<string, unknown> = {}, refunds = { has_more: false, data: [] as unknown[] }) {
  return { paymentIntents: { retrieve: vi.fn(async () => ({...intent, ...overrides})) },
    checkout: { sessions: { retrieve: vi.fn(async () => ({ payment_status: "paid", amount_total: 1000, payment_intent: "pi_qa" })) } },
    refunds: { list: vi.fn(async () => refunds) },
    transfers: { create: vi.fn(), list: vi.fn() },
  } as unknown as Stripe;
}

describe("digital settlement authorization", () => {
  it("allows the buyer to accept delivery, never the seller", () => {
    expect(digitalOrderTransition(base)).toBe("allow");
    expect(digitalOrderTransition({...base, role: "seller"})).toBe("deny");
    expect(digitalOrderTransition({...base, current: "in_progress"})).toBe("deny");
    expect(digitalOrderTransition({...base, openDispute: true})).toBe("deny");
    expect(digitalOrderTransition({...base, payment: "partial"})).toBe("deny");
    expect(digitalOrderTransition({...base, payment: "unpaid"})).toBe("deny");
  });
  it("permits seller delivery and buyer revision, not arbitrary reopening", () => {
    expect(digitalOrderTransition({...base, role: "seller", current: "confirmed", next: "delivered"})).toBe("allow");
    expect(digitalOrderTransition({...base, next: "revision_requested"})).toBe("allow");
    expect(digitalOrderTransition({...base, current: "completed", next: "in_progress"})).toBe("deny");
    expect(digitalOrderTransition({...base, current: "cancelled", next: "delivered", role: "seller"})).toBe("deny");
    expect(digitalOrderTransition({...base, current: "completed"})).toBe("replay");
  });
  it("prevents cancellation of paid or pending-charge orders", () => {
    expect(digitalOrderTransition({...base, current: "in_progress", next: "cancelled"})).toBe("deny");
    expect(digitalOrderTransition({...base, current: "in_progress", next: "cancelled", payment: "unpaid"})).toBe("deny");
    expect(digitalOrderTransition({...base, current: "in_progress", next: "cancelled", payment: "unpaid", hasPaymentRequest: false})).toBe("allow");
  });
  it("uses country and frozen commission, not mutable client inputs", () => {
    for (const country of ["HT", "Haiti", "Haïti", "Ayiti"]) expect(digitalPayoutRoute(country)).toBe("fm_wallet");
    expect(digitalPayoutRoute("US")).toBe("stripe_connect");
    expect(digitalPayoutRoute("")).toBeNull();
    expect(digitalSettlementAmount({gross: 1000, commission: 150, net: 850})).toBe(850);
    expect(() => digitalSettlementAmount({gross: 1000, commission: 0, net: 850})).toThrow();
    expect(() => digitalSettlementAmount({gross: 1000, commission: null, net: null})).toThrow();
  });
});

describe("digital settlement capture reconciliation", () => {
  it("verifies a captured payment intent", async () => {
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [session])).resolves.toBeUndefined();
  });
  it("verifies checkout through its payment intent", async () => {
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [{...session, stripe_session_id: "cs_qa"}])).resolves.toBeUndefined();
  });
  it("rejects foreign parties, mismatched metadata and unpaid charge", async () => {
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [{...session, provider_id: 1}])).rejects.toThrow();
    await expect(verifyDigitalSettlementPayments(mockStripe({metadata: {...intent.metadata, orderId: "99"}}), order, [session])).rejects.toThrow();
    await expect(verifyDigitalSettlementPayments(mockStripe({status: "processing"}), order, [session])).rejects.toThrow();
  });
  it("rejects disputes, prior transfers and unexpected refunds", async () => {
    for (const charge of [{...intent.latest_charge, disputed: true}, {...intent.latest_charge, transfer: "tr_qa"}, {...intent.latest_charge, amount_refunded: 100}]) {
      await expect(verifyDigitalSettlementPayments(mockStripe({latest_charge: charge}), order, [session])).rejects.toThrow();
    }
  });
  it("rejects duplicate or insufficient captured payments", async () => {
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [session, session])).rejects.toThrow();
    await expect(verifyDigitalSettlementPayments(mockStripe(), {...order, amount_cents: 2000}, [session])).rejects.toThrow();
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [])).rejects.toThrow();
  });
  it("requires a succeeded excess refund and exact net amount", async () => {
    const charge = {...intent.latest_charge, amount_refunded: 100, amount_captured: 1100};
    const excess = {...session, amount_cents: 1100, refunded_cents: 100};
    const updated = { amount_received: 1100, latest_charge: charge };
    await expect(verifyDigitalSettlementPayments(mockStripe(updated, {has_more:false,data:[{amount:100,status:"succeeded"}]}), order, [excess])).resolves.toBeUndefined();
    await expect(verifyDigitalSettlementPayments(mockStripe(updated, {has_more:false,data:[{amount:100,status:"pending"}]}), order, [excess])).rejects.toThrow();
  });
  it("does not attempt payout when operational gate is disabled", async () => {
    vi.stubEnv("DIGITAL_SERVICE_PAYOUTS_ENABLED", "false");
    const stripe = mockStripe();
    try {
      await releaseDigitalOrderSettlement(order.id, stripe);
      expect(stripe.transfers.create).not.toHaveBeenCalled();
    } finally { vi.unstubAllEnvs(); }
  });
});

describe("FM Card settlement proof", () => {
  const ref = "fm_digital_14_qa";
  const walletSession = {...session, stripe_session_id: ref, payment_method:"fm_card"};
  const debit = { payment_ref:ref, user_id:order.buyer_id, amount_usd:-10, type:"digital_fm_card_debit", status:"completed" };
  it("reconciles a real completed wallet debit without Stripe charge", async () => {
    const stripe = mockStripe();
    await expect(verifyDigitalSettlementPayments(stripe, order, [walletSession], [debit])).resolves.toBeUndefined();
    expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled();
  });
  it("fails closed for missing, foreign, changed or duplicate debit evidence", async () => {
    for (const proofs of [[], [{...debit, user_id:99}], [{...debit, amount_usd:-9}], [{...debit, status:"pending"}], [debit,debit]]) {
      await expect(verifyDigitalSettlementPayments(mockStripe(), order, [walletSession], proofs)).rejects.toThrow();
    }
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [walletSession,walletSession], [debit])).rejects.toThrow();
    await expect(verifyDigitalSettlementPayments(mockStripe(), order, [{...walletSession, refunded_cents:50}], [debit])).rejects.toThrow();
  });
  it("reconciles a mixed Stripe and wallet partial payment", async () => {
    const halfWallet = {...walletSession, amount_cents:500};
    const halfStripe = {...session, amount_cents:500};
    const stripe = mockStripe({amount_received:500, latest_charge:{...intent.latest_charge, amount_captured:500}});
    await expect(verifyDigitalSettlementPayments(stripe, order, [halfWallet,halfStripe], [{...debit, amount_usd:-5}])).resolves.toBeUndefined();
  });
});
