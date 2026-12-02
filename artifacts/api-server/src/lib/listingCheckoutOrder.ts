import { db, listingsTable, transactionsTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Atomically consume one unit of inventory.
 * Returns true when stock/status was claimed; false when already sold/out of stock.
 */
export async function claimListingInventoryUnit(tx: Tx, listingId: number): Promise<boolean> {
  const multi = await tx
    .update(listingsTable)
    .set({
      stockQuantity: sql`GREATEST(0, ${listingsTable.stockQuantity} - 1)`,
      status: sql`CASE WHEN ${listingsTable.stockQuantity} <= 1 THEN 'sold' ELSE 'available' END`,
    } as any)
    .where(and(
      eq(listingsTable.id, listingId),
      eq(listingsTable.status, "available"),
      sql`${listingsTable.stockQuantity} IS NOT NULL`,
      sql`${listingsTable.stockQuantity} > 0`,
    ))
    .returning({ id: listingsTable.id });
  if (multi.length > 0) return true;

  const single = await tx
    .update(listingsTable)
    .set({ status: "sold" })
    .where(and(
      eq(listingsTable.id, listingId),
      eq(listingsTable.status, "available"),
      sql`${listingsTable.stockQuantity} IS NULL`,
    ))
    .returning({ id: listingsTable.id });
  return single.length > 0;
}

export async function recordListingCheckout(sessionId: string, order: typeof transactionsTable.$inferInsert) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${sessionId}, 0))`);
    const [existing] = await tx.select({ id: transactionsTable.id }).from(transactionsTable)
      .where(eq(transactionsTable.stripeCheckoutSessionId, sessionId)).limit(1);
    if (!existing) await tx.insert(transactionsTable).values({ ...order, stripeCheckoutSessionId: sessionId });
  });
}

export async function settleListingCheckout(
  orderId: number,
  listingId: number | null,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  return db.transaction(async (tx) => {
    const [paid] = await tx
      .update(transactionsTable)
      .set({
        paymentStatus: "completed",
        orderStatus: "ready_to_ship",
        stripePaymentIntentId: paymentIntentId,
        paymentRef: session.id,
        stripeVerifiedAmountCents: session.amount_total ?? 0,
        stripeVerifiedStatus: session.payment_status === "paid" ? "paid" : session.payment_status,
        stripeVerifiedCurrency: (session.currency ?? "usd").toUpperCase(),
        stripeVerifiedAt: new Date(),
      })
      .where(and(
        eq(transactionsTable.id, orderId),
        eq(transactionsTable.paymentStatus, "pending"),
      ))
      .returning();
    if (paid && listingId) {
      const claimed = await claimListingInventoryUnit(tx, listingId);
      if (!claimed) {
        await tx.update(transactionsTable).set({
          settlementError: "STOCK_UNAVAILABLE_AFTER_PAYMENT",
        } as any).where(eq(transactionsTable.id, orderId));
      }
    }
    return paid;
  });
}
