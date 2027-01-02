import { tryReleaseModulePayout, modulePayoutsEnabled } from "../lib/moduleSellerSettlement";
import { moduleCommissionMinor } from "../lib/moduleCommission";
import { transitionWholesaleOrder, wholesaleOrderActions } from "../lib/wholesaleOrderState";
import { catalogCountries, wholesaleRecordFilter } from "../lib/catalogScope";
import { Router } from "express";
import { and, desc, eq, or, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  conversationsTable,
  messagesTable,
  wholesaleProductsTable,
  wholesaleInquiriesTable,
  wholesaleQuotationsTable,
  wholesaleQuotationItemsTable,
  wholesaleQuotationVersionsTable,
  wholesalePaymentRequestsTable,
  wholesaleOrdersTable,
  wholesaleOrderEventsTable,
  wholesaleDisputesTable,
  wholesaleReviewsTable,
  wholesaleWarehousesTable,
} from "@workspace/db";
import { wholesaleChatDenial } from "../lib/wholesaleChatAccess";
import { validCount } from "../lib/wholesaleInput";
import { loadShowStockBySellerIds, viewerOwnsWholesaleProduct } from "../lib/wholesaleViewer";
import rateLimit from "express-rate-limit";
import { getRole, requireAuth } from "../middlewares/auth";
import { isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";
import { calculateWholesaleQuoteTotals, makeWholesalePublicRef } from "../lib/wholesalePricing";
import {
  assertWholesalePaymentMethodAllowed,
  resolveWholesaleAllowedPaymentMethods,
  wholesaleMethodsForCurrency,
} from "../lib/wholesalePaymentMethods";
import {
  WHOLESALE_QUOTE_MESSAGE_TYPE,
  WHOLESALE_PAYMENT_MESSAGE_TYPE,
  serializeWholesaleQuoteCard,
  serializeWholesalePaymentCard,
  wholesaleQuoteCardPreview,
  wholesalePaymentCardPreview,
  wholesaleQuoteClientMessageId,
  wholesalePaymentClientMessageId,
  type WholesaleQuoteCardPayload,
  type WholesalePaymentCardPayload,
} from "../lib/wholesaleQuoteChat";
import {
  createWholesalePaymentIntent,
  getWholesaleSellerSettlementStatus,
  payWholesaleWithFmCard,
} from "../lib/wholesaleStripe";
import {
  ensureWholesaleLivrezonDelivery,
} from "../lib/wholesaleFulfillment";
import { emitConvUpdate, emitNewMessage } from "../lib/socketServer";
import { validateWholesaleQuantity } from "../lib/wholesalePackaging";

const router = Router();

const QUOTE_STATUSES = [
  "draft",
  "pending",
  "change_requested",
  "accepted",
  "rejected",
  "expired",
  "paid",
  "cancelled",
] as const;

const ORDER_STATUSES = [
  "awaiting_payment",
  "payment_confirmed",
  "processing",
  "ready_for_shipment",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "disputed",
  "refunded",
] as const;

/** Staff read access (includes moderator) — list/detail only. */
function isAdmin(user: { isSuperAdmin?: boolean; isAdmin?: boolean; role?: string | null } | null | undefined) {
  if (!user) return false;
  if (user.isSuperAdmin || user.isAdmin) return true;
  const role = String(getRole(user as any) || user.role || "").trim().toLowerCase();
  return role === "superadmin" || role === "admin" || role === "moderator";
}

/** Commerce mutate (pay / ship / refund / quote edit as staff) — admin+ only. */
function isCommerceAdmin(user: Parameters<typeof getRole>[0]) {
  // Use the canonical role so legacy flags cannot override moderator or support assignments.
  const role = getRole(user);
  return role === "superadmin" || role === "admin";
}

// Check staff overrides separately from the buyer's and seller's own access.
async function inCommerceScope(user: Parameters<typeof catalogCountries>[0], kind: "quote" | "order" | "payment", id: number) {
  const filter = wholesaleRecordFilter(kind, catalogCountries(user));
  if (!filter) return true;
  const table = {quote: wholesaleQuotationsTable, order: wholesaleOrdersTable, payment: wholesalePaymentRequestsTable}[kind];
  const result = await db.execute(sql`select 1 from ${table} where ${table.id} = ${id} and ${filter}`);
  return result.rows.length > 0;
}

function isExpired(expiresAt: Date | null | undefined): boolean {
  return !!expiresAt && expiresAt.getTime() < Date.now();
}

function serializeWholesaleOrder(o: typeof wholesaleOrdersTable.$inferSelect) {
  return {
    id: o.id,
    publicRef: o.publicRef,
    actions: wholesaleOrderActions(o),
    quotationId: o.quotationId,
    paymentRequestId: o.paymentRequestId,
    buyerId: o.buyerId,
    sellerId: o.sellerId,
    conversationId: o.conversationId,
    status: o.status,
    total: o.totalMinor / 100,
    totalMinor: o.totalMinor,
    currency: o.currency,
    trackingRef: o.trackingRef,
    shippingNote: o.shippingNote,
    fulfillmentMode: o.fulfillmentMode,
    carrier: o.carrier,
    trackingNumber: o.trackingNumber || o.trackingRef,
    shippingName: o.shippingName,
    shippingPhone: o.shippingPhone,
    shippingCity: o.shippingCity,
    shippingAddress: o.shippingAddress,
    shippingRegion: o.shippingRegion,
    shippingPostal: o.shippingPostal,
    listingCountry: o.listingCountry,
    deliveryId: o.deliveryId,
    paidAt: o.paidAt ? o.paidAt.toISOString() : null,
    shippedAt: o.shippedAt ? o.shippedAt.toISOString() : null,
    deliveredAt: o.deliveredAt ? o.deliveredAt.toISOString() : null,
    createdAt: o.createdAt.toISOString(),
    updatedAt: o.updatedAt.toISOString(),
  };
}

function isWholesaleOrderPaid(order: typeof wholesaleOrdersTable.$inferSelect): boolean {
  return order.paidAt != null;
}

const ORDER_TRANSITIONS: Record<string, string[]> = {
  awaiting_payment: ["cancelled"],
  payment_confirmed: ["processing", "cancelled"],
  processing: ["ready_for_shipment", "cancelled"],
  ready_for_shipment: ["shipped", "cancelled"],
  shipped: ["out_for_delivery", "delivered", "disputed"],
  out_for_delivery: ["delivered", "disputed"],
  delivered: ["disputed"],
  disputed: ["refunded", "delivered"],
  cancelled: [],
  refunded: [],
};

const wholesaleQuoteWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many wholesale requests. Please wait a moment." },
});

async function loadQuoteBundle(quotationId: number) {
  const [quote] = await db
    .select()
    .from(wholesaleQuotationsTable)
    .where(eq(wholesaleQuotationsTable.id, quotationId))
    .limit(1);
  if (!quote) return null;
  const items = await db
    .select()
    .from(wholesaleQuotationItemsTable)
    .where(eq(wholesaleQuotationItemsTable.quotationId, quotationId));
  const [seller] = await db
    .select({ id: usersTable.id, name: usersTable.name, country: usersTable.country })
    .from(usersTable)
    .where(eq(usersTable.id, quote.sellerId))
    .limit(1);
  const [buyer] = await db
    .select({ id: usersTable.id, name: usersTable.name, country: usersTable.country })
    .from(usersTable)
    .where(eq(usersTable.id, quote.buyerId))
    .limit(1);
  return { quote, items, seller, buyer };
}

function serializeQuote(bundle: NonNullable<Awaited<ReturnType<typeof loadQuoteBundle>>>) {
  const { quote, items, seller, buyer } = bundle;
  const expired = quote.status === "pending" && isExpired(quote.expiresAt);
  return {
    id: quote.id,
    publicRef: quote.publicRef,
    buyerId: quote.buyerId,
    sellerId: quote.sellerId,
    conversationId: quote.conversationId,
    inquiryId: quote.inquiryId,
    status: expired ? "expired" : quote.status,
    currency: quote.currency,
    discountType: quote.discountType,
    discountValue: quote.discountValue,
    shippingCost: quote.shippingCost,
    taxPercent: quote.taxPercent,
    taxAmount: quote.taxAmount,
    subtotal: quote.subtotal,
    discountAmount: quote.discountAmount,
    total: quote.total,
    totalMinor: quote.totalMinor,
    deliveryEstimateDays: quote.deliveryEstimateDays,
    deliveryLocation: quote.deliveryLocation,
    preferredDeliveryDate: quote.preferredDeliveryDate,
    buyerRequirements: quote.buyerRequirements,
    commercialTerms: quote.commercialTerms,
    changeRequestNote: quote.changeRequestNote,
    expiresAt: quote.expiresAt?.toISOString() ?? null,
    version: quote.version,
    parentQuotationId: quote.parentQuotationId,
    lockedAt: quote.lockedAt?.toISOString() ?? null,
    acceptedAt: quote.acceptedAt?.toISOString() ?? null,
    rejectedAt: quote.rejectedAt?.toISOString() ?? null,
    paidAt: quote.paidAt?.toISOString() ?? null,
    termsAcceptedAt: quote.termsAcceptedAt?.toISOString() ?? null,
    createdAt: quote.createdAt.toISOString(),
    updatedAt: quote.updatedAt.toISOString(),
    sellerName: seller?.name ?? null,
    buyerName: buyer?.name ?? null,
    items: items.map((it) => ({
      id: it.id,
      productId: it.productId,
      title: it.title,
      imageUrl: it.imageUrl,
      quantity: it.quantity,
      minOrderQty: it.minOrderQty,
      unitPrice: it.unitPrice,
      lineSubtotal: it.lineSubtotal,
    })),
  };
}

async function ensureConversation(buyerId: number, sellerId: number, conversationId?: number | null) {
  if (
    !Number.isFinite(buyerId) ||
    !Number.isFinite(sellerId) ||
    buyerId <= 0 ||
    sellerId <= 0 ||
    Number(buyerId) === Number(sellerId)
  ) {
    throw Object.assign(new Error("Cannot chat with yourself"), {
      status: 400,
      code: "SELF_INTERACTION_NOT_ALLOWED",
    });
  }
  if (conversationId) {
    const [existing] = await db
      .select()
      .from(conversationsTable)
      .where(eq(conversationsTable.id, conversationId))
      .limit(1);
    if (existing) {
      if (Number(existing.buyerId) === Number(existing.sellerId)) {
        throw Object.assign(new Error("Cannot chat with yourself"), {
          status: 400,
          code: "SELF_INTERACTION_NOT_ALLOWED",
        });
      }
      const sameParties =
        Number(existing.buyerId) === Number(buyerId)
        && Number(existing.sellerId) === Number(sellerId)
        && String(existing.conversationType || "") === "wholesale";
      if (!sameParties) {
        throw Object.assign(new Error("Conversation not found"), { status: 404 });
      }
      return existing.id;
    }
  }
  const [open] = await db
    .select()
    .from(conversationsTable)
    .where(
      and(
        eq(conversationsTable.buyerId, buyerId),
        eq(conversationsTable.sellerId, sellerId),
        eq(conversationsTable.conversationType, "wholesale"),
      ),
    )
    .orderBy(desc(conversationsTable.lastMessageAt))
    .limit(1);
  if (open) return open.id;
  const [created] = await db
    .insert(conversationsTable)
    .values({
      listingId: null,
      buyerId,
      sellerId,
      conversationType: "wholesale",
      lastMessage: "Wholesale quotation",
      lastMessageAt: new Date(),
    })
    .returning();
  return created.id;
}

async function postQuoteCardToChat(
  bundle: NonNullable<Awaited<ReturnType<typeof loadQuoteBundle>>>,
  senderId: number,
): Promise<void> {
  const { quote, items, seller } = bundle;
  if (!quote.conversationId) return;
  const payload: WholesaleQuoteCardPayload = {
    v: 1,
    kind: "wholesale_quote_card",
    quotationId: quote.id,
    publicRef: quote.publicRef,
    status: quote.status,
    supplierName: seller?.name ?? null,
    currency: quote.currency,
    items: items.map((it) => ({
      productId: it.productId,
      title: it.title,
      imageUrl: it.imageUrl,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      lineSubtotal: it.lineSubtotal,
    })),
    subtotal: quote.subtotal,
    discountAmount: quote.discountAmount,
    shippingCost: quote.shippingCost,
    taxAmount: quote.taxAmount,
    total: quote.total,
    expiresAt: quote.expiresAt?.toISOString() ?? null,
    deliveryEstimateDays: quote.deliveryEstimateDays,
    deliveryLocation: quote.deliveryLocation,
    commercialTerms: quote.commercialTerms,
    version: quote.version,
  };
  const content = serializeWholesaleQuoteCard(payload);
  const preview = wholesaleQuoteCardPreview(payload);
  const clientMessageId = wholesaleQuoteClientMessageId(quote.id, quote.version);
  const [msg] = await db
    .insert(messagesTable)
    .values({
      conversationId: quote.conversationId,
      senderId,
      content,
      messageType: WHOLESALE_QUOTE_MESSAGE_TYPE,
      imageUrl: items[0]?.imageUrl ?? null,
      mediaUrl: items[0]?.imageUrl ?? null,
      clientMessageId,
    })
    .onConflictDoNothing()
    .returning();
  if (!msg) return;
  await db
    .update(conversationsTable)
    .set({ lastMessage: preview, lastMessageAt: msg.createdAt })
    .where(eq(conversationsTable.id, quote.conversationId));
  emitNewMessage(quote.conversationId, msg);
  emitConvUpdate(quote.conversationId, { lastMessage: preview });
}

async function snapshotQuoteVersion(
  quotationId: number,
  version: number,
  createdBy: number,
  changeNote: string,
) {
  const bundle = await loadQuoteBundle(quotationId);
  if (!bundle) return;
  await db.insert(wholesaleQuotationVersionsTable).values({
    quotationId,
    version,
    snapshotJson: JSON.stringify(serializeQuote(bundle)),
    changeNote,
    createdBy,
  });
}

async function resolveLineItems(rawItems: any[], sellerId: number) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: "At least one product line is required" as const };
  }
  const lines: Array<{
    productId: number | null;
    title: string;
    imageUrl: string | null;
    quantity: number;
    minOrderQty: number;
    unitPrice: number;
  }> = [];
  const combinedQtyByProduct = new Map<number, number>();
  const stockByProduct = new Map<number, { title: string; stock: number }>();

  for (const raw of rawItems) {
    if (raw?.productId != null && !validCount(raw.productId)) {
      return { error: "Invalid product id" as const };
    }
    if (raw?.quantity != null && !validCount(raw.quantity)) {
      return { error: "INVALID_WHOLESALE_QUANTITY" as const };
    }
    const productId = raw?.productId != null ? Number(raw.productId) : null;
    let title = String(raw?.title || "").trim().slice(0, 200);
    let imageUrl = raw?.imageUrl ? String(raw.imageUrl).slice(0, 500) : null;
    let minOrderQty = Math.max(1, Math.floor(Number(raw?.minOrderQty) || 1));
    let unitPrice = Number(raw?.unitPrice);
    let quantity: number;

    if (productId && Number.isFinite(productId)) {
      const [product] = await db
        .select()
        .from(wholesaleProductsTable)
        .where(eq(wholesaleProductsTable.id, productId))
        .limit(1);
      if (!product || product.sellerId !== sellerId) {
        return { error: `Product ${productId} not found for seller` as const };
      }
      title = title || product.title;
      imageUrl = imageUrl || (Array.isArray(product.images) ? product.images[0] ?? null : null);
      minOrderQty = Math.max(1, Number(product.minOrderQty) || 1);
      const step = Number(product.quantityIncrement ?? 1);
      const base = Math.max(1, Number(product.minOrderQty) || 1);
      const availableStock = Math.max(0, Math.floor(Number(product.stockQuantity) || 0));
      const requestedQty =
        raw.quantity == null ? minOrderQty : Number(raw.quantity);

      if (
        !Number.isSafeInteger(requestedQty) ||
        requestedQty < minOrderQty ||
        !Number.isSafeInteger(step) ||
        step < 1 ||
        (requestedQty - base) % step !== 0
      ) {
        return { error: "INVALID_WHOLESALE_QUANTITY" as const };
      }

      if (requestedQty > availableStock) {
        return { error: "INSUFFICIENT_WHOLESALE_STOCK" as const };
      }

      // Reuse packaging helper semantics (MOQ / increment / stock).
      if (!validateWholesaleQuantity(requestedQty, minOrderQty, step, availableStock)) {
        return { error: "INVALID_WHOLESALE_QUANTITY" as const };
      }

      quantity = requestedQty;
      if (!Number.isFinite(unitPrice) || unitPrice < 0) unitPrice = Number(product.unitPrice);
      combinedQtyByProduct.set(
        productId,
        (combinedQtyByProduct.get(productId) ?? 0) + quantity,
      );
      stockByProduct.set(productId, {
        title: product.title,
        stock: Math.max(0, Math.floor(Number(product.stockQuantity) || 0)),
      });
    } else {
      if (raw?.minOrderQty != null && !validCount(raw.minOrderQty)) {
        return { error: "INVALID_WHOLESALE_QUANTITY" as const };
      }
      quantity = Number(raw?.quantity ?? minOrderQty);
      if (quantity < minOrderQty) return { error: "INVALID_WHOLESALE_QUANTITY" as const };
    }
    if (!title) return { error: "Each line needs a title" as const };
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return { error: "Each line needs a valid unit price" as const };
    }
    lines.push({ productId, title, imageUrl, quantity, minOrderQty, unitPrice });
  }

  for (const [productId, totalQty] of combinedQtyByProduct) {
    const stockInfo = stockByProduct.get(productId);
    if (stockInfo && totalQty > stockInfo.stock) {
      return { error: "INSUFFICIENT_WHOLESALE_STOCK" as const };
    }
  }

  return { lines };
}

/* ─── Buyer: request quote from PDP ─────────────────────────────────────── */

router.post("/wholesale/quote-requests", requireAuth, wholesaleQuoteWriteLimiter, async (req, res): Promise<void> => {
  const buyerId = req.userId!;
  const sellerId = Number(req.body?.sellerId);
  const productId = Number(req.body?.productId);
  const qty = Number(req.body?.qty);
  const deliveryLocation = String(req.body?.deliveryLocation ?? "").trim().slice(0, 300);
  const preferredDeliveryDate = String(req.body?.preferredDeliveryDate ?? "").trim().slice(0, 40) || null;
  const buyerRequirements = String(req.body?.additionalRequirements ?? req.body?.buyerRequirements ?? "")
    .trim()
    .slice(0, 4000);

  if (!Number.isFinite(sellerId) || sellerId <= 0) {
    res.status(400).json({ error: "Invalid seller" });
    return;
  }
  if (buyerId === sellerId) {
    res.status(400).json({ error: "Cannot request a quote from yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (!Number.isFinite(productId) || productId <= 0) {
    res.status(400).json({ error: "Product id is required" });
    return;
  }

  const [row] = await db
    .select({
      product: wholesaleProductsTable,
      warehouse: wholesaleWarehousesTable,
    })
    .from(wholesaleProductsTable)
    .leftJoin(wholesaleWarehousesTable, eq(wholesaleProductsTable.warehouseId, wholesaleWarehousesTable.id))
    .where(eq(wholesaleProductsTable.id, productId))
    .limit(1);
  if (!row?.product || row.product.sellerId !== sellerId) {
    res.status(404).json({ error: "Product not found" });
    return;
  }
  const product = row.product;
  if (await viewerOwnsWholesaleProduct({
    userId: buyerId, productSellerId: sellerId, warehouseSellerId: row.warehouse?.sellerId,
  })) {
    res.status(400).json({ error: "Cannot request a quote from yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  const denial = wholesaleChatDenial(req.user!, row);
  if (denial) {
    res.status(denial.status).json({ error: denial.error });
    return;
  }
  // A request reserves no stock. As in chat, never disclose private counts via a rejection threshold.
  const visibility = await loadShowStockBySellerIds([sellerId]);
  const cap = visibility.get(sellerId) === false ? 2147483647 : product.stockQuantity;
  if (!validCount(req.body?.qty) || !validateWholesaleQuantity(qty, product.minOrderQty, product.quantityIncrement, cap)) {
    res.status(400).json({ error: "INVALID_WHOLESALE_QUANTITY" });
    return;
  }

  const conversationId = await ensureConversation(buyerId, sellerId, null);
  const [inquiry] = await db
    .insert(wholesaleInquiriesTable)
    .values({
      buyerId,
      sellerId,
      productId,
      qty,
      message: [
        deliveryLocation ? `Delivery: ${deliveryLocation}` : "",
        preferredDeliveryDate ? `Preferred date: ${preferredDeliveryDate}` : "",
        buyerRequirements,
      ]
        .filter(Boolean)
        .join("\n")
        .slice(0, 2000),
      status: "open",
      conversationId,
    })
    .returning();

  const requestText = [
    "Wholesale quotation request",
    `Product: ${product.title}`,
    `Quantity: ${qty}`,
    deliveryLocation ? `Delivery location: ${deliveryLocation}` : null,
    preferredDeliveryDate ? `Preferred delivery date: ${preferredDeliveryDate}` : null,
    buyerRequirements ? `Requirements: ${buyerRequirements}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const [msg] = await db
    .insert(messagesTable)
    .values({
      conversationId,
      senderId: buyerId,
      content: requestText,
      messageType: "text",
      clientMessageId: `wholesale-quote-req-${inquiry.id}`,
    })
    .onConflictDoNothing()
    .returning();

  if (msg) {
    await db
      .update(conversationsTable)
      .set({ lastMessage: requestText.slice(0, 180), lastMessageAt: msg.createdAt })
      .where(eq(conversationsTable.id, conversationId));
    emitNewMessage(conversationId, msg);
    emitConvUpdate(conversationId, { lastMessage: requestText.slice(0, 180) });
  }

  res.status(201).json({
    inquiry,
    conversationId,
    message: "Quotation request sent to supplier conversation",
  });
});

/* ─── List quotations ───────────────────────────────────────────────────── */

router.get("/wholesale/quotations", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const role = String(req.query.role || "all");
  const status = req.query.status ? String(req.query.status) : null;
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));

  const conds = [];
  if (role === "seller") conds.push(eq(wholesaleQuotationsTable.sellerId, userId));
  else if (role === "buyer") conds.push(eq(wholesaleQuotationsTable.buyerId, userId));
  else if (!isAdmin(req.user)) {
    conds.push(
      or(
        eq(wholesaleQuotationsTable.buyerId, userId),
        eq(wholesaleQuotationsTable.sellerId, userId),
      )!,
    );
  } else {
    conds.push(wholesaleRecordFilter("quote", catalogCountries(req.user!)));
  }
  if (status) conds.push(eq(wholesaleQuotationsTable.status, status));

  const rows = await db
    .select()
    .from(wholesaleQuotationsTable)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(wholesaleQuotationsTable.updatedAt))
    .limit(limit);

  const bundles = [];
  for (const row of rows) {
    const bundle = await loadQuoteBundle(row.id);
    if (bundle) bundles.push(serializeQuote(bundle));
  }
  res.json({ quotations: bundles });
});

router.get("/wholesale/quotations/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const bundle = await loadQuoteBundle(id);
  if (!bundle) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }
  const party =
    bundle.quote.buyerId === userId ||
    bundle.quote.sellerId === userId ||
    (isAdmin(req.user) && await inCommerceScope(req.user!, "quote", id));
  if (!party) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }

  if (bundle.quote.status === "pending" && isExpired(bundle.quote.expiresAt)) {
    await db
      .update(wholesaleQuotationsTable)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(wholesaleQuotationsTable.id, id));
    bundle.quote.status = "expired";
  }

  const versions = await db
    .select()
    .from(wholesaleQuotationVersionsTable)
    .where(eq(wholesaleQuotationVersionsTable.quotationId, id))
    .orderBy(desc(wholesaleQuotationVersionsTable.version));

  res.json({
    quotation: serializeQuote(bundle),
    versions: versions.map((v) => ({
      id: v.id,
      version: v.version,
      changeNote: v.changeNote,
      createdBy: v.createdBy,
      createdAt: v.createdAt.toISOString(),
      snapshot: (() => {
        try {
          return JSON.parse(v.snapshotJson);
        } catch {
          return null;
        }
      })(),
    })),
  });
});

/* ─── Seller create / update / send / duplicate ─────────────────────────── */

router.post("/wholesale/quotations", requireAuth, async (req, res): Promise<void> => {
  const sellerId = req.userId!;
  const buyerId = Number(req.body?.buyerId);
  if (!Number.isFinite(buyerId) || buyerId <= 0 || buyerId === sellerId) {
    res.status(400).json({
      error: buyerId === sellerId ? "Cannot create a quotation for yourself" : "Valid buyerId is required",
      ...(buyerId === sellerId ? { code: "SELF_INTERACTION_NOT_ALLOWED" } : {}),
    });
    return;
  }

  const resolved = await resolveLineItems(req.body?.items, sellerId);
  if ("error" in resolved) {
    res.status(400).json({ error: resolved.error });
    return;
  }

  const totals = calculateWholesaleQuoteTotals({
    lines: resolved.lines!,
    discountType: req.body?.discountType,
    discountValue: req.body?.discountValue,
    shippingCost: req.body?.shippingCost,
    taxPercent: req.body?.taxPercent,
  });

  let conversationId: number;
  try {
    conversationId = await ensureConversation(
      buyerId,
      sellerId,
      req.body?.conversationId != null ? Number(req.body.conversationId) : null,
    );
  } catch (err: any) {
    res.status(Number(err?.status) || 400).json({
      error: err?.message || "Could not open wholesale conversation",
      ...(err?.code ? { code: err.code } : {}),
    });
    return;
  }

  const expiresAt = req.body?.expiresAt ? new Date(String(req.body.expiresAt)) : null;
  const sendNow = !!req.body?.send;
  const status = sendNow ? "pending" : "draft";

  const [created] = await db
    .insert(wholesaleQuotationsTable)
    .values({
      publicRef: "tmp",
      buyerId,
      sellerId,
      conversationId,
      inquiryId: req.body?.inquiryId != null ? Number(req.body.inquiryId) : null,
      status,
      currency: String(req.body?.currency || "USD").slice(0, 8).toUpperCase(),
      discountType: String(req.body?.discountType || "none"),
      discountValue: Number(req.body?.discountValue) || 0,
      shippingCost: totals.shippingCost,
      taxPercent: Number(req.body?.taxPercent) || 0,
      taxAmount: totals.taxAmount,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      total: totals.total,
      totalMinor: totals.totalMinor,
      deliveryEstimateDays:
        req.body?.deliveryEstimateDays != null ? Number(req.body.deliveryEstimateDays) : null,
      deliveryLocation: req.body?.deliveryLocation
        ? String(req.body.deliveryLocation).slice(0, 300)
        : null,
      preferredDeliveryDate: req.body?.preferredDeliveryDate
        ? String(req.body.preferredDeliveryDate).slice(0, 40)
        : null,
      buyerRequirements: String(req.body?.buyerRequirements || "").slice(0, 4000),
      commercialTerms: String(req.body?.commercialTerms || "").slice(0, 8000),
      expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
      version: 1,
      parentQuotationId: req.body?.parentQuotationId != null ? Number(req.body.parentQuotationId) : null,
    })
    .returning();

  const publicRef = makeWholesalePublicRef("WQ", created.id);
  await db
    .update(wholesaleQuotationsTable)
    .set({ publicRef })
    .where(eq(wholesaleQuotationsTable.id, created.id));

  for (let i = 0; i < resolved.lines!.length; i++) {
    const line = resolved.lines![i];
    const calc = totals.lines[i];
    await db.insert(wholesaleQuotationItemsTable).values({
      quotationId: created.id,
      productId: line.productId,
      title: line.title,
      imageUrl: line.imageUrl,
      quantity: calc.quantity,
      minOrderQty: line.minOrderQty,
      unitPrice: calc.unitPrice,
      lineSubtotal: calc.lineSubtotal,
    });
  }

  await snapshotQuoteVersion(created.id, 1, sellerId, sendNow ? "Sent quotation" : "Draft created");

  if (sendNow) {
    const bundle = await loadQuoteBundle(created.id);
    if (bundle) await postQuoteCardToChat(bundle, sellerId);
    if (created.inquiryId) {
      await db
        .update(wholesaleInquiriesTable)
        .set({ status: "quoted", updatedAt: new Date() })
        .where(eq(wholesaleInquiriesTable.id, created.inquiryId));
    }
  }

  const bundle = await loadQuoteBundle(created.id);
  res.status(201).json({ quotation: bundle ? serializeQuote(bundle) : null });
});

router.patch("/wholesale/quotations/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const bundle = await loadQuoteBundle(id);
  if (!bundle) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }
  const { quote } = bundle;
  const isSeller = quote.sellerId === userId || (isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "quote", id));
  if (!isSeller) {
    res.status(403).json({ error: "Only the supplier can edit quotations" });
    return;
  }
  if (quote.lockedAt || ["accepted", "paid", "rejected", "cancelled"].includes(quote.status)) {
    res.status(409).json({
      error: "Accepted or closed quotations cannot be silently changed. Duplicate to revise.",
      code: "QUOTE_LOCKED",
    });
    return;
  }

  let lines = bundle.items.map((it) => ({
    productId: it.productId,
    title: it.title,
    imageUrl: it.imageUrl,
    quantity: it.quantity,
    minOrderQty: it.minOrderQty,
    unitPrice: it.unitPrice,
  }));
  if (req.body?.items) {
    const resolved = await resolveLineItems(req.body.items, quote.sellerId);
    if ("error" in resolved) {
      res.status(400).json({ error: resolved.error });
      return;
    }
    lines = resolved.lines!;
  }

  const totals = calculateWholesaleQuoteTotals({
    lines,
    discountType: req.body?.discountType ?? quote.discountType,
    discountValue: req.body?.discountValue ?? quote.discountValue,
    shippingCost: req.body?.shippingCost ?? quote.shippingCost,
    taxPercent: req.body?.taxPercent ?? quote.taxPercent,
  });

  const commercialChange = Boolean(
    req.body?.items
    || req.body?.discountType != null
    || req.body?.discountValue != null
    || req.body?.shippingCost != null
    || req.body?.taxPercent != null
    || req.body?.currency != null
    || req.body?.commercialTerms != null
    || req.body?.expiresAt != null
    || req.body?.deliveryEstimateDays != null
    || req.body?.deliveryLocation != null,
  );
  const nextVersion = quote.version + (commercialChange ? 1 : 0);
  const sendNow = !!req.body?.send;
  const patch: Record<string, unknown> = {
    updatedAt: new Date(),
    discountType: String(req.body?.discountType ?? quote.discountType),
    discountValue: Number(req.body?.discountValue ?? quote.discountValue) || 0,
    shippingCost: totals.shippingCost,
    taxPercent: Number(req.body?.taxPercent ?? quote.taxPercent) || 0,
    taxAmount: totals.taxAmount,
    subtotal: totals.subtotal,
    discountAmount: totals.discountAmount,
    total: totals.total,
    totalMinor: totals.totalMinor,
    version: nextVersion,
  };
  if (req.body?.commercialTerms != null) patch.commercialTerms = String(req.body.commercialTerms).slice(0, 8000);
  if (req.body?.deliveryEstimateDays != null) patch.deliveryEstimateDays = Number(req.body.deliveryEstimateDays);
  if (req.body?.deliveryLocation != null) patch.deliveryLocation = String(req.body.deliveryLocation).slice(0, 300);
  if (req.body?.expiresAt != null) {
    const d = new Date(String(req.body.expiresAt));
    patch.expiresAt = Number.isNaN(d.getTime()) ? null : d;
  }
  if (req.body?.currency) patch.currency = String(req.body.currency).slice(0, 8).toUpperCase();
  if (sendNow) patch.status = "pending";
  else if (req.body?.status && QUOTE_STATUSES.includes(req.body.status)) {
    if (req.body.status === "pending" || req.body.status === "draft" || req.body.status === "cancelled") {
      patch.status = req.body.status;
    }
  }

  await db.update(wholesaleQuotationsTable).set(patch as any).where(eq(wholesaleQuotationsTable.id, id));

  if (req.body?.items) {
    await db.delete(wholesaleQuotationItemsTable).where(eq(wholesaleQuotationItemsTable.quotationId, id));
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const calc = totals.lines[i];
      await db.insert(wholesaleQuotationItemsTable).values({
        quotationId: id,
        productId: line.productId,
        title: line.title,
        imageUrl: line.imageUrl,
        quantity: calc.quantity,
        minOrderQty: line.minOrderQty,
        unitPrice: calc.unitPrice,
        lineSubtotal: calc.lineSubtotal,
      });
    }
  }

  if (nextVersion !== quote.version) {
    await snapshotQuoteVersion(id, nextVersion, userId, String(req.body?.changeNote || "Revised quotation"));
  }

  const updated = await loadQuoteBundle(id);
  const alreadySent = quote.status !== "draft" || Boolean(quote.conversationId);
  if (updated && (sendNow || (commercialChange && alreadySent && quote.status !== "draft"))) {
    await postQuoteCardToChat(updated, userId);
  }
  res.json({ quotation: updated ? serializeQuote(updated) : null });
});

router.post("/wholesale/quotations/:id/duplicate", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const bundle = await loadQuoteBundle(id);
  if (!bundle) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }
  if (bundle.quote.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "quote", id))) {
    res.status(403).json({ error: "Only the supplier can duplicate quotations" });
    return;
  }

  req.body = {
    buyerId: bundle.quote.buyerId,
    conversationId: bundle.quote.conversationId,
    inquiryId: bundle.quote.inquiryId,
    currency: bundle.quote.currency,
    discountType: bundle.quote.discountType,
    discountValue: bundle.quote.discountValue,
    shippingCost: bundle.quote.shippingCost,
    taxPercent: bundle.quote.taxPercent,
    deliveryEstimateDays: bundle.quote.deliveryEstimateDays,
    deliveryLocation: bundle.quote.deliveryLocation,
    preferredDeliveryDate: bundle.quote.preferredDeliveryDate,
    buyerRequirements: bundle.quote.buyerRequirements,
    commercialTerms: bundle.quote.commercialTerms,
    expiresAt: bundle.quote.expiresAt,
    parentQuotationId: bundle.quote.id,
    send: false,
    items: bundle.items.map((it) => ({
      productId: it.productId,
      title: it.title,
      imageUrl: it.imageUrl,
      quantity: it.quantity,
      minOrderQty: it.minOrderQty,
      unitPrice: it.unitPrice,
    })),
  };
  // Re-enter create handler logic inline by forwarding — call create path via recursive approach:
  // simplest: redirect body into create by invoking next middleware pattern — instead duplicate insert here.
  const totals = calculateWholesaleQuoteTotals({
    lines: req.body.items,
    discountType: req.body.discountType,
    discountValue: req.body.discountValue,
    shippingCost: req.body.shippingCost,
    taxPercent: req.body.taxPercent,
  });
  const [created] = await db
    .insert(wholesaleQuotationsTable)
    .values({
      publicRef: "tmp",
      buyerId: bundle.quote.buyerId,
      sellerId: bundle.quote.sellerId,
      conversationId: bundle.quote.conversationId,
      inquiryId: bundle.quote.inquiryId,
      status: "draft",
      currency: bundle.quote.currency,
      discountType: bundle.quote.discountType,
      discountValue: bundle.quote.discountValue,
      shippingCost: totals.shippingCost,
      taxPercent: bundle.quote.taxPercent,
      taxAmount: totals.taxAmount,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      total: totals.total,
      totalMinor: totals.totalMinor,
      deliveryEstimateDays: bundle.quote.deliveryEstimateDays,
      deliveryLocation: bundle.quote.deliveryLocation,
      preferredDeliveryDate: bundle.quote.preferredDeliveryDate,
      buyerRequirements: bundle.quote.buyerRequirements,
      commercialTerms: bundle.quote.commercialTerms,
      expiresAt: bundle.quote.expiresAt,
      version: 1,
      parentQuotationId: bundle.quote.id,
    })
    .returning();
  const publicRef = makeWholesalePublicRef("WQ", created.id);
  await db.update(wholesaleQuotationsTable).set({ publicRef }).where(eq(wholesaleQuotationsTable.id, created.id));
  for (let i = 0; i < bundle.items.length; i++) {
    const it = bundle.items[i];
    const calc = totals.lines[i];
    await db.insert(wholesaleQuotationItemsTable).values({
      quotationId: created.id,
      productId: it.productId,
      title: it.title,
      imageUrl: it.imageUrl,
      quantity: calc.quantity,
      minOrderQty: it.minOrderQty,
      unitPrice: calc.unitPrice,
      lineSubtotal: calc.lineSubtotal,
    });
  }
  await snapshotQuoteVersion(created.id, 1, userId, `Duplicated from ${bundle.quote.publicRef}`);
  const out = await loadQuoteBundle(created.id);
  res.status(201).json({ quotation: out ? serializeQuote(out) : null });
});

/* ─── Buyer respond: accept / decline / request changes ─────────────────── */

router.post("/wholesale/quotations/:id/respond", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const action = String(req.body?.action || "").toLowerCase();
  const note = String(req.body?.note || "").trim().slice(0, 2000);
  const acceptTerms = !!req.body?.acceptTerms;

  const bundle = await loadQuoteBundle(id);
  if (!bundle) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }
  const { quote } = bundle;
  if (quote.sellerId === userId || quote.sellerId === quote.buyerId) {
    res.status(403).json({ error: "Cannot transact with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (quote.buyerId !== userId && !(isAdmin(req.user) && await inCommerceScope(req.user!, "quote", id))) {
    res.status(403).json({ error: "Only the buyer can respond to this quotation" });
    return;
  }
  if (isExpired(quote.expiresAt) && quote.status === "pending") {
    await db.update(wholesaleQuotationsTable).set({ status: "expired", updatedAt: new Date() }).where(eq(wholesaleQuotationsTable.id, id));
    res.status(409).json({ error: "Quotation expired", code: "QUOTE_EXPIRED" });
    return;
  }
  if (!["pending", "change_requested"].includes(quote.status)) {
    res.status(409).json({ error: `Cannot respond to quotation in status ${quote.status}` });
    return;
  }

  if (action === "accept") {
    if (!acceptTerms) {
      res.status(400).json({
        error: "You must accept Wholesale Terms and Conditions before accepting a quotation",
        code: "TERMS_REQUIRED",
      });
      return;
    }
    const expectedVersion = Number(req.body?.expectedVersion);
    const accepted = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select()
        .from(wholesaleQuotationsTable)
        .where(eq(wholesaleQuotationsTable.id, id))
        .for("update")
        .limit(1);
      if (!locked) return { ok: false as const, status: 404, body: { error: "Quotation not found" } };
      if (!Number.isInteger(expectedVersion) || expectedVersion !== locked.version) {
        return {
          ok: false as const,
          status: 409,
          body: {
            error: "Quotation changed. Review the new price before accepting.",
            code: "QUOTE_CHANGED",
            version: locked.version,
            total: locked.total,
            currency: locked.currency,
          },
        };
      }
      if (!["pending", "change_requested"].includes(locked.status)) {
        return {
          ok: false as const,
          status: 409,
          body: { error: `Cannot respond to quotation in status ${locked.status}` },
        };
      }
      await tx
        .update(wholesaleQuotationsTable)
        .set({
          status: "accepted",
          acceptedAt: new Date(),
          lockedAt: new Date(),
          termsAcceptedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(wholesaleQuotationsTable.id, id));
      return { ok: true as const };
    });
    if (!accepted.ok) {
      res.status(accepted.status).json(accepted.body);
      return;
    }
  } else if (action === "decline" || action === "reject") {
    await db
      .update(wholesaleQuotationsTable)
      .set({
        status: "rejected",
        rejectedAt: new Date(),
        changeRequestNote: note || null,
        updatedAt: new Date(),
      })
      .where(eq(wholesaleQuotationsTable.id, id));
  } else if (action === "request_changes" || action === "changes") {
    await db
      .update(wholesaleQuotationsTable)
      .set({
        status: "change_requested",
        changeRequestNote: note || "Buyer requested changes",
        updatedAt: new Date(),
      })
      .where(eq(wholesaleQuotationsTable.id, id));
  } else {
    res.status(400).json({ error: "action must be accept | decline | request_changes" });
    return;
  }

  const updated = await loadQuoteBundle(id);
  if (updated?.quote.conversationId) {
    const label =
      action === "accept"
        ? `Buyer accepted quotation ${quote.publicRef}`
        : action === "request_changes" || action === "changes"
          ? `Buyer requested changes on ${quote.publicRef}${note ? `: ${note}` : ""}`
          : `Buyer declined quotation ${quote.publicRef}${note ? `: ${note}` : ""}`;
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId: updated.quote.conversationId,
        senderId: userId,
        content: label,
        messageType: "text",
        clientMessageId: `wholesale-quote-resp-${id}-${action}-${Date.now()}`,
      })
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: label.slice(0, 180), lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, updated.quote.conversationId));
      emitNewMessage(updated.quote.conversationId, msg);
    }
  }

  res.json({ quotation: updated ? serializeQuote(updated) : null });
});

/* ─── Payment request ───────────────────────────────────────────────────── */

router.post("/wholesale/quotations/:id/payment-request", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const bundle = await loadQuoteBundle(id);
  if (!bundle) {
    res.status(404).json({ error: "Quotation not found" });
    return;
  }
  const { quote, seller, buyer } = bundle;
  if (quote.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "quote", id))) {
    res.status(403).json({ error: "Only the supplier can send a payment request" });
    return;
  }
  if (quote.buyerId === userId || quote.sellerId === quote.buyerId) {
    res.status(403).json({ error: "Cannot transact with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (quote.status !== "accepted") {
    res.status(409).json({ error: "Quotation must be accepted before payment request" });
    return;
  }

  const [existingPaid] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(
      and(
        eq(wholesalePaymentRequestsTable.quotationId, id),
        eq(wholesalePaymentRequestsTable.status, "paid"),
      ),
    )
    .limit(1);
  if (existingPaid) {
    res.status(409).json({ error: "Quotation already paid", code: "ALREADY_PAID" });
    return;
  }

  const [pending] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(
      and(
        eq(wholesalePaymentRequestsTable.quotationId, id),
        eq(wholesalePaymentRequestsTable.status, "pending"),
      ),
    )
    .limit(1);
  if (pending) {
    res.json({ paymentRequest: pending, reused: true });
    return;
  }

  // Listing country from first product warehouse/country
  let listingCountry = seller?.country ?? null;
  const firstProductId = bundle.items.find((i) => i.productId)?.productId;
  if (firstProductId) {
    const [p] = await db
      .select({ country: wholesaleProductsTable.country })
      .from(wholesaleProductsTable)
      .where(eq(wholesaleProductsTable.id, firstProductId))
      .limit(1);
    if (p?.country) listingCountry = p.country;
  }

  const allowedRaw = resolveWholesaleAllowedPaymentMethods({
    userAgent: req.get("user-agent"),
    buyerCountry: buyer?.country,
    listingCountry,
  });
  const allowed = {
    ...allowedRaw,
    methods: wholesaleMethodsForCurrency(allowedRaw.methods, quote.currency),
  };

  // Serialize competing taps from desktop and mobile on the same accepted quotation.
  const created = await db.transaction(async tx => {
    const [locked] = await tx.select().from(wholesaleQuotationsTable)
      .where(eq(wholesaleQuotationsTable.id, quote.id)).for("update").limit(1);
    if (!locked || locked.status !== "accepted" || locked.version !== quote.version ||
        locked.totalMinor !== quote.totalMinor || locked.currency !== quote.currency) return null;
    const idempotencyKey = `wpr-q${quote.id}-v${quote.version}`;
    const [existing] = await tx.select().from(wholesalePaymentRequestsTable)
      .where(eq(wholesalePaymentRequestsTable.idempotencyKey, idempotencyKey)).limit(1);
    if (existing) return { reused: true as const, pr: existing };
    const [order] = await tx
      .insert(wholesaleOrdersTable)
      .values({
        publicRef: `pending-order-${quote.id}`,
        quotationId: quote.id,
        buyerId: quote.buyerId,
        sellerId: quote.sellerId,
        conversationId: quote.conversationId,
        status: "awaiting_payment",
        totalMinor: quote.totalMinor,
        currency: quote.currency,
      })
      .returning();
    const orderRef = makeWholesalePublicRef("WO", order.id);
    await tx.update(wholesaleOrdersTable).set({ publicRef: orderRef }).where(eq(wholesaleOrdersTable.id, order.id));
    await tx.insert(wholesaleOrderEventsTable).values({
      orderId: order.id,
      actorId: userId,
      fromStatus: null,
      toStatus: "awaiting_payment",
      note: "Payment request created",
    });

    const [pr] = await tx
      .insert(wholesalePaymentRequestsTable)
      .values({
        publicRef: `pending-payment-${quote.id}`,
        quotationId: quote.id,
        orderId: order.id,
        buyerId: quote.buyerId,
        sellerId: quote.sellerId,
        conversationId: quote.conversationId,
        amountMinor: quote.totalMinor,
        platformCommissionMinor: moduleCommissionMinor(Math.round(Math.max(0, locked.subtotal - locked.discountAmount) * 100)),
        currency: quote.currency,
        status: "pending",
        allowedMethods: allowed.methods.join(","),
        idempotencyKey,
      })
      .returning();
    const publicRef = makeWholesalePublicRef("WPR", pr.id);
    await tx.update(wholesalePaymentRequestsTable).set({ publicRef }).where(eq(wholesalePaymentRequestsTable.id, pr.id));
    await tx
      .update(wholesaleOrdersTable)
      .set({ paymentRequestId: pr.id })
      .where(eq(wholesaleOrdersTable.id, order.id));

    return { reused: false as const, pr, order, orderRef, publicRef };
  });
  if (!created || (created.reused && created.pr.status !== "pending")) {
    res.status(409).json({ error: "Quotation or payment status changed. Refresh before continuing." });
    return;
  }
  if (created.reused) {
    res.json({ paymentRequest: created.pr, reused: true });
    return;
  }
  const { pr, order, orderRef, publicRef } = created;

  if (quote.conversationId) {
    const payload: WholesalePaymentCardPayload = {
      v: 1,
      kind: "wholesale_payment_request_card",
      paymentRequestId: pr.id,
      publicRef,
      quotationRef: quote.publicRef,
      orderRef,
      amount: quote.total,
      currency: quote.currency,
      status: "pending",
      allowedMethods: allowed.methods,
    };
    const content = serializeWholesalePaymentCard(payload);
    const preview = wholesalePaymentCardPreview(payload);
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId: quote.conversationId,
        senderId: userId,
        content,
        messageType: WHOLESALE_PAYMENT_MESSAGE_TYPE,
        clientMessageId: wholesalePaymentClientMessageId(pr.id),
      })
      .onConflictDoNothing()
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: preview, lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, quote.conversationId));
      emitNewMessage(quote.conversationId, msg);
      emitConvUpdate(quote.conversationId, { lastMessage: preview });
    }
  }

  const [sellerUser] = await db
    .select({
      stripeAccountId: usersTable.stripeAccountId,
      stripeAccountStatus: usersTable.stripeAccountStatus,
    })
    .from(usersTable)
    .where(eq(usersTable.id, quote.sellerId))
    .limit(1);

  res.status(201).json({
    paymentRequest: {
      ...pr,
      publicRef,
      allowedMethods: allowed.methods,
    },
    order: { id: order.id, publicRef: orderRef, status: "awaiting_payment" },
    settlement: {
      connectReady:
        !!sellerUser?.stripeAccountId &&
        String(sellerUser.stripeAccountStatus || "").toLowerCase() === "active",
      note:
        "Seller Stripe Connect payout is only available when stripe_account_status=active. Platform collects payment; automatic Connect transfers are not simulated.",
    },
  });
});

router.get("/wholesale/payment-requests/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [pr] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.id, id))
    .limit(1);
  if (!pr) {
    res.status(404).json({ error: "Payment request not found" });
    return;
  }
  if (pr.buyerId !== userId && pr.sellerId !== userId && !(isAdmin(req.user) && await inCommerceScope(req.user!, "payment", id))) {
    res.status(404).json({ error: "Payment request not found" });
    return;
  }
  const [quote] = await db
    .select()
    .from(wholesaleQuotationsTable)
    .where(eq(wholesaleQuotationsTable.id, pr.quotationId))
    .limit(1);
  const [buyer] = await db
    .select({ country: usersTable.country })
    .from(usersTable)
    .where(eq(usersTable.id, pr.buyerId))
    .limit(1);
  const allowed = resolveWholesaleAllowedPaymentMethods({
    userAgent: req.get("user-agent"),
    buyerCountry: buyer?.country,
    listingCountry: null,
  });
  const currencyMethods = wholesaleMethodsForCurrency(allowed.methods, pr.currency);
  res.json({
    paymentRequest: {
      id: pr.id,
      publicRef: pr.publicRef,
      quotationId: pr.quotationId,
      quotationRef: quote?.publicRef ?? null,
      orderId: pr.orderId,
      amount: pr.amountMinor / 100,
      amountMinor: pr.amountMinor,
      currency: pr.currency,
      status: pr.status,
      allowedMethods: wholesaleMethodsForCurrency(
        String(pr.allowedMethods || "stripe").split(",") as Array<"stripe" | "fm_card">,
        pr.currency,
      ),
      platformAllowedMethods: currencyMethods,
      paymentMethodUsed: pr.paymentMethodUsed,
      paidAt: pr.paidAt?.toISOString() ?? null,
      createdAt: pr.createdAt.toISOString(),
    },
  });
});

router.post("/wholesale/payment-requests/:id/checkout", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const method = String(req.body?.method || "stripe").toLowerCase();
  const acceptTerms = !!req.body?.acceptTerms;

  const [pr] = await db
    .select()
    .from(wholesalePaymentRequestsTable)
    .where(eq(wholesalePaymentRequestsTable.id, id))
    .limit(1);
  if (!pr) {
    res.status(404).json({ error: "Payment request not found" });
    return;
  }
  if (pr.buyerId !== userId) {
    res.status(403).json({ error: "Only the buyer can pay" });
    return;
  }
  if (pr.sellerId === userId) {
    res.status(403).json({ error: "Cannot transact with yourself", code: "SELF_INTERACTION_NOT_ALLOWED" });
    return;
  }
  if (pr.status === "paid") {
    res.status(409).json({ error: "Already paid", code: "ALREADY_PAID" });
    return;
  }
  if (pr.status !== "pending") {
    res.status(409).json({ error: `Payment request is ${pr.status}` });
    return;
  }
  if (!acceptTerms) {
    res.status(400).json({ error: "Accept Wholesale Terms before payment", code: "TERMS_REQUIRED" });
    return;
  }

  const [buyer] = await db
    .select({ country: usersTable.country })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  const allowed = resolveWholesaleAllowedPaymentMethods({
    userAgent: req.get("user-agent"),
    buyerCountry: buyer?.country,
    listingCountry: null,
  });
  // Intersect stored + platform rules (server-side)
  const stored = String(pr.allowedMethods || "stripe").split(",") as Array<"stripe" | "fm_card">;
  const methods = wholesaleMethodsForCurrency(
    allowed.methods.filter((m) => stored.includes(m)),
    pr.currency,
  );
  const gate = assertWholesalePaymentMethodAllowed(method, methods, req.get("user-agent"));
  if (!gate.ok) {
    res.status(gate.status).json({ error: gate.error, code: gate.code });
    return;
  }

  const [pending] = await db.update(wholesalePaymentRequestsTable)
    .set({ termsAcceptedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(wholesalePaymentRequestsTable.id, id), eq(wholesalePaymentRequestsTable.status, "pending")))
    .returning({ id: wholesalePaymentRequestsTable.id });
  if (!pending) {
    res.status(409).json({ error: "Payment request is no longer pending" });
    return;
  }

  if (method === "fm_card" || method === "wallet" || method === "fm_wallet") {
    if (String(pr.currency || "").toUpperCase() !== "USD") {
      res.status(400).json({
        error: "FM Card can only pay USD quotes",
        code: "FM_CARD_USD_ONLY",
      });
      return;
    }
    if (isStoreNativeApp(req.get("user-agent"))) {
      res.status(403).json({
        error: "FM Card is unavailable in iOS and Android apps",
        code: "WHOLESALE_NATIVE_FM_CARD_BLOCKED",
      });
      return;
    }
    const paid = await payWholesaleWithFmCard({ paymentRequestId: id, buyerId: userId });
    if (!paid.ok) {
      res.status(paid.status).json({ error: paid.error, code: paid.code });
      return;
    }
    res.json({ ok: true, method: "fm_card", orderId: paid.orderId });
    return;
  }

  const pi = await createWholesalePaymentIntent({
    paymentRequestId: pr.id,
    amountMinor: pr.amountMinor,
    platformCommissionMinor: pr.platformCommissionMinor,
    currency: pr.currency,
    buyerId: pr.buyerId,
    sellerId: pr.sellerId,
    quotationId: pr.quotationId,
    idempotencyKey: pr.idempotencyKey || `wpr-${pr.id}`,
  });
  const settlement = await getWholesaleSellerSettlementStatus(pr.sellerId);

  if (!pi.clientSecret) {
    res.status(503).json({
      error: "Stripe checkout unavailable. Verify Stripe keys and merchant eligibility.",
      code: "STRIPE_UNAVAILABLE",
      connectReady: settlement.connectReady,
      payoutsClaimed: settlement.payoutsClaimed,
      settlementNote: settlement.note,
    });
    return;
  }

  res.json({
    ok: true,
    method: "stripe",
    clientSecret: pi.clientSecret,
    paymentIntentId: pi.paymentIntentId,
    connectReady: settlement.connectReady,
    payoutsClaimed: settlement.payoutsClaimed,
    settlementNote: settlement.note,
  });
});

/* ─── Orders ────────────────────────────────────────────────────────────── */

router.get("/wholesale/orders", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const role = String(req.query.role || "all");
  const conds = [];
  if (role === "seller") conds.push(eq(wholesaleOrdersTable.sellerId, userId));
  else if (role === "buyer") conds.push(eq(wholesaleOrdersTable.buyerId, userId));
  else if (!isAdmin(req.user)) {
    conds.push(
      or(eq(wholesaleOrdersTable.buyerId, userId), eq(wholesaleOrdersTable.sellerId, userId))!,
    );
  } else {
    conds.push(wholesaleRecordFilter("order", catalogCountries(req.user!)));
  }
  const page = Math.max(1, Math.min(1000000, Math.floor(Number(req.query.page)) || 1));
  const rows = await db
    .select()
    .from(wholesaleOrdersTable)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(wholesaleOrdersTable.updatedAt), desc(wholesaleOrdersTable.id))
    .limit(81).offset((page - 1) * 80);
  res.json({
    hasMore: rows.length > 80,
    orders: rows.slice(0, 80).map(serializeWholesaleOrder),
  });
});

router.get("/wholesale/orders/:id", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (order.buyerId !== userId && order.sellerId !== userId && !(isAdmin(req.user) && await inCommerceScope(req.user!, "order", id))) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const events = await db
    .select()
    .from(wholesaleOrderEventsTable)
    .where(eq(wholesaleOrderEventsTable.orderId, id))
    .orderBy(desc(wholesaleOrderEventsTable.createdAt));
  const quote = await loadQuoteBundle(order.quotationId);
  const [review] = await db
    .select()
    .from(wholesaleReviewsTable)
    .where(eq(wholesaleReviewsTable.orderId, id))
    .limit(1);
  res.json({
    order: {
      ...serializeWholesaleOrder(order),
      receipt: order.receiptJson ? JSON.parse(order.receiptJson) : null,
      invoice: order.invoiceJson
        ? JSON.parse(order.invoiceJson)
        : {
            orderRef: order.publicRef,
            quotationRef: quote?.quote.publicRef,
            total: order.totalMinor / 100,
            currency: order.currency,
            items: quote?.items ?? [],
            issuedAt: order.createdAt.toISOString(),
          },
    },
    review: review
      ? {
          id: review.id,
          overallRating: review.overallRating,
          comment: review.comment,
          ownerReply: review.ownerReply,
          ownerRepliedAt: review.ownerRepliedAt ? review.ownerRepliedAt.toISOString() : null,
          status: review.status,
          createdAt: review.createdAt.toISOString(),
        }
      : null,
    events: events.map((e) => ({
      id: e.id,
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      note: e.note,
      actorId: e.actorId,
      createdAt: e.createdAt.toISOString(),
    })),
    quotation: quote ? serializeQuote(quote) : null,
  });
});

router.post("/wholesale/orders/:id/ship", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (order.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "order", id))) {
    res.status(403).json({ error: "Only the seller can ship" });
    return;
  }
  if (!isWholesaleOrderPaid(order)) {
    res.status(400).json({ error: "Order must be paid before shipping" });
    return;
  }

  if (!wholesaleOrderActions(order).ship) {
    res.status(409).json({ error: "This order cannot be shipped" });
    return;
  }
  const body = req.body ?? {};
  let patch: Partial<typeof wholesaleOrdersTable.$inferInsert> = { updatedAt: new Date() };
  let eventNote = "";

  if (order.fulfillmentMode === "livrezon") {
    const deliveryId = await ensureWholesaleLivrezonDelivery(order.id);
    if (!deliveryId) {
      res.status(409).json({ error: "Livrezon delivery unavailable" });
      return;
    }
    patch = {
      ...patch,
      deliveryId,
      status: "ready_for_shipment",
    };
    eventNote = "Package marked ready for Flexa Livrezon (Haiti)";
  } else if (order.fulfillmentMode === "carrier") {
    const carrier = String(body.carrier || "").trim().slice(0, 80);
    const trackingNumber = String(body.trackingNumber || body.trackingRef || "").trim().slice(0, 120);
    if (!carrier || !trackingNumber) {
      res.status(400).json({ error: "carrier and trackingNumber are required" });
      return;
    }
    patch = {
      ...patch,
      carrier,
      trackingNumber,
      trackingRef: trackingNumber,
      status: "shipped",
      shippedAt: new Date(),
    };
    eventNote = `Shipped via ${carrier}: ${trackingNumber}`;
  } else {
    patch = {
      ...patch,
      status: "ready_for_shipment",
    };
    eventNote = "Marked ready for warehouse pickup";
  }

  const result = await transitionWholesaleOrder(order, userId, { ...patch, status: patch.status! }, eventNote);
  if (!result) {
    res.status(409).json({ error: "Order changed or payment in progress" });
    return;
  }
  res.json({ order: serializeWholesaleOrder(result.updated) });
});

router.post("/wholesale/orders/:id/confirm-delivered", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const isBuyer = order.buyerId === userId;
  const isSeller = order.sellerId === userId;
  if (!isBuyer && !isSeller && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "order", id))) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  if (!isWholesaleOrderPaid(order)) {
    res.status(400).json({ error: "Order is not paid" });
    return;
  }

  if (modulePayoutsEnabled() && order.status === "delivered" && isBuyer && order.paymentRequestId) {
    await tryReleaseModulePayout("wholesale",order.paymentRequestId,userId);
    res.json({order:serializeWholesaleOrder(order)}); return;
  }
  // Only the buyer can release funds on newly staged orders.
  if (modulePayoutsEnabled() && !isBuyer) {
    res.status(403).json({error:"Buyer receipt confirmation required"}); return;
  }
  if (!wholesaleOrderActions(order).confirm) {
    res.status(409).json({ error: "Order is not ready for delivery confirmation" });
    return;
  }
  const result = await transitionWholesaleOrder(order, userId,
    { status: "delivered", deliveredAt: new Date() }, "Confirmed delivered");
  if (!result) {
    res.status(409).json({ error: "Order changed or payment in progress" });
    return;
  }
  if (isBuyer && order.paymentRequestId) await tryReleaseModulePayout("wholesale",order.paymentRequestId,userId);
  res.json({ order: serializeWholesaleOrder(result.updated) });
});

router.post("/wholesale/orders/:id/review", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (order.buyerId !== userId) {
    res.status(403).json({ error: "Only the buyer can review" });
    return;
  }
  if (!wholesaleOrderActions(order).review) {
    res.status(400).json({ error: "Order must be paid and delivered to review" });
    return;
  }

  const [existing] = await db.select().from(wholesaleReviewsTable)
    .where(eq(wholesaleReviewsTable.orderId, id))
    .limit(1);
  if (existing) {
    res.status(409).json({ error: "This order already has a review" });
    return;
  }

  const body = req.body ?? {};
  const overallRating = body.overallRating;
  if (!Number.isInteger(overallRating) || overallRating < 1 || overallRating > 5) {
    res.status(400).json({ error: "overallRating (1-5) is required" });
    return;
  }

  const items = await db
    .select({ productId: wholesaleQuotationItemsTable.productId })
    .from(wholesaleQuotationItemsTable)
    .where(eq(wholesaleQuotationItemsTable.quotationId, order.quotationId))
    .limit(1);

  const [created] = await db.insert(wholesaleReviewsTable).values({
    orderId: id,
    sellerId: order.sellerId,
    buyerId: userId,
    productId: items[0]?.productId ?? null,
    overallRating,
    comment: String(body.comment || "").slice(0, 4000),
    status: "published",
  }).onConflictDoNothing({ target: wholesaleReviewsTable.orderId }).returning();
  if (!created) {
    res.status(409).json({ error: "This order already has a review" });
    return;
  }
  res.status(201).json({ review: created });
});

router.get("/wholesale/seller/reviews", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const rows = await db
    .select()
    .from(wholesaleReviewsTable)
    .where(and(
      eq(wholesaleReviewsTable.sellerId, userId),
      eq(wholesaleReviewsTable.status, "published"),
    ))
    .orderBy(desc(wholesaleReviewsTable.createdAt))
    .limit(100);
  res.json({
    reviews: rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      buyerId: r.buyerId,
      productId: r.productId,
      overallRating: r.overallRating,
      comment: r.comment,
      ownerReply: r.ownerReply,
      ownerRepliedAt: r.ownerRepliedAt ? r.ownerRepliedAt.toISOString() : null,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

router.post("/wholesale/reviews/:id/reply", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const [review] = await db.select().from(wholesaleReviewsTable)
    .where(eq(wholesaleReviewsTable.id, id))
    .limit(1);
  if (!review) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (review.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "order", review.orderId))) {
    res.status(403).json({ error: "Only the seller can reply" });
    return;
  }
  const reply = String(req.body?.reply || req.body?.ownerReply || "").trim().slice(0, 2000);
  if (!reply) {
    res.status(400).json({ error: "reply is required" });
    return;
  }
  const [updated] = await db.update(wholesaleReviewsTable).set({
    ownerReply: reply,
    ownerRepliedAt: new Date(),
    updatedAt: new Date(),
  }).where(eq(wholesaleReviewsTable.id, id)).returning();
  res.json({ review: updated });
});

router.patch("/wholesale/orders/:id/status", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const next = String(req.body?.status || "");
  const note = String(req.body?.note || "").slice(0, 500);
  if (!ORDER_STATUSES.includes(next as any)) {
    res.status(400).json({ error: "Invalid order status" });
    return;
  }
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  const staffAccess = isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "order", id);
  const isSeller = order.sellerId === userId || staffAccess;
  const isBuyer = order.buyerId === userId;
  if (!isSeller && !isBuyer) {
    res.status(403).json({ error: "Not allowed" });
    return;
  }
  if (order.status === "disputed" && !staffAccess) {
    res.status(403).json({ error: "Only admin can resolve disputes" });
    return;
  }
  const sellerTransitions = ["processing", "ready_for_shipment", "shipped", "out_for_delivery"];
  const buyerTransitions = ["delivered", "disputed"];
  if (sellerTransitions.includes(next) && !isSeller) {
    res.status(403).json({ error: "Only supplier can set this status" });
    return;
  }
  if (buyerTransitions.includes(next) && !isBuyer && !staffAccess) {
    res.status(403).json({ error: "Only buyer can set this status" });
    return;
  }
  if (next === "refunded" && !staffAccess) {
    res.status(403).json({ error: "Only admin can mark refunded" });
    return;
  }
  const allowedNext = ORDER_TRANSITIONS[order.status] ?? [];
  if (!allowedNext.includes(next) && !(next === "refunded" && staffAccess && !!order.paidAt && !["refunded", "cancelled"].includes(order.status))) {
    res.status(409).json({ error: `Cannot change order from ${order.status} to ${next}` });
    return;
  }
  if (["processing", "ready_for_shipment", "shipped", "out_for_delivery", "delivered"].includes(next) && !isWholesaleOrderPaid(order)) {
    res.status(400).json({ error: "Order must be paid before this status" });
    return;
  }
  if (next === "cancelled" && isWholesaleOrderPaid(order) && !staffAccess) {
    res.status(400).json({ error: "Paid orders require a dispute or admin refund" });
    return;
  }

  if ((next === "shipped" && order.fulfillmentMode === "carrier") ||
      (next === "ready_for_shipment" && order.fulfillmentMode === "livrezon")) {
    res.status(409).json({ error: "Use the shipping action for this order" });
    return;
  }
  if (next === "disputed" && !note.trim()) {
    res.status(400).json({ error: "Reason required" });
    return;
  }
  const result = await transitionWholesaleOrder(order, userId, {
    status: next,
    ...(next === "delivered" ? { deliveredAt: new Date() } : {}),
    ...(next === "shipped" ? { shippedAt: new Date() } : {}),
    ...(isSeller && req.body?.shippingNote != null ? { shippingNote: String(req.body.shippingNote).slice(0, 500) } : {}),
    ...(isSeller && req.body?.trackingRef != null ? { trackingRef: String(req.body.trackingRef).slice(0, 120) } : {}),
  }, note);
  if (!result) {
    res.status(409).json({ error: "Order changed or payment in progress" });
    return;
  }

  if (order.conversationId) {
    const text = `Order ${order.publicRef} → ${next}${note ? `: ${note}` : ""}`;
    const [msg] = await db
      .insert(messagesTable)
      .values({
        conversationId: order.conversationId,
        senderId: userId,
        content: text,
        messageType: "text",
        clientMessageId: `wholesale-order-${id}-${next}-${Date.now()}`,
      })
      .returning();
    if (msg) {
      await db
        .update(conversationsTable)
        .set({ lastMessage: text.slice(0, 180), lastMessageAt: msg.createdAt })
        .where(eq(conversationsTable.id, order.conversationId));
      emitNewMessage(order.conversationId, msg);
    }
  }

  res.json({ order: result.updated });
});

router.post("/wholesale/orders/:id/disputes", requireAuth, async (req, res): Promise<void> => {
  const userId = req.userId!;
  const id = Number(req.params.id);
  const reason = String(req.body?.reason || "").trim().slice(0, 2000);
  if (!reason) {
    res.status(400).json({ error: "Reason required" });
    return;
  }
  const [order] = await db.select().from(wholesaleOrdersTable).where(eq(wholesaleOrdersTable.id, id)).limit(1);
  if (!order) {
    res.status(404).json({ error: "Order not found" });
    return;
  }
  if (order.buyerId !== userId && order.sellerId !== userId && !(isCommerceAdmin(req.user) && await inCommerceScope(req.user!, "order", id))) {
    res.status(403).json({ error: "Not allowed" });
    return;
  }
  const result = await transitionWholesaleOrder(order, userId, { status: "disputed" }, reason);
  if (!result) {
    res.status(409).json({ error: "This order cannot be disputed" });
    return;
  }
  res.status(201).json({ dispute: result.dispute });
});

/* ─── Admin monitor ─────────────────────────────────────────────────────── */

router.get("/wholesale/admin/commerce", requireAuth, async (req, res): Promise<void> => {
  if (!isAdmin(req.user)) {
    res.status(403).json({ error: "Admin only" });
    return;
  }
  const [quoteCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where status = 'pending')::int`,
      accepted: sql<number>`count(*) filter (where status = 'accepted')::int`,
      paid: sql<number>`count(*) filter (where status = 'paid')::int`,
      expired: sql<number>`count(*) filter (where status = 'expired')::int`,
    })
    .from(wholesaleQuotationsTable).where(wholesaleRecordFilter("quote", catalogCountries(req.user!)));
  const [payCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where status = 'pending')::int`,
      paid: sql<number>`count(*) filter (where status = 'paid')::int`,
      failed: sql<number>`count(*) filter (where status = 'failed')::int`,
    })
    .from(wholesalePaymentRequestsTable).where(wholesaleRecordFilter("payment", catalogCountries(req.user!)));
  const [orderCounts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      disputed: sql<number>`count(*) filter (where status = 'disputed')::int`,
      refunded: sql<number>`count(*) filter (where status = 'refunded')::int`,
      delivered: sql<number>`count(*) filter (where status = 'delivered')::int`,
    })
    .from(wholesaleOrdersTable).where(wholesaleRecordFilter("order", catalogCountries(req.user!)));
  const [disputeCounts] = await db
    .select({
      open: sql<number>`count(*) filter (where status = 'open')::int`,
      total: sql<number>`count(*)::int`,
    })
    .from(wholesaleDisputesTable).where(wholesaleRecordFilter("dispute", catalogCountries(req.user!)));

  const recentPayments = await db
    .select()
    .from(wholesalePaymentRequestsTable).where(wholesaleRecordFilter("payment", catalogCountries(req.user!)))
    .orderBy(desc(wholesalePaymentRequestsTable.createdAt))
    .limit(30);

  res.json({
    quotations: quoteCounts,
    payments: payCounts,
    orders: orderCounts,
    disputes: disputeCounts,
    recentPayments: recentPayments.map((p) => ({
      id: p.id,
      publicRef: p.publicRef,
      status: p.status,
      amount: p.amountMinor / 100,
      currency: p.currency,
      method: p.paymentMethodUsed,
      createdAt: p.createdAt.toISOString(),
    })),
    auditNote: "Seller settlement status depends on verified Stripe Connect accounts; unpaid Connect is reported, not simulated.",
  });
});

router.get("/wholesale/payment-methods", requireAuth, async (req, res): Promise<void> => {
  const allowed = resolveWholesaleAllowedPaymentMethods({
    userAgent: req.get("user-agent"),
    buyerCountry: req.user?.country ?? null,
    listingCountry: req.query.listingCountry ? String(req.query.listingCountry) : null,
  });
  res.json({
    platform: allowed.platform,
    methods: allowed.methods,
    reason: allowed.reason,
    walletAvailable: false,
    fmCardOnNative: false,
  });
});

export default router;
