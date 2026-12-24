import { describe, expect, it } from "vitest";
import {
  matchingSellerTransfer,
  sellerSettlementUsd,
  sellerTransferParams,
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
