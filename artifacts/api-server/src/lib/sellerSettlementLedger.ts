import { and, eq, inArray, sql } from "drizzle-orm";
import {
  type db,
  type transactionsTable,
  deliveriesTable,
  promoWalletTable,
  walletTransactionsTable,
} from "@workspace/db";
import { sellerSettlementUsd } from "./escrowSettlement";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// The unique ledger reference is the credit guard, even if an older worker
// already wrote the entry but the order still looks unpaid.
export async function recordEarnings(
  tx: Tx,
  userId: number,
  amountUsd: number,
  type: "delivery_earnings" | "sale_earnings",
  paymentRef: string,
  note: string,
  creditWallet: boolean,
) {
  const [entry] = await tx
    .insert(walletTransactionsTable)
    .values({
      userId,
      type,
      amountUsd,
      paymentRef,
      status: "completed",
      note,
    })
    .onConflictDoNothing()
    .returning({ id: walletTransactionsTable.id });
  if (!entry) {
    const [prior] = await tx
      .select()
      .from(walletTransactionsTable)
      .where(eq(walletTransactionsTable.paymentRef, paymentRef));
    if (
      !prior ||
      prior.userId !== userId ||
      prior.type !== type ||
      prior.status !== "completed" ||
      Math.round(prior.amountUsd * 100) !== Math.round(amountUsd * 100)
    ) {
      throw new Error("Conflicting seller credit; reconciliation required");
    }
    return;
  }
  if (creditWallet) {
    await tx
      .insert(promoWalletTable)
      .values({ userId, balanceUsd: amountUsd })
      .onConflictDoUpdate({
        target: promoWalletTable.userId,
        set: {
          balanceUsd: sql`${promoWalletTable.balanceUsd} + ${amountUsd}`,
          updatedAt: new Date(),
        },
      });
  }
}

// Called inside the transaction that marks the order paid, also after a crash.
export async function recordSellerSettlement(
  tx: Tx,
  order: typeof transactionsTable.$inferSelect,
  method: string,
  stripeTransferId: string | null,
  blocked = false,
) {
  const seller = order.sellerUserId!;
  const id = order.id;
  const wallet = method === "fm_wallet";
  const legacy = method === "legacy_checkout";
  const ref = wallet
    ? `order-${id}`
    : `order-${id}-${legacy ? "legacy" : "stripe"}-release`;
  const note = wallet
    ? `Sale earnings — order #${id}`
    : legacy
      ? `Legacy checkout already paid — order #${id}`
      : `Stripe Connect escrow transfer ${stripeTransferId} — order #${id}`;
  if (method !== "manual_mobile") {
    const product = order.sellerEarnings ?? order.amount;
    const total = sellerSettlementUsd(order);
    // Keep product sales reports separate from delivery earnings. Connect
    // sends the combined amount in one transfer, never to the wallet too.
    await recordEarnings(
      tx,
      seller,
      wallet ? product : total,
      "sale_earnings",
      ref,
      note,
      wallet,
    );
    const delivery =
      (Math.round(total * 100) - Math.round(product * 100)) / 100;
    if (wallet && delivery > 0) {
      await recordEarnings(
        tx,
        seller,
        delivery,
        "delivery_earnings",
        `self-delivery-order-${id}`,
        `Kòb livrezon kòmann #${id}`,
        true,
      );
    }
  }
  if (blocked || order.deliveryMethod === "self_delivery" || legacy) return;

  // A seller who took over a Haiti driver job gets a separate credit once.
  const [self] = await tx
    .update(deliveriesTable)
    .set({ sellerPaymentReleased: true, sellerPaymentReleasedAt: new Date() })
    .where(
      and(
        eq(deliveriesTable.transactionId, id),
        eq(deliveriesTable.sellerId, seller),
        eq(deliveriesTable.driverUserId, seller),
        eq(deliveriesTable.status, "delivered"),
        inArray(deliveriesTable.deliveryMethod, ["motorcycle", "car"]),
        eq(deliveriesTable.sellerPaymentReleased, false),
        sql`exists(select 1 from market_handoffs where order_id=${id} and place='hand')`,
      ),
    )
    .returning({ id: deliveriesTable.id, feeUsd: deliveriesTable.feeUsd });
  if (self && (self.feeUsd ?? 0) > 0) {
    const fee = Math.round((Math.round(self.feeUsd! * 100) * 80) / 100) / 100;
    await recordEarnings(
      tx,
      seller,
      fee,
      "delivery_earnings",
      `seller-delivery-${self.id}`,
      `Kòb livrezon #FL-${self.id}`,
      true,
    );
  }
}
