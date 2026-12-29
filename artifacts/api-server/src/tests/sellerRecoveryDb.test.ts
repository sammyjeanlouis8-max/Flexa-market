import { expect, it, vi } from "vitest";
import {
  db,
  transactionsTable,
  usersTable,
  sellerTransferRecoveriesTable,
  stripeRefundLedgerTable,
  settlementRecoveryReservationsTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import {
  applyDeferredRecoveryForSettlement as run,
  reconcileStaleSettlementClaims,
  upsertSettlementRecoveryReservationInTransaction as reserve,
} from "../lib/settlementRecovery";
import { getStripeClient } from "../lib/stripeClient";
import type Stripe from "stripe";

vi.mock("../lib/stripeClient", () => ({ getStripeClient: vi.fn() }));

it.skipIf(process.env.FLEXA_RECOVERY_DB_TEST !== "1")(
  "serializes retries, lost responses, debt and overlapping losses",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa")
      throw new Error("Disposable DB required");
    const [seller] = await db
      .insert(usersTable)
      .values({
        name: "Recovery QA",
        email: randomUUID() + "@example.invalid",
        passwordHash: "disabled",
        stripeAccountId: "acct_qa",
      })
      .returning();
    const [order] = await db
      .insert(transactionsTable)
      .values({
        userId: seller!.id,
        sellerUserId: seller!.id,
        amount: 100,
        buyerTotal: 100,
        sellerEarnings: 90,
        type: "purchase",
        paymentMethod: "stripe",
        stripeTransferId: "tr_" + randomUUID(),
        currency: "USD",
        escrowReleased: true,
        settlementStatus: "paid",
        paymentStatus: "completed",
      })
      .returning();
    const id = order!.id;
    const transfer = {
      id: order!.stripeTransferId,
      amount: 9000,
      currency: "usd",
      amount_reversed: 0,
      destination: "acct_qa",
      transfer_group: "FM_ESCROW_" + id,
      metadata: { transactionId: String(id) },
    };
    const receipts: object[] = [];
    let fail = "timeout";
    const createReversal = vi.fn(async (_id, params) => {
      if (fail === "timeout") throw new Error("timeout");
      if (fail === "balance")
        throw Object.assign(new Error(), { code: "balance_insufficient" });
      transfer.amount_reversed += params.amount;
      const receipt = { ...params, currency: "usd", id: randomUUID() };
      receipts.push(receipt);
      if (fail === "response") throw new Error("lost response");
      return receipt;
    });
    vi.mocked(getStripeClient).mockResolvedValue({
      balance: {
        retrieve: async () => ({
          available: [
            { currency: "usd", amount: 9000 - transfer.amount_reversed },
          ],
        }),
      },
      transfers: {
        retrieve: async () => transfer,
        listReversals: () => receipts,
        createReversal,
      },
    } as unknown as Stripe);
    const enqueue = (
      ref: string,
      amountCents: number,
      disputeStatus?: string,
    ) =>
      db.transaction((tx) =>
        reserve(tx, {
          transactionId: id,
          kind: disputeStatus ? "dispute" : "refund",
          referenceId: ref,
          reason: "test",
          payload: {
            amountCents,
            ...(disputeStatus
              ? { disputeStatus }
              : { providerStatus: "succeeded" }),
          },
        }),
      );
    await enqueue("dp_won", 10000, "won");
    await run(id);
    expect(createReversal).not.toHaveBeenCalled();
    await enqueue("re_1", 2500);
    await expect(run(id)).rejects.toThrow("timeout");
    fail = "response";
    await expect(run(id)).rejects.toThrow("lost response");
    fail = "";
    await Promise.all([run(id), run(id), run(id)]);
    await enqueue("re_1", 2500);
    await run(id);
    expect(transfer.amount_reversed).toBe(2250);
    expect(createReversal).toHaveBeenCalledTimes(2);
    await enqueue("dp_lost", 2500, "lost");
    await Promise.all([run(id), run(id)]);
    expect(transfer.amount_reversed).toBe(4500);
    fail = "balance";
    await enqueue("re_2", 7500);
    await Promise.all([run(id), run(id)]);
    await run(id);
    const ledger = await db
      .select()
      .from(sellerTransferRecoveriesTable)
      .where(eq(sellerTransferRecoveriesTable.transactionId, id));
    expect(ledger).toHaveLength(3);
    expect(ledger.reduce((n, r) => n + r.debtCents, 0)).toBe(4500);
    expect(ledger.reduce((n, r) => n + r.recoveredCents, 0)).toBe(4500);
    expect(createReversal).toHaveBeenCalledTimes(4);
    const debt = ledger.find((r) => r.status === "seller_debt")!;
    expect(debt.insufficientCount).toBe(1);
    expect(debt.retryAt).toBeInstanceOf(Date);
    await db
      .update(sellerTransferRecoveriesTable)
      .set({ retryAt: new Date(0) })
      .where(eq(sellerTransferRecoveriesTable.recoveryKey, debt.recoveryKey));
    fail = "response";
    await expect(run(id)).rejects.toThrow("lost response");
    fail = "";
    await Promise.all([
      reconcileStaleSettlementClaims(),
      reconcileStaleSettlementClaims(),
    ]);
    expect(createReversal).toHaveBeenCalledTimes(5);
    expect(transfer.amount_reversed).toBe(9000);
    const [collected] = await db
      .select()
      .from(sellerTransferRecoveriesTable)
      .where(eq(sellerTransferRecoveriesTable.recoveryKey, debt.recoveryKey));
    expect(collected).toMatchObject({
      status: "reversed",
      debtCents: 0,
      recoveredCents: 4500,
      insufficientCount: 1,
      retryAt: null,
    });
    expect(collected!.debtRecordedAt).toEqual(debt.debtRecordedAt);
    const reservations = await db
      .select()
      .from(settlementRecoveryReservationsTable)
      .where(eq(settlementRecoveryReservationsTable.transactionId, id));
    expect(reservations.filter((r) => r.status === "resolved")).toHaveLength(3);
  },
);

it.skipIf(process.env.FLEXA_RECOVERY_DB_TEST !== "1")(
  "preserves independent holds on won disputes and splits lost disputes and refunds by seller",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa")
      throw new Error("Disposable DB required");
    const { handleDisputeClosed } = await import("../routes/stripeCheckout");
    const { reconcileStripeRefund } =
      await import("../routes/adminStripeTransactions");
    const pi = "pi_" + randomUUID();
    const sellers = await db
      .insert(usersTable)
      .values(
        [1, 2].map((i) => ({
          name: "QA",
          email: randomUUID() + "@example.invalid",
          passwordHash: "disabled",
          stripeAccountId: "acct_" + i,
        })),
      )
      .returning();
    const orders = await db
      .insert(transactionsTable)
      .values(
        sellers.map((seller, i) => ({
          type: "purchase",
          userId: sellers[0]!.id,
          sellerUserId: seller.id,
          amount: i ? 75 : 25,
          buyerTotal: i ? 75 : 25,
          paymentMethod: "stripe",
          currency: "USD",
          stripePaymentIntentId: pi,
          orderStatus: "delivered",
          paymentStatus: "disputed",
          settlementStatus: "pending",
          settlementError: i
            ? "Independent hold"
            : "Stripe dispute opened; payout blocked",
          stripeVerifiedStatus: "succeeded",
          stripeVerifiedAmountCents: i ? 7500 : 2500,
          stripeVerifiedCurrency: "USD",
        })),
      )
      .returning();
    const won = {
      id: "dp_" + randomUUID(),
      payment_intent: pi,
      amount: 10000,
      currency: "usd",
      status: "won",
      charge: "ch_" + randomUUID(),
    } as Stripe.Dispute;
    await Promise.all([handleDisputeClosed(won), handleDisputeClosed(won)]);
    const after = await db
      .select()
      .from(transactionsTable)
      .where(eq(transactionsTable.stripePaymentIntentId, pi))
      .orderBy(transactionsTable.id);
    expect(after.map((r) => r.paymentStatus)).toEqual([
      "completed",
      "disputed",
    ]);
    expect(after[1]!.settlementError).toBe("Independent hold");
    await db
      .update(transactionsTable)
      .set({ escrowReleased: true, settlementStatus: "paid" })
      .where(eq(transactionsTable.stripePaymentIntentId, pi));
    const lost = {
      ...won,
      id: "dp_" + randomUUID(),
      status: "lost",
      amount: 4000,
    } as Stripe.Dispute;
    await handleDisputeClosed(lost);
    await handleDisputeClosed(lost);
    const refund = {
      id: "re_" + randomUUID(),
      payment_intent: pi,
      amount: 2000,
      currency: "usd",
      status: "succeeded",
    } as Stripe.Refund;
    await Promise.all([
      reconcileStripeRefund(refund),
      reconcileStripeRefund(refund),
    ]);
    for (const [i, row] of orders.entries()) {
      const reservations = await db
        .select()
        .from(settlementRecoveryReservationsTable)
        .where(eq(settlementRecoveryReservationsTable.transactionId, row.id))
        .orderBy(settlementRecoveryReservationsTable.id);
      expect(
        reservations.map(
          (r) => (r.payload as { amountCents: number }).amountCents,
        ),
      ).toEqual(i ? [3000, 1500] : [1000, 500]);
    }
    const requestId = randomUUID();
    const secondId = orders[1]!.id;
    await db.insert(stripeRefundLedgerTable).values({
      requestId,
      transactionId: secondId,
      idempotencyKey: requestId,
      reason: "QA",
      currency: "USD",
      amountCents: 1000,
      mode: "stripe",
      providerStatus: "pending",
    });
    const early = {
      ...refund,
      id: "re_" + randomUUID(),
      amount: 1000,
      metadata: { adminRequestId: requestId, transactionId: String(secondId) },
    };
    await Promise.all([
      reconcileStripeRefund(early),
      reconcileStripeRefund(early),
    ]);
    const entries = await db
      .select()
      .from(stripeRefundLedgerTable)
      .where(eq(stripeRefundLedgerTable.stripeRefundId, early.id));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      transactionId: secondId,
      requestId,
      providerStatus: "succeeded",
    });
    await expect(
      reconcileStripeRefund({ ...early, amount: 2000 }),
    ).rejects.toThrow("Conflicting Stripe refund receipt");
  },
  45000,
);
