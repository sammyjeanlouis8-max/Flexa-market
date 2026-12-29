import { describe, expect, it } from "vitest";
import {
  matchingSellerTransfer,
  sellerSettlementUsd,
  sellerTransferParams,
  verifiedTransferSource,
} from "../lib/escrowSettlement";

describe("market seller settlement", () => {
  const sale = {
    amount: 100,
    sellerEarnings: 91,
    deliveryMethod: "self_delivery",
    deliveryFeeUsd: 8,
  };
  it("adds 80% of a direct seller fee on the original payment rail", () => {
    expect(sellerSettlementUsd(sale)).toBe(97.4);
    expect(sellerSettlementUsd({ ...sale, deliveryFeeUsd: 8.13 })).toBe(97.5);
    expect(sellerSettlementUsd({ ...sale, deliveryFeeUsd: null })).toBe(91);
  });
  it.each(["pickup", "car", "motorcycle", "UPS"])(
    "does not add a driver fee for %s",
    (deliveryMethod) => {
      expect(sellerSettlementUsd({ ...sale, deliveryMethod })).toBe(91);
    },
  );
  it("rejects invalid amounts", () => {
    expect(() =>
      sellerSettlementUsd({ ...sale, deliveryFeeUsd: -1 }),
    ).toThrow();
    expect(() =>
      sellerSettlementUsd({ ...sale, sellerEarnings: NaN }),
    ).toThrow();
  });
  const params = sellerTransferParams(42, "acct_seller", 97.4);
  const t = { ...params, id: "tr_one", reversed: false, amount_reversed: 0 };
  it("accepts an existing matching transfer exactly once", () => {
    expect(params.amount).toBe(9740);
    expect(matchingSellerTransfer([], params)).toBeNull();
    expect(matchingSellerTransfer([t], params)).toBe(t.id);
    expect(
      matchingSellerTransfer(
        [{ ...t, destination: { id: t.destination } }],
        params,
      ),
    ).toBe(t.id);
    expect(() => matchingSellerTransfer([t, t], params)).toThrow();
  });
  it.each([
    { amount: 9100 },
    { destination: "acct_other" },
    { currency: "cad" },
    { reversed: true },
    { amount_reversed: 5 },
    { transfer_group: "other" },
  ])("holds mismatched transfer %j", (change) => {
    expect(() =>
      matchingSellerTransfer([{ ...t, ...change }], params),
    ).toThrow();
  });
});

describe("seller transfer source charge", () => {
  const transfer = sellerTransferParams(42, "acct_seller", 91);
  const charge = { id: "ch_test", currency: "usd", amount: 10300, amount_captured: 10300,
    amount_refunded: 0, paid: true, captured: true, disputed: false };
  const input = { paymentStatus: "succeeded", paymentCurrency: "usd", amountReceived: 10300,
    charge, expectedPaymentCents: 10300, transfer };
  it("ties the seller transfer to the successful original charge", () => {
    expect(verifiedTransferSource(input)).toBe("ch_test");
  });
  it.each([
    { amount_refunded: 1 }, { disputed: true }, { paid: false }, { captured: false },
    { amount_captured: 9000 }, { amount_captured: 10000 },
    { amount_captured: 10301 }, { amount_captured: NaN }, { amount_captured: 10300.5 },
    { currency: "cad" }, { amount: 9000 },
  ])("holds an unsafe source charge: %j", (change) => {
    expect(() => verifiedTransferSource({ ...input, charge: { ...charge, ...change } })).toThrow();
  });
  it("holds missing or mismatched payment references", () => {
    expect(() => verifiedTransferSource({ ...input, charge: null })).toThrow();
    expect(() => verifiedTransferSource({ ...input, paymentStatus: "processing" })).toThrow();
    expect(() => verifiedTransferSource({ ...input, amountReceived: 10299 })).toThrow();
    expect(() => verifiedTransferSource({ ...input, expectedPaymentCents: 10299 })).toThrow();
  });
});
