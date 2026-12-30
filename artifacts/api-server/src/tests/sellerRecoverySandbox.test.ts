import { expect, it, vi } from "vitest";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import {
  db,
  usersTable,
  transactionsTable,
  sellerTransferRecoveriesTable,
} from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { financialHoldCondition } from "../lib/settlementHold";
import { orderPayoutView } from "../lib/orderPayoutView";
import { sellerTransferParams } from "../lib/escrowSettlement";
import { applyDeferredRecoveryForSettlement as recover } from "../lib/settlementRecovery";
import { getStripeClient } from "../lib/stripeClient";

vi.mock("../lib/stripeClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/stripeClient")>()),
  getStripeClient: vi.fn(),
}));

it.skipIf(process.env.FLEXA_RECOVERY_SANDBOX !== "1")(
  "reconciles real sandbox refunds and terminal disputes through the recovery worker",
  async () => {
    const url = new URL(process.env.DATABASE_URL!);
    const key = process.env.STRIPE_TEST_SECRET_KEY ?? "";
    if (
      url.hostname !== "127.0.0.1" ||
      url.pathname !== "/flexa_qa" ||
      !key.startsWith("sk_test_")
    ) {
      throw new Error("Disposable DB and sandbox key required");
    }
    const stripe = new Stripe(key, { apiVersion: "2024-06-20" as any });
    const account = "acct_1UrzDlBmGhy1npmF";
    expect((await stripe.accounts.retrieve()).id).toBe("acct_1UryedBmGhz0vgbw");
    expect((await stripe.balance.retrieve()).livemode).toBe(false);
    const seller = await stripe.accounts.retrieve(account);
    expect(seller.id).toBe(account);
    expect(seller.country).toBe("US");
    expect(seller.capabilities?.transfers).toBe("active");
    expect(seller.payouts_enabled).toBe(true);
    vi.mocked(getStripeClient).mockResolvedValue(stripe);
    const { reconcileStripeRefund } =
      await import("../routes/adminStripeTransactions");
    const expectBlockedPayout = async (orderId: number) => {
      const [order] = await db.select().from(transactionsTable)
        .where(eq(transactionsTable.id, orderId));
      expect(order).toBeDefined();
      const holds = await db.execute(sql`SELECT 1 WHERE ${financialHoldCondition(order!)}`);
      const view = orderPayoutView(order!, null, holds.rows.length > 0);
      expect(["hold", "closed"]).toContain(view.status);
      expect(view.estimatedReleaseAt).toBeNull();
    };
    const qa = randomUUID();
    const [user] = await db
      .insert(usersTable)
      .values({
        name: "QA",
        email: qa + "@example.invalid",
        passwordHash: "disabled",
        stripeAccountId: account,
      })
      .returning();
    const payment = await stripe.paymentIntents.create(
      {
        amount: 10300,
        currency: "usd",
        payment_method: "pm_card_bypassPending",
        payment_method_types: ["card"],
        confirm: true,
      },
      { idempotencyKey: qa + "-payment" },
    );
    expect(payment.livemode).toBe(false);
    expect(payment.status).toBe("succeeded");
    expect(typeof payment.latest_charge).toBe("string");
    const [sale] = await db
      .insert(transactionsTable)
      .values({
        userId: user!.id,
        sellerUserId: user!.id,
        type: "purchase",
        amount: 100,
        buyerTotal: 103,
        sellerEarnings: 91,
        currency: "USD",
        paymentMethod: "stripe",
        paymentStatus: "completed",
        stripePaymentIntentId: payment.id,
      })
      .returning();
    const id = sale!.id;
    const transfer = await stripe.transfers.create(
      {
        ...sellerTransferParams(id, account, 91),
        source_transaction: payment.latest_charge as string,
      },
      { idempotencyKey: qa + "-transfer" },
    );
    expect(transfer.livemode).toBe(false);
    await db
      .update(transactionsTable)
      .set({
        stripeTransferId: transfer.id,
        settlementStatus: "paid",
        escrowReleased: true,
      })
      .where(eq(transactionsTable.id, id));
    for (const [i, amount] of [2575, 7725].entries()) {
      const refund = await stripe.refunds.create(
        { payment_intent: payment.id, amount },
        { idempotencyKey: qa + "-refund-" + i },
      );
      expect(refund.status).toBe("succeeded");
      await Promise.all([
        reconcileStripeRefund(refund),
        reconcileStripeRefund(refund),
      ]);
      if (i === 0) {
        // Lose a real receipt at the application boundary and require the
        // worker to find the existing reversal on retry.
        const reverse = stripe.transfers.createReversal.bind(stripe.transfers);
        const spy = vi
          .spyOn(stripe.transfers, "createReversal")
          .mockImplementationOnce(async (...args) => {
            await reverse(...args);
            throw new Error("QA lost receipt");
          });
        await expect(recover(id)).rejects.toThrow("QA lost receipt");
        spy.mockRestore();
      }
      await Promise.all([recover(id), recover(id)]);
      await reconcileStripeRefund(refund);
      await recover(id);
      const actual = await stripe.transfers.retrieve(transfer.id);
      expect(actual.amount_reversed).toBe(i ? 9100 : 2275);
      expect(actual.reversals.total_count).toBe(i + 1);
      await expectBlockedPayout(id);
    }
    const ledger = await db
      .select()
      .from(sellerTransferRecoveriesTable)
      .where(eq(sellerTransferRecoveriesTable.transactionId, id));
    expect(ledger.reduce((sum, r) => sum + r.recoveredCents, 0)).toBe(9100);
    expect(ledger).toHaveLength(2);
    // Dispute test cards can settle later than the simulated loss. Ensure
    // this positive-balance case has at least the requested USD 9 available.
    const primaryBalance = await stripe.balance.retrieve(
      {},
      { stripeAccount: account },
    );
    expect(primaryBalance.livemode).toBe(false);
    if (
      (primaryBalance.available.find((b) => b.currency === "usd")?.amount ??
        0) < 900
    ) {
      const seed = await stripe.transfers.create(
        {
          amount: 900,
          currency: "usd",
          destination: account,
          metadata: { fixture: "flexa-pr936-dispute-qa" },
        },
        { idempotencyKey: qa + "-dispute-funds" },
      );
      expect(seed.livemode).toBe(false);
    }
    const { handleDisputeClosed } = await import("../routes/stripeCheckout");
    await Promise.all(
      (["won", "lost"] as const).map(async (outcome) => {
        const charge = await stripe.paymentIntents.create(
          {
            amount: 1000,
            currency: "usd",
            confirm: true,
            payment_method_types: ["card"],
            payment_method: "pm_card_createDisputeProductNotReceived",
          },
          { idempotencyKey: qa + "-" + outcome },
        );
        expect(charge.livemode).toBe(false);
        expect(charge.status).toBe("succeeded");
        const [purchase] = await db
          .insert(transactionsTable)
          .values({
            userId: user!.id,
            sellerUserId: user!.id,
            type: "purchase",
            paymentMethod: "stripe",
            currency: "USD",
            paymentStatus: "completed",
            amount: 10,
            buyerTotal: 10,
            sellerEarnings: 9,
            stripePaymentIntentId: charge.id,
          })
          .returning();
        const orderId = purchase!.id;
        const payout = await stripe.transfers.create(
          {
            ...sellerTransferParams(orderId, account, 9),
            source_transaction: charge.latest_charge as string,
          },
          { idempotencyKey: qa + "-transfer-" + outcome },
        );
        expect(payout.livemode).toBe(false);
        await db
          .update(transactionsTable)
          .set({
            stripeTransferId: payout.id,
            escrowReleased: true,
            settlementStatus: "paid",
          })
          .where(eq(transactionsTable.id, orderId));
        let dispute: Stripe.Dispute | undefined;
        for (let i = 0; i < 18 && !dispute; i++) {
          const list = await stripe.disputes.list({
            charge: charge.latest_charge as string,
            limit: 2,
          });
          if (list.data.length > 1)
            throw new Error("Ambiguous sandbox dispute");
          dispute = list.data[0];
          if (!dispute)
            await new Promise((resolve) => setTimeout(resolve, 5000));
        }
        if (
          !dispute ||
          dispute.livemode ||
          dispute.payment_intent !== charge.id
        )
          throw new Error("Missing sandbox dispute");
        let result = await stripe.disputes.update(
          dispute.id,
          {
            evidence: {
              uncategorized_text:
                outcome === "won" ? "winning_evidence" : "losing_evidence",
            },
            submit: true,
          },
          { idempotencyKey: qa + "-evidence-" + outcome },
        );
        for (
          let i = 0;
          i < 30 && !["won", "lost"].includes(result.status);
          i++
        ) {
          await new Promise((resolve) => setTimeout(resolve, 10000));
          result = await stripe.disputes.retrieve(dispute.id);
        }
        expect(result.status).toBe(outcome);
        expect(result.livemode).toBe(false);
        await Promise.all([
          handleDisputeClosed(result),
          handleDisputeClosed(result),
        ]);
        await Promise.all([recover(orderId), recover(orderId)]);
        if (outcome === "lost") await expectBlockedPayout(orderId);
        const confirmed = await stripe.transfers.retrieve(payout.id);
        expect(confirmed.amount_reversed).toBe(outcome === "won" ? 0 : 900);
        expect(confirmed.reversals.total_count).toBe(outcome === "won" ? 0 : 1);
        const entries = await db
          .select()
          .from(sellerTransferRecoveriesTable)
          .where(eq(sellerTransferRecoveriesTable.transactionId, orderId));
        expect(entries).toHaveLength(outcome === "won" ? 0 : 1);
      }),
    );
    // Use the tagged Custom account only for the empty-balance fixture. A
    // simulated bank payout consumes precisely this run's transfer.
    const second = process.env.QA_SECOND_SELLER!;
    expect(second).toMatch(/^acct_[a-zA-Z0-9]+$/);
    expect(second).not.toBe(account);
    const other = await stripe.accounts.retrieve(second);
    expect(other.metadata?.fixture).toBe("flexa-pr936-debt-qa");
    expect(other.type).toBe("custom");
    expect(other.capabilities?.transfers).toBe("active");
    expect(other.payouts_enabled).toBe(true);
    const balance = async () => {
      const snapshot = await stripe.balance.retrieve(
        {},
        { stripeAccount: second },
      );
      expect(snapshot.livemode).toBe(false);
      return snapshot.available.find((b) => b.currency === "usd")?.amount ?? 0;
    };
    // Restore only the exact simulated overdraft left by the original
    // regression run. Never spend an unrelated starting balance.
    if ((await balance()) === -900) {
      const restored = await stripe.transfers.create(
        {
          amount: 900,
          currency: "usd",
          destination: second,
          metadata: { fixture: "flexa-pr936-debt-qa" },
        },
        { idempotencyKey: "flexa-pr936-restore-52608683364" },
      );
      expect(restored.livemode).toBe(false);
    }
    expect(await balance()).toBe(0);
    const [otherUser] = await db
      .insert(usersTable)
      .values({
        name: "Second QA",
        email: qa + "-second@example.invalid",
        passwordHash: "disabled",
        stripeAccountId: second,
      })
      .returning();
    const shared = await stripe.paymentIntents.create(
      {
        amount: 3000,
        transfer_group: qa + "-shared",
        currency: "usd",
        payment_method: "pm_card_bypassPending",
        payment_method_types: ["card"],
        confirm: true,
      },
      { idempotencyKey: qa + "-shared" },
    );
    expect(shared.livemode).toBe(false);
    expect(shared.status).toBe("succeeded");
    const rows = [];
    for (const [owner, destination, total] of [
      [user!, account, 20],
      [otherUser!, second, 10],
    ] as const) {
      const [purchase] = await db
        .insert(transactionsTable)
        .values({
          userId: user!.id,
          sellerUserId: owner.id,
          type: "purchase",
          amount: total,
          buyerTotal: total,
          sellerEarnings: total * 0.9,
          currency: "USD",
          paymentMethod: "stripe",
          paymentStatus: "completed",
          stripePaymentIntentId: shared.id,
        })
        .returning();
      const orderId = purchase!.id;
      const { transfer_group: _orderGroup, ...params } = sellerTransferParams(
        orderId,
        destination,
        total * 0.9,
      );
      const payout = await stripe.transfers.create(
        {
          ...params,
          source_transaction: shared.latest_charge as string,
        },
        { idempotencyKey: qa + "-shared-" + orderId },
      );
      expect(payout.livemode).toBe(false);
      await db
        .update(transactionsTable)
        .set({
          stripeTransferId: payout.id,
          settlementStatus: "paid",
          escrowReleased: true,
        })
        .where(eq(transactionsTable.id, orderId));
      rows.push({ orderId, transferId: payout.id });
    }
    const firstSale = rows[0]!,
      secondSale = rows[1]!;
    for (let i = 0; i < 20 && (await balance()) !== 900; i++)
      await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(await balance()).toBe(900);
    const bank = await stripe.payouts.create(
      { amount: 900, currency: "usd" },
      { stripeAccount: second, idempotencyKey: qa + "-bank" },
    );
    expect(bank.livemode).toBe(false);
    expect(await balance()).toBe(0);
    const full = await stripe.refunds.create(
      { payment_intent: shared.id, amount: 3000 },
      { idempotencyKey: qa + "-shared-refund" },
    );
    expect(full.status).toBe("succeeded");
    await Promise.all([
      reconcileStripeRefund(full),
      reconcileStripeRefund(full),
    ]);
    const runBoth = () =>
      Promise.all(
        rows.flatMap((row) => [recover(row.orderId), recover(row.orderId)]),
      );
    await runBoth();
    const lookup = () =>
      db
        .select()
        .from(sellerTransferRecoveriesTable)
        .where(
          eq(sellerTransferRecoveriesTable.transactionId, secondSale.orderId),
        );
    const debt = await lookup();
    await expectBlockedPayout(secondSale.orderId);
    expect(debt).toHaveLength(1);
    expect(debt[0]).toMatchObject({
      sellerId: otherUser!.id,
      debtCents: 900,
      recoveredCents: 0,
      status: "seller_debt",
    });
    expect(
      (await stripe.transfers.retrieve(firstSale.transferId)).amount_reversed,
    ).toBe(1800);
    expect(
      (await stripe.transfers.retrieve(secondSale.transferId)).amount_reversed,
    ).toBe(0);
    const refill = await stripe.transfers.create(
      {
        amount: 900,
        currency: "usd",
        destination: second,
        metadata: { fixture: "flexa-pr936-debt-qa" },
      },
      { idempotencyKey: qa + "-refill" },
    );
    expect(refill.livemode).toBe(false);
    expect(await balance()).toBe(900);
    // Move only the disposable database clock for the scheduled retry.
    await db
      .update(sellerTransferRecoveriesTable)
      .set({ retryAt: new Date(0) })
      .where(
        eq(sellerTransferRecoveriesTable.recoveryKey, debt[0]!.recoveryKey),
      );
    await runBoth();
    await reconcileStripeRefund(full);
    await runBoth();
    const collected = await lookup();
    expect(collected).toHaveLength(1);
    expect(collected[0]).toMatchObject({
      debtCents: 0,
      recoveredCents: 900,
      status: "reversed",
      insufficientCount: 1,
    });
    expect(await balance()).toBe(0);
    for (const row of rows) {
      const result = await stripe.transfers.retrieve(row.transferId);
      expect(result.reversals.total_count).toBe(1);
      expect(result.amount_reversed).toBe(result.amount);
    }
  },
  540000,
);
