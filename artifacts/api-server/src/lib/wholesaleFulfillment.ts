import { eq } from "drizzle-orm";
import {
  db,
  deliveriesTable,
  wholesaleOrdersTable,
  wholesaleProductsTable,
  wholesaleQuotationItemsTable,
  wholesaleQuotationsTable,
  wholesaleWarehousesTable,
} from "@workspace/db";
import { logger } from "./logger";
import { snapshotModuleLivrezonFees } from "./moduleLivrezonFees";

export function isWholesaleHaitiCountry(country: string | null | undefined): boolean {
  const c = String(country || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return c === "haiti" || c === "ht";
}

/**
 * Resolve buyer-facing fulfillmentMode (pickup|delivery) → stored mode.
 * Haiti delivery → livrezon only; other countries → seller carrier. Pickup always OK.
 */
export function resolveWholesaleFulfillmentMode(
  requested: string | null | undefined,
  listingCountry: string | null | undefined,
): "pickup" | "livrezon" | "carrier" {
  const mode = String(requested || "pickup").trim().toLowerCase();
  if (mode === "pickup" || mode === "warehouse_pickup" || mode === "depot") return "pickup";
  if (mode === "livrezon") {
    return isWholesaleHaitiCountry(listingCountry) ? "livrezon" : "carrier";
  }
  if (mode === "carrier") return "carrier";
  // delivery (or any non-pickup) → Haiti Livrezon only; else seller carrier
  if (isWholesaleHaitiCountry(listingCountry)) return "livrezon";
  return "carrier";
}

function looksLikePickup(deliveryLocation: string | null | undefined): boolean {
  const loc = String(deliveryLocation || "").trim().toLowerCase();
  if (!loc) return true;
  return (
    loc === "pickup"
    || loc === "warehouse"
    || loc === "depot"
    || loc.includes("warehouse pickup")
    || loc.includes("depot pickup")
    || loc.includes("pickup at")
  );
}

/** Infer listing country + fulfillment from a paid quotation. */
export async function resolveWholesaleFulfillmentFromQuotation(quotationId: number): Promise<{
  fulfillmentMode: "pickup" | "livrezon" | "carrier";
  listingCountry: string | null;
  shippingCity: string | null;
  shippingAddress: string | null;
  productId: number | null;
  warehouseId: number | null;
}> {
  const [quote] = await db
    .select()
    .from(wholesaleQuotationsTable)
    .where(eq(wholesaleQuotationsTable.id, quotationId))
    .limit(1);

  const items = await db
    .select()
    .from(wholesaleQuotationItemsTable)
    .where(eq(wholesaleQuotationItemsTable.quotationId, quotationId));

  let listingCountry: string | null = null;
  let productId: number | null = null;
  let warehouseId: number | null = null;

  for (const item of items) {
    if (!item.productId) continue;
    productId = productId ?? item.productId;
    const [product] = await db
      .select()
      .from(wholesaleProductsTable)
      .where(eq(wholesaleProductsTable.id, item.productId))
      .limit(1);
    if (product?.country) {
      listingCountry = product.country;
      warehouseId = product.warehouseId ?? warehouseId;
      break;
    }
    if (product?.warehouseId) {
      warehouseId = product.warehouseId;
      const [wh] = await db
        .select()
        .from(wholesaleWarehousesTable)
        .where(eq(wholesaleWarehousesTable.id, product.warehouseId))
        .limit(1);
      if (wh?.country) {
        listingCountry = wh.country;
        break;
      }
    }
  }

  const requested = looksLikePickup(quote?.deliveryLocation) ? "pickup" : "delivery";
  const fulfillmentMode = resolveWholesaleFulfillmentMode(requested, listingCountry);

  const deliveryLocation = String(quote?.deliveryLocation || "").trim();
  return {
    fulfillmentMode,
    listingCountry,
    shippingCity: fulfillmentMode === "pickup" ? null : (deliveryLocation.slice(0, 120) || null),
    shippingAddress: fulfillmentMode === "pickup" ? null : (deliveryLocation.slice(0, 500) || null),
    productId,
    warehouseId,
  };
}

/** Haiti-only Livrezon delivery row for a paid wholesale order. */
export async function ensureWholesaleLivrezonDelivery(orderId: number): Promise<number | null> {
  return db.transaction(async tx => {
    const [order] = await tx.select().from(wholesaleOrdersTable)
      .where(eq(wholesaleOrdersTable.id, orderId))
      .limit(1).for("update");
    if (!order?.paidAt || ["cancelled", "refunded", "disputed"].includes(order.status)) return null;
    if (order.fulfillmentMode !== "livrezon") return order.deliveryId ?? null;
    if (!isWholesaleHaitiCountry(order.listingCountry)) return order.deliveryId ?? null;
    if (order.deliveryId) return order.deliveryId;

    // Prefer warehouse tied to first product on the quotation.
    const items = await tx
      .select()
      .from(wholesaleQuotationItemsTable)
      .where(eq(wholesaleQuotationItemsTable.quotationId, order.quotationId));

    let warehouse: typeof wholesaleWarehousesTable.$inferSelect | null = null;
    for (const item of items) {
      if (!item.productId) continue;
      const [product] = await tx
        .select()
        .from(wholesaleProductsTable)
        .where(eq(wholesaleProductsTable.id, item.productId))
        .limit(1);
      if (product?.warehouseId) {
        const [wh] = await tx
          .select()
          .from(wholesaleWarehousesTable)
          .where(eq(wholesaleWarehousesTable.id, product.warehouseId))
          .limit(1);
        if (wh) {
          warehouse = wh;
          break;
        }
      }
    }

    if (!warehouse) {
      const [fallback] = await tx
        .select()
        .from(wholesaleWarehousesTable)
        .where(eq(wholesaleWarehousesTable.sellerId, order.sellerId))
        .limit(1);
      warehouse = fallback ?? null;
    }

    const pickupAddress = [
      warehouse?.address,
      warehouse?.city,
      warehouse?.region,
    ].filter(Boolean).join(", ") || warehouse?.city || "Depot pickup";

    const deliveryAddress = [
      order.shippingAddress,
      order.shippingCity,
      order.shippingRegion,
      order.shippingPostal,
    ].filter(Boolean).join(", ") || order.shippingCity || "Delivery";

    const listingPriceUsd = Math.max(0, Number(order.totalMinor || 0) / 100);
    const fees = snapshotModuleLivrezonFees({
      pickupCity: warehouse?.city || null,
      deliveryCity: order.shippingCity || null,
      listingPriceUsd,
    });

    const [delivery] = await tx.insert(deliveriesTable).values({
      transactionId: null,
      wholesaleOrderId: order.id,
      listingId: null,
      sellerId: order.sellerId,
      buyerId: order.buyerId,
      deliveryMethod: "motorcycle",
      pickupAddress,
      pickupCity: warehouse?.city || null,
      deliveryAddress,
      deliveryCity: order.shippingCity || null,
      country: "Haiti",
      status: "waiting",
      currency: fees.currency || order.currency || "HTG",
      feeLocal: fees.feeLocal,
      feeUsd: fees.feeUsd,
      totalAmount: fees.totalAmount,
      driverEarnings: fees.driverEarnings,
      commissionAmount: fees.commissionAmount,
      distanceKm: fees.distanceKm,
      packageReady: false,
    }).returning({ id: deliveriesTable.id });

    if (!delivery) return null;

    await tx.update(wholesaleOrdersTable).set({
      deliveryId: delivery.id,
      updatedAt: new Date(),
    }).where(eq(wholesaleOrdersTable.id, order.id));

    return delivery.id;
  });
}

/** After markWholesalePaymentPaid — create Haiti Livrezon row when applicable. */
export async function afterWholesalePaymentFulfillment(orderId: number): Promise<void> {
  const [order] = await db.select().from(wholesaleOrdersTable)
    .where(eq(wholesaleOrdersTable.id, orderId))
    .limit(1);
  if (!order?.paidAt) return;
  if (order.fulfillmentMode !== "livrezon") return;
  if (!isWholesaleHaitiCountry(order.listingCountry)) return;
  try {
    await ensureWholesaleLivrezonDelivery(order.id);
  } catch (err) {
    logger.error({ err, orderId: order.id }, "Wholesale Livrezon delivery create failed");
  }
}
