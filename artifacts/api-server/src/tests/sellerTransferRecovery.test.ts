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

it("rejects a shared group from another payment before any debit", async () => {
  const createReversal = vi.fn();
  const stripe = {
    transfers: {
      retrieve: async () => ({
        id: "tr",
        amount: 900,
        currency: "usd",
        metadata: { transactionId: "10" },
        destination: "acct",
        transfer_group: "shared",
        source_transaction: "ch_qa",
        amount_reversed: 0,
        livemode: false,
      }),
      createReversal,
    },
    charges: {
      retrieve: async () => ({
        id: "ch_qa",
        payment_intent: "pi_other",
        transfer_group: "shared",
        currency: "usd",
        paid: true,
        captured: true,
        livemode: false,
      }),
    },
  } as unknown as Stripe;
  await expect(
    reverseSellerTransfer(stripe, {
      orderId: 10,
      paymentIntentId: "pi_target",
      account: "acct",
      transferId: "tr",
      original: 900,
      recovered: 0,
      amount: 900,
      key: "qa",
    }),
  ).rejects.toThrow("Shared transfer source mismatch");
  expect(createReversal).not.toHaveBeenCalled();
});

it("never requests an overdraft even when Stripe would accept one", async () => {
  const createReversal = vi.fn();
  const retrieve = vi.fn(async () => ({
    livemode: false,
    available: [{ currency: "usd", amount: 899 }],
  }));
  const stripe = {
    balance: { retrieve },
    transfers: {
      createReversal,
      retrieve: async () => ({
        id: "tr",
        destination: "acct",
        amount: 900,
        amount_reversed: 0,
        currency: "usd",
        transfer_group: "FM_ESCROW_1",
        metadata: { transactionId: "1" },
        livemode: false,
      }),
    },
  } as unknown as Stripe;
  expect(
    await reverseSellerTransfer(stripe, {
      orderId: 1,
      account: "acct",
      transferId: "tr",
      original: 900,
      amount: 900,
      recovered: 0,
      key: "k",
    }),
  ).toBeNull();
  expect(retrieve).toHaveBeenCalledWith({}, { stripeAccount: "acct" });
  expect(createReversal).not.toHaveBeenCalled();
});
