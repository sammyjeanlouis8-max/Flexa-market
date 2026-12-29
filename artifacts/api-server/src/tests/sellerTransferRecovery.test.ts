import { expect, it, vi } from "vitest";
import type Stripe from "stripe";
import {
  purchaseShares,
  recoveryTarget,
  reverseSellerTransfer,
} from "../lib/sellerTransferRecovery";

it("allocates partial and full loss across two sellers without duplicating cents", () => {
  const orders = [
    { id: 1, amount: 25, buyerTotal: null },
    { id: 2, amount: 75, buyerTotal: null },
  ];
  expect([...purchaseShares(orders, 1001).values()]).toEqual([250, 751]);
  expect([...purchaseShares(orders, 10000).values()]).toEqual([2500, 7500]);
  expect(recoveryTarget(2250, 250, 2500)).toBe(225);
  expect(recoveryTarget(6750, 751, 7500)).toBe(676);
  expect(recoveryTarget(6750, 7500, 7500)).toBe(6750);
  expect(recoveryTarget(6750, 15000, 7500)).toBe(6750);
  expect(() => recoveryTarget(6750, 10, 0)).toThrow();
});

it("refuses an unrelated destination and an unexplained prior debit", async () => {
  const transfer = {
    id: "tr",
    amount: 100,
    currency: "usd",
    metadata: { transactionId: "1" },
    transfer_group: "FM_ESCROW_1",
    destination: "acct_other",
    amount_reversed: 10,
  };
  const createReversal = vi.fn();
  const stripe = {
    transfers: { retrieve: async () => transfer, createReversal },
  } as unknown as Stripe;
  const plan = {
    orderId: 1,
    account: "acct",
    transferId: "tr",
    original: 100,
    recovered: 0,
    amount: 50,
    key: "key",
  };
  await expect(reverseSellerTransfer(stripe, plan)).rejects.toThrow("mismatch");
  transfer.destination = "acct";
  await expect(reverseSellerTransfer(stripe, plan)).rejects.toThrow(
    "Unreconciled",
  );
  expect(createReversal).not.toHaveBeenCalled();
});
