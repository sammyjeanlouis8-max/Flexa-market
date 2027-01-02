import { refundWholesaleFmCardInTx } from "./moduleSellerSettlement";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  db, deliveriesTable, notificationsTable, wholesaleDisputesTable,
  wholesaleOrderEventsTable, wholesaleOrdersTable, wholesalePaymentRequestsTable,
} from "@workspace/db";

type Order = typeof wholesaleOrdersTable.$inferSelect;

export function wholesaleOrderActions(order: Order) {
  const paid = !!order.paidAt;
  const ready = order.status === "ready_for_shipment";
  const carrier = order.fulfillmentMode === "carrier";
  return {
    ship: paid && (["payment_confirmed", "processing"].includes(order.status) || (ready && carrier)),
    confirm: paid && (["shipped", "out_for_delivery"].includes(order.status) || (ready && !carrier)),
    review: paid && order.status === "delivered",
    dispute: paid && !["awaiting_payment", "cancelled", "refunded", "disputed"].includes(order.status),
  };
}

// A stale request must never overwrite a newer transition or create a second event.
export async function transitionWholesaleOrder(
  order: Order, actorId: number,
  patch: Partial<typeof wholesaleOrdersTable.$inferInsert> & { status: string },
  note: string,
) {
  if (patch.status === "disputed" && (!wholesaleOrderActions(order).dispute || !note.trim())) return null;
  return db.transaction(async tx => {
    const cancelPayment = patch.status === "cancelled" && !order.paidAt && order.paymentRequestId;
    if (cancelPayment) {
      const payment = wholesalePaymentRequestsTable;
      const [pending] = await tx.select({ id: payment.id }).from(payment)
        .where(and(eq(payment.id, cancelPayment), eq(payment.status, "pending"),
          isNull(payment.termsAcceptedAt), isNull(payment.stripePaymentIntentId))).for("update");
      if (!pending) return null;
    }
    const refunded = patch.status==="refunded" && order.paymentRequestId
      ? await refundWholesaleFmCardInTx(tx,order.paymentRequestId,order.id,order.status) : false;
    const [updated] = await tx.update(wholesaleOrdersTable).set({ ...patch, updatedAt: new Date() })
      .where(and(eq(wholesaleOrdersTable.id, order.id), eq(wholesaleOrdersTable.status, order.status)))
      .returning();
    if (!updated) { if(refunded) throw new Error("FM Card order transition changed"); return null; }
    if (cancelPayment) {
      await tx.update(wholesalePaymentRequestsTable).set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(wholesalePaymentRequestsTable.id, cancelPayment));
    }
    if (patch.deliveryId && patch.status === "ready_for_shipment") {
      await tx.update(deliveriesTable).set({
        packageReady: true, packageReadyAt: new Date(), updatedAt: new Date(),
      }).where(eq(deliveriesTable.id, patch.deliveryId));
    }
    await tx.insert(wholesaleOrderEventsTable).values({
      orderId: order.id, actorId, fromStatus: order.status, toStatus: updated.status, note,
    });
    if (order.status === "disputed") {
      await tx.update(wholesaleDisputesTable).set({
        status: "resolved", resolutionNote: note || updated.status, updatedAt: new Date(),
      }).where(and(eq(wholesaleDisputesTable.orderId, order.id),
        inArray(wholesaleDisputesTable.status, ["open", "under_review"])));
    }
    if (updated.status !== "disputed") return { updated };
    const [dispute] = await tx.insert(wholesaleDisputesTable)
      .values({ orderId: order.id, raisedBy: actorId, reason: note, status: "open" }).returning();
    if (actorId === order.buyerId || actorId === order.sellerId) {
      await tx.insert(notificationsTable).values({
        userId: actorId === order.buyerId ? order.sellerId : order.buyerId,
        actorId, type: "wholesale_dispute", referenceId: dispute!.id, message: note.slice(0, 180),
      });
    }
    return { updated, dispute };
  });
}
