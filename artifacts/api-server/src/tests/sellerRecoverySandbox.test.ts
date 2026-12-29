import { expect, it, vi } from "vitest";
import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import {
  db,
  usersTable,
  transactionsTable,
  sellerTransferRecoveriesTable,
} from "@workspace/db";
import { eq } from "drizzle-orm";
import { sellerTransferParams } from "../lib/escrowSettlement";
import { applyDeferredRecoveryForSettlement as recover } from "../lib/settlementRecovery";
import { getStripeClient } from "../lib/stripeClient";

vi.mock("../lib/stripeClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/stripeClient")>()),
  getStripeClient: vi.fn(),
}));

it.skipIf(process.env.FLEXA_RECOVERY_SANDBOX !== "1")(
  "reconciles real sandbox partial and full refunds through the recovery worker",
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
      await Promise.all([recover(id), recover(id)]);
      await reconcileStripeRefund(refund);
      await recover(id);
      const actual = await stripe.transfers.retrieve(transfer.id);
      expect(actual.amount_reversed).toBe(i ? 9100 : 2275);
      expect(actual.reversals.total_count).toBe(i + 1);
    }
    const ledger = await db
      .select()
      .from(sellerTransferRecoveriesTable)
      .where(eq(sellerTransferRecoveriesTable.transactionId, id));
    expect(ledger.reduce((sum, r) => sum + r.recoveredCents, 0)).toBe(9100);
    expect(ledger).toHaveLength(2);
  },
  120000,
);
