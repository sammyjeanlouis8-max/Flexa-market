import { db, listingsTable, transactionsTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

/** Pure stock math — exported for unit tests. */
export function decrementStock(
  listing: Pick<typeof listingsTable.$inferSelect, "stockQuantity">,
  quantity = 1,
): Partial<typeof listingsTable.$inferInsert> {
  const qty = Math.max(1, Math.floor(quantity) || 1);
  if (listing.stockQuantity === null || listing.stockQuantity === undefined) {
    return { status: "sold" };
  }
  const next = listing.stockQuantity - qty;
  return next > 0 ? { stockQuantity: next } : { stockQuantity: 0, status: "sold" };
}

/** Soft parse for metadata / settlement — clamps into [1, 99]. */
export function parseCheckoutQuantity(raw: unknown): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(99, Math.floor(n)));
}

/**
 * Strict validation for new checkout / quote requests.
 * Returns null when the client sent an invalid quantity (do not silently clamp).
 * Missing quantity defaults to 1 for backward compatibility.
 */
export function validateCheckoutQuantity(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return 1;
  if (typeof raw !== "number" && typeof raw !== "string") return null;
  if (typeof raw === "string" && !/^[1-9][0-9]*$/.test(raw.trim())) return null;
  if (typeof raw === "number" && (!Number.isSafeInteger(raw) || raw < 1)) return null;
  const quantity = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) return null;
  return quantity;
}

export async function recordListingCheckout(sessionId: string, order: typeof transactionsTable.$inferInsert) {
  return db.transaction(async (tx) => {
    // Concurrent checkout retries can resolve to the same Stripe session.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${sessionId}, 0))`);
    const [existing] = await tx.select({ id: transactionsTable.id }).from(transactionsTable)
      .where(eq(transactionsTable.stripeCheckoutSessionId, sessionId)).limit(1);
    if (existing) return existing.id;
    const [created] = await tx.insert(transactionsTable)
      .values({ ...order, stripeCheckoutSessionId: sessionId })
      .returning({ id: transactionsTable.id });
    return created!.id;
  });
}

export async function settleListingCheckout(
  orderId: number,
  listingId: number | null,
  session: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  const quantity = parseCheckoutQuantity(session.metadata?.quantity);
  return db.transaction(async (tx) => {
    if (listingId) {
      const [listing] = await tx.select().from(listingsTable).where(eq(listingsTable.id, listingId)).for("update");
      if (
        listing &&
        listing.stockQuantity !== null &&
        listing.stockQuantity !== undefined &&
        listing.stockQuantity < quantity
      ) {
        // Leave transaction pending for manual recovery — do not mark paid without stock.
        throw new Error("INSUFFICIENT_STOCK_AT_SETTLE");
      }
    }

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
      const [listing] = await tx.select().from(listingsTable).where(eq(listingsTable.id, listingId)).for("update");
      if (listing) {
        await tx
          .update(listingsTable)
          .set(decrementStock(listing, quantity))
          .where(eq(listingsTable.id, listingId));
      }
    }
    return paid;
  });
}
