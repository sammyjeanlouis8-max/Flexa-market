import { expect, it, vi } from "vitest";
import { createWholesalePaymentIntent } from "../lib/wholesaleStripe";

const { seller, retrieve, create, update } = vi.hoisted(() => ({
  seller: vi.fn(),
  retrieve: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@workspace/db", async original => ({
  ...await original<typeof import("@workspace/db")>(),
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: seller }) }) }),
    update: () => ({ set: () => ({ where: update }) }),
  },
}));
vi.mock("../lib/stripeClient", () => ({
  getStripeClient: async () => ({ accounts: { retrieve }, paymentIntents: { create } }),
}));

it("checks destination readiness before a wholesale charge and preserves the existing application fee", async () => {
  const input = {
    paymentRequestId: 8, amountMinor: 10000, currency: "USD",
    buyerId: 1, sellerId: 2, quotationId: 3, idempotencyKey: "example",
  };
  const account = { country: "US", details_submitted: true, payouts_enabled: true, capabilities: { transfers: "active" } };
  seller.mockResolvedValue([{ country: "US", stripeAccountId: "acct_test", stripeAccountStatus: "active" }]);
  for (const patch of [{ country: "DO" }, { payouts_enabled: false }]) {
    retrieve.mockResolvedValueOnce({ ...account, ...patch });
    expect(await createWholesalePaymentIntent(input)).toMatchObject({
      paymentIntentId: null, destinationCharges: false, clientSecret: null,
    });
    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  }
  retrieve.mockResolvedValueOnce(account);
  create.mockResolvedValueOnce({ id: "pi_example" });
  expect(await createWholesalePaymentIntent(input)).toMatchObject({ destinationCharges: true });
  expect(create).toHaveBeenCalledWith(expect.objectContaining({
    amount: 10000, currency: "usd", transfer_data: { destination: "acct_test" }, application_fee_amount: 700,
  }), { idempotencyKey: "wholesale-pay-example" });
  expect(update).toHaveBeenCalledOnce();
});
