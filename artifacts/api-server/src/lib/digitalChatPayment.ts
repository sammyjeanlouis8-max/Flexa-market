/**
 * Flexa Services chat payment requests backed by Stripe Checkout.
 * Amounts and parties are resolved on the server. Secrets stay in env.
 */
import Stripe from "stripe";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { digitalAmounts } from "./digitalBilling";
import { logger } from "./logger";
import { getStripeClient, getStripeWebhookSecret } from "./stripeClient";
import { emitConvUpdate, emitNewMessage } from "./socketServer";

export const DIGITAL_CHAT_PAYMENT_MODULE = "services_chat_payment";
export const DIGITAL_CHAT_PAYMENT_MESSAGE_TYPE = "digital_payment_request";
export const DIGITAL_CHAT_RECEIPT_MESSAGE_TYPE = "digital_payment_receipt";

const CURRENCIES = new Set(["USD", "DOP"]);
const IDEMPOTENCY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

export type DigitalChatPaymentStatus = "pending" | "partial" | "paid" | "expired" | "failed";

export type DigitalChatPaymentRequestInput = {
  orderId: number | null;
  serviceId: number | null;
  amountCents: number;
  currency: string;
  description: string;
  title: string;
  deliverables: string;
  deliveryDays: number | null;
  revisions: number | null;
  draft: boolean;
  sendCheckoutLink: boolean;
  idempotencyKey: string;
};

export type CheckoutSessionDraft = {
  mode: "payment";
  line_items: Array<{
    quantity: 1;
    price_data: {
      currency: string;
      unit_amount: number;
      product_data: { name: string; description?: string };
    };
  }>;
  metadata: Record<string, string>;
  payment_intent_data: { metadata: Record<string, string> };
  success_url: string;
  cancel_url: string;
};

export type StripeCheckoutCreator = {
  checkout: {
    sessions: {
      create: (
        params: CheckoutSessionDraft,
        options?: { idempotencyKey?: string },
      ) => Promise<{ id: string; url: string | null }>;
    };
  };
};

function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  const r = result as { rows?: T[] };
  if (Array.isArray(r?.rows)) return r.rows;
  if (Array.isArray(result)) return result as T[];
  return [];
}

function rowOne<T = Record<string, unknown>>(result: unknown): T | null {
  return rowsOf<T>(result)[0] ?? null;
}

export function appPublicOrigin(): string {
  const raw = process.env.PUBLIC_APP_URL || process.env.APP_URL || "https://flexamarket.com";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "https://flexamarket.com";
    return url.origin;
  } catch {
    return "https://flexamarket.com";
  }
}

export function parsePositiveId(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(n) || n <= 0 || n > 2147483647) return null;
  return n;
}

export function parsePaymentRequestInput(body: unknown, headerKey?: string | string[]): {
  ok: true;
  value: DigitalChatPaymentRequestInput;
} | { ok: false; error: string } {
  const src = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const orderId = parsePositiveId(src.orderId ?? src.order_id);
  const serviceId = parsePositiveId(src.serviceId ?? src.service_id ?? src.listingId);
  if (src.orderId != null && src.orderId !== "" && orderId == null) {
    return { ok: false, error: "Invalid orderId" };
  }
  if ((src.serviceId != null && src.serviceId !== "") || (src.listingId != null && src.listingId !== "")) {
    if (serviceId == null) return { ok: false, error: "Invalid serviceId" };
  }
  if (orderId == null && serviceId == null) {
    return { ok: false, error: "orderId or serviceId required" };
  }

  const amountRaw = src.amountCents ?? src.amount_cents ?? src.amount;
  const amountCents = typeof amountRaw === "number" ? amountRaw : Number(amountRaw);
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 10_000_000) {
    return { ok: false, error: "Invalid amount" };
  }

  const currency = String(src.currency ?? "").trim().toUpperCase();
  if (!CURRENCIES.has(currency)) {
    return { ok: false, error: "Currency must be USD or DOP" };
  }

  const title = String(src.title ?? "").trim().slice(0, 120);
  const deliverables = String(src.deliverables ?? "").trim().slice(0, 800);
  const description = String(src.description ?? title ?? "").trim();
  if (description.length < 1 || description.length > 800) {
    return { ok: false, error: "Description required" };
  }
  const deliveryDays = src.deliveryDays == null || src.deliveryDays === ""
    ? null
    : Number(src.deliveryDays);
  if (deliveryDays != null && (!Number.isInteger(deliveryDays) || deliveryDays < 1 || deliveryDays > 90)) {
    return { ok: false, error: "Invalid delivery days" };
  }
  const revisions = src.revisions == null || src.revisions === ""
    ? null
    : Number(src.revisions);
  if (revisions != null && (!Number.isInteger(revisions) || revisions < 0 || revisions > 20)) {
    return { ok: false, error: "Invalid revisions" };
  }
  const draft = src.draft === true || src.draft === "true";
  const sendCheckoutLink = src.sendCheckoutLink !== false && src.sendCheckoutLink !== "false";

  const header = Array.isArray(headerKey) ? headerKey[0] : headerKey;
  const idempotencyKey = String(src.idempotencyKey ?? src.idempotency_key ?? header ?? "").trim();
  if (!IDEMPOTENCY_RE.test(idempotencyKey)) {
    return { ok: false, error: "Idempotency key required" };
  }

  return {
    ok: true,
    value: {
      orderId,
      serviceId,
      amountCents,
      currency,
      description,
      title: title || description.slice(0, 120),
      deliverables,
      deliveryDays,
      revisions,
      draft,
      sendCheckoutLink,
      idempotencyKey,
    },
  };
}

export function formatMoney(amountCents: number, currency: string): string {
  const amount = (amountCents / 100).toFixed(2);
  return `${amount} ${currency}`;
}

export function paymentRequestMessageText(input: {
  orderId: number;
  amountCents: number;
  currency: string;
  description: string;
  checkoutUrl: string;
  status: DigitalChatPaymentStatus;
  paymentRequestId?: number;
  paidCents?: number;
}): string {
  const label = input.status === "paid"
    ? "Payé"
    : input.status === "partial"
      ? "Partiel"
      : input.status === "expired"
        ? "Expiré"
        : input.status === "failed"
          ? "Échoué"
          : "En attente";
  const paidCents = Math.max(0, input.paidCents ?? 0);
  const remaining = Math.max(0, input.amountCents - paidCents);
  const payable = input.status === "pending" || input.status === "partial";
  return [
    "Demande de paiement",
    input.paymentRequestId ? `Devis : ${input.paymentRequestId}` : "",
    `Commande FS-${input.orderId}`,
    input.description,
    `Montant : ${formatMoney(input.amountCents, input.currency)}`,
    paidCents > 0 ? `Déjà payé : ${formatMoney(paidCents, input.currency)}` : "",
    payable ? `Reste : ${formatMoney(remaining, input.currency)}` : "",
    `Statut : ${label}`,
    payable && input.checkoutUrl ? `Payer : ${input.checkoutUrl}` : "",
  ].filter(Boolean).join("\n");
}

export function paymentReceiptMessageText(input: {
  orderId: number;
  amountCents: number;
  currency: string;
  paidAt: Date;
  receiptUrl: string | null;
}): string {
  const lines = [
    "Reçu de paiement",
    `Commande FS-${input.orderId}`,
    `Montant payé : ${formatMoney(input.amountCents, input.currency)}`,
    `Date : ${input.paidAt.toISOString()}`,
    "Statut : Payé",
  ];
  if (input.receiptUrl) lines.push(`Reçu Stripe : ${input.receiptUrl}`);
  return lines.join("\n");
}

export function buildCheckoutSessionDraft(input: {
  paymentRequestId: number;
  orderId: number;
  conversationId: number;
  providerId: number;
  clientId: number;
  serviceId: number | null;
  amountCents: number;
  currency: string;
  description: string;
  origin?: string;
}): CheckoutSessionDraft {
  const origin = input.origin ?? appPublicOrigin();
  const metadata = {
    flexaModule: DIGITAL_CHAT_PAYMENT_MODULE,
    paymentRequestId: String(input.paymentRequestId),
    orderId: String(input.orderId),
    conversationId: String(input.conversationId),
    providerId: String(input.providerId),
    clientId: String(input.clientId),
    serviceId: input.serviceId == null ? "" : String(input.serviceId),
  };
  return {
    mode: "payment",
    line_items: [{
      quantity: 1,
      price_data: {
        currency: input.currency.toLowerCase(),
        unit_amount: input.amountCents,
        product_data: { name: input.description },
      },
    }],
    metadata,
    payment_intent_data: { metadata },
    success_url: `${origin}/messages/${input.conversationId}?payment=success&orderId=${input.orderId}`,
    cancel_url: `${origin}/messages/${input.conversationId}?payment=cancel&orderId=${input.orderId}`,
  };
}

export function stripeChatIdempotencyKey(providerId: number, key: string): string {
  return `digital-chat-pay-${providerId}-${key}`;
}

export async function createStripeCheckoutSession(
  draft: CheckoutSessionDraft,
  idempotencyKey: string,
  stripe?: StripeCheckoutCreator,
): Promise<{ id: string; url: string }> {
  const client = stripe ?? await getStripeClient() as unknown as StripeCheckoutCreator;
  const session = await client.checkout.sessions.create(draft, { idempotencyKey });
  if (!session.id || !session.url) {
    throw new Error("Stripe Checkout session missing url");
  }
  return { id: session.id, url: session.url };
}

export async function verifyStripeWebhookPayload(
  rawBody: Buffer | string,
  signature: string | string[] | undefined,
  secret?: string,
): Promise<{ ok: true; event: Stripe.Event } | { ok: false; status: 400 | 503; error: string }> {
  if (!signature) return { ok: false, status: 400, error: "Missing stripe-signature header" };
  const webhookSecret = secret ?? await getStripeWebhookSecret();
  if (!webhookSecret) {
    return { ok: false, status: 503, error: "Stripe webhook is not configured" };
  }
  try {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "sk_test_webhook_verify", {
      apiVersion: "2024-06-20" as any,
    });
    const event = stripe.webhooks.constructEvent(
      rawBody,
      Array.isArray(signature) ? signature[0] : signature,
      webhookSecret,
    );
    return { ok: true, event };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid signature";
    return { ok: false, status: 400, error: message };
  }
}

export function isDigitalChatPaymentMetadata(meta: Record<string, string> | null | undefined): boolean {
  return meta?.flexaModule === DIGITAL_CHAT_PAYMENT_MODULE;
}

type PaymentRow = {
  id: number;
  conversation_id: number;
  order_id: number;
  service_id: number | null;
  provider_id: number;
  client_id: number;
  amount_cents: number;
  currency: string;
  description: string;
  status: string;
  idempotency_key: string;
  stripe_session_id: string | null;
  checkout_url: string | null;
  stripe_payment_intent_id: string | null;
  receipt_url: string | null;
  payment_message_id: number | null;
  receipt_message_id: number | null;
  notice_message_id: number | null;
  paid_at: Date | string | null;
  amount_paid_cents?: number | null;
  title?: string | null;
};

async function loadRequestByIdempotency(providerId: number, key: string): Promise<PaymentRow | null> {
  return rowOne<PaymentRow>(await db.execute(sql`
    SELECT * FROM digital_chat_payment_requests
    WHERE provider_id = ${providerId} AND idempotency_key = ${key}
    LIMIT 1
  `));
}

async function resolvePricedService(input: {
  providerId: number;
  clientId: number;
  serviceId: number | null;
  orderId: number | null;
  amountCents: number;
  currency: string;
  deliveryDays?: number | null;
  revisions?: number | null;
}): Promise<
  | { error: string; status: number }
  | { orderId: number; serviceId: number | null; createdOrder: boolean }
> {
  if (input.orderId != null) {
    const order = rowOne<Record<string, unknown>>(await db.execute(sql`
      SELECT * FROM digital_service_orders WHERE id = ${input.orderId} LIMIT 1
    `));
    if (!order) return { error: "Order not found", status: 404 };
    if (Number(order.seller_id) !== input.providerId || Number(order.buyer_id) !== input.clientId) {
      return { error: "Order does not belong to this conversation", status: 403 };
    }
    if (input.serviceId != null && order.listing_id != null && Number(order.listing_id) !== input.serviceId) {
      return { error: "serviceId does not match the order", status: 400 };
    }
    if (Number(order.amount_cents) !== input.amountCents || String(order.currency).toUpperCase() !== input.currency) {
      return { error: "Amount or currency does not match the order", status: 400 };
    }
    if (String(order.status) === "cancelled") return { error: "Order is cancelled", status: 409 };
    if (String(order.payment_status || "unpaid") === "paid" || String(order.status) === "paid") {
      return { error: "Order is already paid", status: 409 };
    }
    return {
      orderId: Number(order.id),
      serviceId: order.listing_id == null ? input.serviceId : Number(order.listing_id),
      createdOrder: false,
    };
  }

  const listing = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT id, seller_id, title, status FROM digital_service_listings
    WHERE id = ${input.serviceId} LIMIT 1
  `));
  if (!listing || Number(listing.seller_id) !== input.providerId) {
    return { error: "Service not found", status: 404 };
  }
  if (String(listing.status) !== "published") {
    return { error: "Service is not published", status: 400 };
  }
  const pkg = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT id, price_cents, currency, delivery_days, revisions
    FROM digital_service_packages
    WHERE listing_id = ${input.serviceId}
    ORDER BY CASE WHEN price_cents = ${input.amountCents} AND UPPER(currency) = ${input.currency} THEN 0 ELSE 1 END,
      price_cents ASC
    LIMIT 1
  `));

  const existing = rowOne<{ id: number }>(await db.execute(sql`
    SELECT id FROM digital_service_orders
    WHERE listing_id = ${input.serviceId}
      AND seller_id = ${input.providerId}
      AND buyer_id = ${input.clientId}
      AND amount_cents = ${input.amountCents}
      AND UPPER(currency) = ${input.currency}
      AND COALESCE(payment_status, 'unpaid') <> 'paid'
      AND status IN ('pending_payment', 'in_progress', 'confirmed')
    ORDER BY id DESC
    LIMIT 1
  `));
  if (existing) {
    return { orderId: existing.id, serviceId: input.serviceId, createdOrder: false };
  }

  const { commissionCents, sellerNetCents } = digitalAmounts(input.amountCents);
  const days = input.deliveryDays ?? (Number(pkg?.delivery_days) || 3);
  const revisions = input.revisions ?? (Number(pkg?.revisions) || 0);
  const deadline = new Date(Date.now() + days * 86400_000);
  const created = rowOne<{ id: number }>(await db.execute(sql`
    INSERT INTO digital_service_orders
      (listing_id, package_id, seller_id, buyer_id, status, payment_status, amount_cents, currency,
       delivery_deadline, revisions_remaining, commission_cents, seller_net_cents)
    VALUES
      (${input.serviceId}, ${pkg?.id == null ? null : Number(pkg.id)}, ${input.providerId}, ${input.clientId},
       'pending_payment', 'unpaid', ${input.amountCents}, ${input.currency},
       ${deadline}, ${revisions}, ${commissionCents}, ${sellerNetCents})
    RETURNING id
  `));
  if (!created) return { error: "Could not create order", status: 500 };
  return { orderId: created.id, serviceId: input.serviceId, createdOrder: true };
}

async function insertChatMessage(input: {
  conversationId: number;
  senderId: number;
  content: string;
  messageType: string;
  clientMessageId: string;
}): Promise<{ id: number; content: string; createdAt: Date; replay: boolean }> {
  const existing = rowOne<{ id: number; content: string; created_at: Date }>(await db.execute(sql`
    SELECT id, content, created_at FROM messages
    WHERE conversation_id = ${input.conversationId}
      AND client_message_id = ${input.clientMessageId}
    LIMIT 1
  `));
  if (existing) {
    return { id: existing.id, content: existing.content, createdAt: new Date(existing.created_at), replay: true };
  }
  const inserted = rowOne<{ id: number; content: string; created_at: Date }>(await db.execute(sql`
    INSERT INTO messages (conversation_id, sender_id, content, message_type, client_message_id)
    VALUES (${input.conversationId}, ${input.senderId}, ${input.content}, ${input.messageType}, ${input.clientMessageId})
    RETURNING id, content, created_at
  `));
  if (!inserted) throw new Error("Could not save chat message");
  await db.execute(sql`
    UPDATE conversations
    SET last_message = ${input.content}, last_message_at = ${inserted.created_at}
    WHERE id = ${input.conversationId}
  `);
  return { id: inserted.id, content: inserted.content, createdAt: new Date(inserted.created_at), replay: false };
}

function emitSavedMessage(conversationId: number, message: {
  id: number;
  senderId: number;
  content: string;
  messageType: string;
  createdAt: Date;
}): void {
  emitNewMessage(conversationId, {
    id: message.id,
    conversationId,
    senderId: message.senderId,
    content: message.content,
    messageType: message.messageType,
    createdAt: message.createdAt.toISOString(),
  });
  emitConvUpdate(conversationId, {
    lastMessage: message.content,
    lastMessageAt: message.createdAt.toISOString(),
  });
}

async function saveDigitalChatDevisDraft(input: {
  conversationId: number;
  providerId: number;
  clientId: number;
  orderId: number;
  serviceId: number | null;
  value: DigitalChatPaymentRequestInput;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const existing = rowOne<{ id: number }>(await db.execute(sql`
    SELECT id FROM digital_chat_payment_requests
    WHERE conversation_id = ${input.conversationId}
      AND provider_id = ${input.providerId}
      AND status = 'draft'
    ORDER BY id DESC
    LIMIT 1
  `));
  if (existing) {
    await db.execute(sql`
      UPDATE digital_chat_payment_requests
      SET order_id = ${input.orderId},
          service_id = ${input.serviceId},
          amount_cents = ${input.value.amountCents},
          currency = ${input.value.currency},
          description = ${input.value.description},
          title = ${input.value.title},
          deliverables = ${input.value.deliverables},
          delivery_days = ${input.value.deliveryDays},
          revisions = ${input.value.revisions},
          send_checkout_link = ${input.value.sendCheckoutLink},
          idempotency_key = ${input.value.idempotencyKey},
          updated_at = NOW()
      WHERE id = ${existing.id}
    `);
    return { status: 200, body: { draftId: existing.id, status: "draft" } };
  }
  const inserted = rowOne<{ id: number }>(await db.execute(sql`
    INSERT INTO digital_chat_payment_requests
      (conversation_id, order_id, service_id, provider_id, client_id, amount_cents, currency,
       description, title, deliverables, delivery_days, revisions, send_checkout_link, status, idempotency_key)
    VALUES
      (${input.conversationId}, ${input.orderId}, ${input.serviceId}, ${input.providerId}, ${input.clientId},
       ${input.value.amountCents}, ${input.value.currency}, ${input.value.description},
       ${input.value.title}, ${input.value.deliverables}, ${input.value.deliveryDays}, ${input.value.revisions},
       ${input.value.sendCheckoutLink}, 'draft', ${input.value.idempotencyKey})
    RETURNING id
  `));
  if (!inserted) return { status: 500, body: { error: "Could not save draft" } };
  return { status: 201, body: { draftId: inserted.id, status: "draft" } };
}

export async function getDigitalChatDevisContext(input: {
  conversationId: number;
  providerId: number;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const conversation = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT c.id, c.buyer_id, c.seller_id, c.conversation_type, u.name AS client_name
    FROM conversations c
    JOIN users u ON u.id = c.buyer_id
    WHERE c.id = ${input.conversationId}
    LIMIT 1
  `));
  if (!conversation || String(conversation.conversation_type) !== "services_digital") {
    return { status: 404, body: { error: "Conversation not found" } };
  }
  if (Number(conversation.seller_id) !== input.providerId) {
    return { status: 403, body: { error: "Only the provider in this conversation can open a devis" } };
  }
  const services = rowsOf<Record<string, unknown>>(await db.execute(sql`
    SELECT l.id, l.title, l.cover_image, l.status,
      (
        SELECT p.delivery_days FROM digital_service_packages p
        WHERE p.listing_id = l.id ORDER BY p.price_cents ASC LIMIT 1
      ) AS delivery_days,
      (
        SELECT p.revisions FROM digital_service_packages p
        WHERE p.listing_id = l.id ORDER BY p.price_cents ASC LIMIT 1
      ) AS revisions,
      (
        SELECT p.price_cents FROM digital_service_packages p
        WHERE p.listing_id = l.id ORDER BY p.price_cents ASC LIMIT 1
      ) AS price_cents,
      (
        SELECT p.currency FROM digital_service_packages p
        WHERE p.listing_id = l.id ORDER BY p.price_cents ASC LIMIT 1
      ) AS currency
    FROM digital_service_listings l
    WHERE l.seller_id = ${input.providerId}
      AND l.status = 'published'
    ORDER BY l.updated_at DESC
    LIMIT 40
  `));
  const draft = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT id, service_id, title, deliverables, delivery_days, revisions, amount_cents, currency, send_checkout_link
    FROM digital_chat_payment_requests
    WHERE conversation_id = ${input.conversationId}
      AND provider_id = ${input.providerId}
      AND status = 'draft'
    ORDER BY id DESC
    LIMIT 1
  `));
  return {
    status: 200,
    body: {
      conversationId: input.conversationId,
      clientId: Number(conversation.buyer_id),
      clientName: String(conversation.client_name || ""),
      services: services.map((row) => ({
        id: Number(row.id),
        title: String(row.title || ""),
        coverImage: row.cover_image ? String(row.cover_image) : null,
        deliveryDays: row.delivery_days == null ? null : Number(row.delivery_days),
        revisions: row.revisions == null ? null : Number(row.revisions),
        priceCents: row.price_cents == null ? null : Number(row.price_cents),
        currency: row.currency ? String(row.currency).toUpperCase() : "USD",
      })),
      draft: draft ? {
        id: Number(draft.id),
        serviceId: draft.service_id == null ? null : Number(draft.service_id),
        title: String(draft.title || ""),
        deliverables: String(draft.deliverables || ""),
        deliveryDays: draft.delivery_days == null ? null : Number(draft.delivery_days),
        revisions: draft.revisions == null ? null : Number(draft.revisions),
        amountCents: Number(draft.amount_cents),
        currency: String(draft.currency || "USD"),
        sendCheckoutLink: draft.send_checkout_link !== false,
      } : null,
      feePercent: 15,
    },
  };
}

export async function createDigitalChatPaymentRequest(input: {
  conversationId: number;
  providerId: number;
  body: unknown;
  idempotencyHeader?: string | string[];
  stripe?: StripeCheckoutCreator;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = parsePaymentRequestInput(input.body, input.idempotencyHeader);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };

  const conversation = rowOne<Record<string, unknown>>(await db.execute(sql`
    SELECT id, buyer_id, seller_id, conversation_type
    FROM conversations WHERE id = ${input.conversationId} LIMIT 1
  `));
  if (!conversation || String(conversation.conversation_type) !== "services_digital") {
    return { status: 404, body: { error: "Conversation not found" } };
  }
  if (Number(conversation.seller_id) !== input.providerId) {
    return { status: 403, body: { error: "Only the provider in this conversation can request payment" } };
  }
  const clientId = Number(conversation.buyer_id);
  if (!clientId || clientId === input.providerId) {
    return { status: 400, body: { error: "Invalid conversation parties" } };
  }

  const replay = await loadRequestByIdempotency(input.providerId, parsed.value.idempotencyKey);
  if (replay) {
    if (replay.conversation_id !== input.conversationId) {
      return { status: 409, body: { error: "Idempotency key already used" } };
    }
    return {
      status: 200,
      body: {
        paymentRequestId: replay.id,
        orderId: replay.order_id,
        checkoutUrl: replay.checkout_url,
        stripeSessionId: replay.stripe_session_id,
        status: replay.status,
        replay: true,
      },
    };
  }

  const resolved = await resolvePricedService({
    providerId: input.providerId,
    clientId,
    serviceId: parsed.value.serviceId,
    orderId: parsed.value.orderId,
    amountCents: parsed.value.amountCents,
    currency: parsed.value.currency,
    deliveryDays: parsed.value.deliveryDays,
    revisions: parsed.value.revisions,
  });
  if ("error" in resolved) return { status: resolved.status, body: { error: resolved.error } };

  if (parsed.value.draft) {
    const saved = await saveDigitalChatDevisDraft({
      conversationId: input.conversationId,
      providerId: input.providerId,
      clientId,
      orderId: resolved.orderId,
      serviceId: resolved.serviceId,
      value: parsed.value,
    });
    return saved;
  }

  let requestId: number;
  try {
    const inserted = await db.transaction(async tx => {
      const current = rowOne<{status: string; payment_status: string}>(await tx.execute(sql`
        SELECT status, payment_status FROM digital_service_orders WHERE id = ${resolved.orderId} FOR UPDATE
      `));
      if (!current || current.status === "cancelled" || current.payment_status === "paid") return null;
      const prior = rowOne(await tx.execute(sql`
        SELECT id FROM digital_chat_payment_requests WHERE order_id = ${resolved.orderId}
          AND status NOT IN ('draft', 'sent') LIMIT 1
      `));
      if (prior) return null; // retry or finish the existing request rather than charge the order twice
      return rowOne<{ id: number }>(await tx.execute(sql`
      INSERT INTO digital_chat_payment_requests
        (conversation_id, order_id, service_id, provider_id, client_id, amount_cents, currency,
         description, title, deliverables, delivery_days, revisions, send_checkout_link, status, idempotency_key)
      VALUES
        (${input.conversationId}, ${resolved.orderId}, ${resolved.serviceId}, ${input.providerId}, ${clientId},
         ${parsed.value.amountCents}, ${parsed.value.currency}, ${parsed.value.description},
         ${parsed.value.title}, ${parsed.value.deliverables}, ${parsed.value.deliveryDays}, ${parsed.value.revisions},
         ${parsed.value.sendCheckoutLink}, 'pending', ${parsed.value.idempotencyKey})
      RETURNING id
      `));
    });
    if (!inserted) {
      const again = await loadRequestByIdempotency(input.providerId, parsed.value.idempotencyKey);
      if (again) return { status: 200, body: { paymentRequestId: again.id, orderId: again.order_id, checkoutUrl: again.checkout_url, stripeSessionId: again.stripe_session_id, status: again.status, replay: true } };
      return { status: 409, body: { error: "Order unavailable or an existing payment request must be used" } };
    }
    requestId = inserted.id;
  } catch (err) {
    const again = await loadRequestByIdempotency(input.providerId, parsed.value.idempotencyKey);
    if (again) {
      return {
        status: 200,
        body: {
          paymentRequestId: again.id,
          orderId: again.order_id,
          checkoutUrl: again.checkout_url,
          stripeSessionId: again.stripe_session_id,
          status: again.status,
          replay: true,
        },
      };
    }
    logger.error({ err }, "digital chat payment insert failed");
    return { status: 500, body: { error: "Could not save payment request" } };
  }

  let session: { id: string; url: string } | null = null;
  if (parsed.value.sendCheckoutLink) {
    const checkoutDraft = buildCheckoutSessionDraft({
      paymentRequestId: requestId,
      orderId: resolved.orderId,
      conversationId: input.conversationId,
      providerId: input.providerId,
      clientId,
      serviceId: resolved.serviceId,
      amountCents: parsed.value.amountCents,
      currency: parsed.value.currency,
      description: parsed.value.title || parsed.value.description,
    });
    try {
      session = await createStripeCheckoutSession(
        checkoutDraft,
        stripeChatIdempotencyKey(input.providerId, parsed.value.idempotencyKey),
        input.stripe,
      );
    } catch (err) {
      logger.error({ err, requestId }, "Stripe Checkout session creation failed");
      await db.execute(sql`
        UPDATE digital_chat_payment_requests
        SET status = 'failed', updated_at = NOW()
        WHERE id = ${requestId} AND status = 'pending'
      `);
      return { status: 502, body: { error: "Could not create Stripe Checkout session" } };
    }
  }

  const content = paymentRequestMessageText({
    orderId: resolved.orderId,
    amountCents: parsed.value.amountCents,
    currency: parsed.value.currency,
    description: parsed.value.title || parsed.value.description,
    checkoutUrl: session?.url || "",
    status: "pending",
    paymentRequestId: requestId,
    paidCents: 0,
  });

  const message = await insertChatMessage({
    conversationId: input.conversationId,
    senderId: input.providerId,
    content,
    messageType: DIGITAL_CHAT_PAYMENT_MESSAGE_TYPE,
    clientMessageId: `digital-pay-request-${requestId}`,
  });

  await db.execute(sql`
    UPDATE digital_chat_payment_requests
    SET stripe_session_id = ${session?.id ?? null},
        checkout_url = ${session?.url ?? null},
        payment_message_id = ${message.id},
        updated_at = NOW()
    WHERE id = ${requestId}
  `);
  if (session) {
    await db.execute(sql`
      INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
      VALUES (${session.id}, ${requestId}, ${parsed.value.amountCents}, 'pending')
      ON CONFLICT (stripe_session_id) DO NOTHING
    `);
  }
  await db.execute(sql`
    UPDATE digital_chat_payment_requests
    SET status = 'sent', updated_at = NOW()
    WHERE conversation_id = ${input.conversationId}
      AND provider_id = ${input.providerId}
      AND status = 'draft'
  `);

  if (!message.replay) {
    emitSavedMessage(input.conversationId, {
      id: message.id,
      senderId: input.providerId,
      content: message.content,
      messageType: DIGITAL_CHAT_PAYMENT_MESSAGE_TYPE,
      createdAt: message.createdAt,
    });
  }

  return {
    status: 201,
    body: {
      paymentRequestId: requestId,
      orderId: resolved.orderId,
      conversationId: input.conversationId,
      checkoutUrl: session?.url ?? null,
      stripeSessionId: session?.id ?? null,
      amountCents: parsed.value.amountCents,
      currency: parsed.value.currency,
      status: "pending",
      messageId: message.id,
    },
  };
}

async function receiptUrlForPaymentIntent(paymentIntentId: string | null): Promise<string | null> {
  if (!paymentIntentId) return null;
  try {
    const stripe = await getStripeClient();
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
    const charge = intent.latest_charge;
    if (charge && typeof charge !== "string" && charge.receipt_url) return charge.receipt_url;
    return null;
  } catch (err) {
    logger.warn({ err, paymentIntentId }, "Could not load Stripe receipt url");
    return null;
  }
}

async function findPaymentRequest(opts: {
  sessionId?: string | null;
  paymentRequestId?: string | null;
  paymentIntentId?: string | null;
}): Promise<PaymentRow | null> {
  if (opts.sessionId) {
    const bySession = rowOne<PaymentRow>(await db.execute(sql`
      SELECT * FROM digital_chat_payment_requests WHERE stripe_session_id = ${opts.sessionId} LIMIT 1
    `));
    if (bySession) return bySession;
    const linked = rowOne<PaymentRow>(await db.execute(sql`
      SELECT r.* FROM digital_chat_checkout_sessions s
      JOIN digital_chat_payment_requests r ON r.id = s.payment_request_id
      WHERE s.stripe_session_id = ${opts.sessionId}
      LIMIT 1
    `));
    if (linked) return linked;
  }
  const requestId = parsePositiveId(opts.paymentRequestId);
  if (requestId) {
    const byId = rowOne<PaymentRow>(await db.execute(sql`
      SELECT * FROM digital_chat_payment_requests WHERE id = ${requestId} LIMIT 1
    `));
    if (byId) return byId;
  }
  if (opts.paymentIntentId) {
    return rowOne<PaymentRow>(await db.execute(sql`
      SELECT * FROM digital_chat_payment_requests
      WHERE stripe_payment_intent_id = ${opts.paymentIntentId}
      LIMIT 1
    `));
  }
  return null;
}

async function updatePaymentMessage(row: PaymentRow, status: DigitalChatPaymentStatus): Promise<void> {
  if (!row.payment_message_id || !row.checkout_url) return;
  const content = paymentRequestMessageText({
    orderId: row.order_id,
    amountCents: row.amount_cents,
    currency: row.currency,
    description: row.title || row.description,
    checkoutUrl: row.checkout_url,
    status,
    paymentRequestId: row.id,
    paidCents: Number(row.amount_paid_cents || 0),
  });
  await db.execute(sql`
    UPDATE messages SET content = ${content}
    WHERE id = ${row.payment_message_id} AND conversation_id = ${row.conversation_id}
  `);
}

export function clientChargeCents(input: {
  remainingCents: number;
  mode: "full" | "partial";
  amountCents?: number | null;
}): { ok: true; amountCents: number } | { ok: false; error: string } {
  const remaining = input.remainingCents;
  if (!Number.isInteger(remaining) || remaining <= 0) return { ok: false, error: "Nothing left to pay" };
  const amount = input.mode === "full" ? remaining : Number(input.amountCents);
  if (!Number.isInteger(amount) || amount < 50) return { ok: false, error: "Amount must be at least 0.50" };
  if (amount > remaining) return { ok: false, error: "Amount is more than the remaining balance" };
  const leftover = remaining - amount;
  if (leftover > 0 && leftover < 50) return { ok: false, error: "Leave at least 0.50 or pay the full remaining amount" };
  return { ok: true, amountCents: amount };
}

export async function startDigitalChatClientCheckout(input: {
  paymentRequestId: number;
  clientId: number;
  body: unknown;
  stripe?: StripeCheckoutCreator;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const row = rowOne<PaymentRow>(await db.execute(sql`
    SELECT * FROM digital_chat_payment_requests WHERE id = ${input.paymentRequestId} LIMIT 1
  `));
  if (!row) return { status: 404, body: { error: "Devis not found" } };
  if (Number(row.client_id) !== input.clientId) {
    return { status: 403, body: { error: "Only the client can pay this devis" } };
  }
  if (row.status !== "pending" && row.status !== "partial") {
    return { status: 409, body: { error: "This devis cannot be paid" } };
  }
  const src = input.body && typeof input.body === "object" ? input.body as Record<string, unknown> : {};
  const mode = src.mode === "partial" ? "partial" : "full";
  const remaining = Number(row.amount_cents) - Number(row.amount_paid_cents || 0);
  const charge = clientChargeCents({
    remainingCents: remaining,
    mode,
    amountCents: src.amountCents == null ? null : Number(src.amountCents),
  });
  if (!charge.ok) return { status: 400, body: { error: charge.error } };

  const metadata = {
    flexaModule: DIGITAL_CHAT_PAYMENT_MODULE,
    paymentRequestId: String(row.id),
    orderId: String(row.order_id),
    conversationId: String(row.conversation_id),
    providerId: String(row.provider_id),
    clientId: String(row.client_id),
    serviceId: row.service_id == null ? "" : String(row.service_id),
    chargeCents: String(charge.amountCents),
  };

  const open = rowOne<{
    open_payment_intent_id: string | null;
    open_amount_cents: number | null;
    payment_attempt: number | null;
    stripe_session_id: string | null;
  }>(await db.execute(sql`
    SELECT open_payment_intent_id, open_amount_cents, payment_attempt, stripe_session_id
    FROM digital_chat_payment_requests WHERE id = ${row.id} LIMIT 1
  `));

  let clientSecret = "";
  let paymentIntentId = "";
  let reused = false;
  try {
    const stripe = await getStripeClient();
    if (open?.open_payment_intent_id && Number(open.open_amount_cents) === charge.amountCents) {
      const existing = await stripe.paymentIntents.retrieve(open.open_payment_intent_id);
      if (
        existing.client_secret
        && ["requires_payment_method", "requires_confirmation", "requires_action", "processing"].includes(existing.status)
      ) {
        clientSecret = existing.client_secret;
        paymentIntentId = existing.id;
        reused = true;
      }
    }
    if (!reused) {
      const pending = await db.execute(sql`
        SELECT stripe_session_id FROM digital_chat_checkout_sessions
        WHERE payment_request_id = ${row.id} AND status = 'pending'
      `);
      const pendingRows = rowsOf<{ stripe_session_id: string }>(pending);
      for (const session of pendingRows) {
        const sessionId = String(session.stripe_session_id || "");
        try {
          if (sessionId.startsWith("cs_")) await stripe.checkout.sessions.expire(sessionId);
          else if (sessionId.startsWith("pi_")) await stripe.paymentIntents.cancel(sessionId);
        } catch (err) {
          logger.warn({ err, sessionId }, "Could not close previous devis payment");
        }
        await db.execute(sql`
          UPDATE digital_chat_checkout_sessions SET status = 'canceled'
          WHERE stripe_session_id = ${sessionId} AND status = 'pending'
        `);
      }
      if (row.stripe_session_id?.startsWith("cs_")) {
        try { await stripe.checkout.sessions.expire(row.stripe_session_id); } catch (err) {
          logger.warn({ err, sessionId: row.stripe_session_id }, "Could not expire devis Checkout Session");
        }
      }
      const attempt = Number(open?.payment_attempt || 0) + 1;
      const intent = await stripe.paymentIntents.create({
        amount: charge.amountCents,
        currency: String(row.currency).toLowerCase(),
        automatic_payment_methods: { enabled: true },
        description: row.title || row.description,
        metadata,
      }, { idempotencyKey: `digital-chat-pi-${row.id}-${charge.amountCents}-${attempt}` });
      if (!intent.client_secret) throw new Error("Stripe PaymentIntent missing client secret");
      clientSecret = intent.client_secret;
      paymentIntentId = intent.id;
      await db.execute(sql`
        UPDATE digital_chat_payment_requests
        SET payment_attempt = ${attempt},
            open_payment_intent_id = ${paymentIntentId},
            open_amount_cents = ${charge.amountCents},
            updated_at = NOW()
        WHERE id = ${row.id}
      `);
      await db.execute(sql`
        INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
        VALUES (${paymentIntentId}, ${row.id}, ${charge.amountCents}, 'pending')
        ON CONFLICT (stripe_session_id) DO NOTHING
      `);
    }
  } catch (err) {
    logger.error({ err, paymentRequestId: row.id }, "Client Stripe PaymentIntent failed");
    return { status: 502, body: { error: "Could not start card payment" } };
  }
  const { getStripePublishableKey } = await import("./stripeClient");
  const publishableKey = await getStripePublishableKey();
  return {
    status: reused ? 200 : 201,
    body: {
      clientSecret,
      publishableKey,
      paymentIntentId,
      amountCents: charge.amountCents,
      remainingCents: remaining,
      currency: row.currency,
    },
  };
}

export async function getDigitalChatPaymentStatus(input: {
  paymentRequestId: number;
  clientId: number;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const row = rowOne<PaymentRow & {
    open_payment_intent_id?: string | null;
    amount_paid_cents?: number | null;
  }>(await db.execute(sql`
    SELECT * FROM digital_chat_payment_requests WHERE id = ${input.paymentRequestId} LIMIT 1
  `));
  if (!row) return { status: 404, body: { error: "Devis not found" } };
  if (Number(row.client_id) !== input.clientId) {
    return { status: 403, body: { error: "Only the client can read this devis" } };
  }
  let clientSecret: string | null = null;
  let paymentIntentStatus: string | null = null;
  let paymentIntentAmountCents: number | null = null;
  if (row.open_payment_intent_id && (row.status === "pending" || row.status === "partial")) {
    try {
      const stripe = await getStripeClient();
      const intent = await stripe.paymentIntents.retrieve(row.open_payment_intent_id);
      paymentIntentStatus = intent.status;
      paymentIntentAmountCents = intent.amount;
      if (["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status)) {
        clientSecret = intent.client_secret;
      }
    } catch (err) {
      logger.warn({ err, paymentRequestId: row.id }, "Could not read open devis PaymentIntent");
    }
  }
  return {
    status: 200,
    body: {
      status: row.status,
      amountCents: row.amount_cents,
      amountPaidCents: Number(row.amount_paid_cents || 0),
      currency: row.currency,
      paymentIntentId: row.open_payment_intent_id ?? null,
      paymentIntentStatus,
      paymentIntentAmountCents,
      clientSecret,
    },
  };
}

export async function confirmDigitalChatPayment(session: {
  id: string;
  payment_status?: string | null;
  amount_total?: number | null;
  currency?: string | null;
  payment_intent?: string | { id?: string } | null;
  metadata?: Record<string, string> | null;
}): Promise<{ handled: boolean; receiptSent: boolean }> {
  if (!isDigitalChatPaymentMetadata(session.metadata ?? undefined) && !session.id) {
    return { handled: false, receiptSent: false };
  }
  const row = await findPaymentRequest({
    sessionId: session.id,
    paymentRequestId: session.metadata?.paymentRequestId,
  });
  if (!row) {
    if (isDigitalChatPaymentMetadata(session.metadata ?? undefined)) {
      logger.warn({ sessionId: session.id }, "Digital chat payment session not found");
    }
    return { handled: isDigitalChatPaymentMetadata(session.metadata ?? undefined), receiptSent: false };
  }
  if (session.payment_status !== "paid") {
    logger.info({ sessionId: session.id, paymentStatus: session.payment_status }, "Digital chat checkout not paid yet");
    return { handled: true, receiptSent: false };
  }
  const sessionCharge = rowOne<{ amount_cents: number; status: string }>(await db.execute(sql`
    SELECT amount_cents, status FROM digital_chat_checkout_sessions
    WHERE stripe_session_id = ${session.id}
    LIMIT 1
  `));
  const expectedCharge = sessionCharge?.amount_cents ?? row.amount_cents;
  if (session.amount_total != null && Number(session.amount_total) !== Number(expectedCharge)) {
    logger.error({ sessionId: session.id, amountTotal: session.amount_total, expected: expectedCharge }, "Digital chat payment amount mismatch");
    return { handled: true, receiptSent: false };
  }
  if (sessionCharge?.status === "paid") {
    return { handled: true, receiptSent: false };
  }
  if (session.currency && session.currency.toUpperCase() !== String(row.currency).toUpperCase()) {
    logger.error({ sessionId: session.id, currency: session.currency }, "Digital chat payment currency mismatch");
    return { handled: true, receiptSent: false };
  }

  const paymentIntentId = typeof session.payment_intent === "string"
    ? session.payment_intent
    : session.payment_intent?.id ?? null;
  const receiptUrl = row.receipt_url || await receiptUrlForPaymentIntent(paymentIntentId);
  const paidAt = row.paid_at ? new Date(row.paid_at) : new Date();

  const result = await db.transaction(async (tx) => {
    const locked = rowOne<PaymentRow>(await tx.execute(sql`
      SELECT * FROM digital_chat_payment_requests WHERE id = ${row.id} FOR UPDATE
    `));
    if (!locked) return { receiptSent: false, receipt: null as null | { id: number; content: string; createdAt: Date } };

    const alreadyPaidSession = rowOne<{ status: string }>(await tx.execute(sql`
      SELECT status FROM digital_chat_checkout_sessions WHERE stripe_session_id = ${session.id} LIMIT 1
    `));
    if (alreadyPaidSession?.status === "paid") {
      return { receiptSent: false, receipt: null };
    }
    const chargeCents = Number(expectedCharge);
    const remainingBefore = Number(locked.amount_cents) - Number(locked.amount_paid_cents || 0);
    if (chargeCents <= 0) {
      return { receiptSent: false, receipt: null };
    }
    const appliedCents = Math.min(chargeCents, Math.max(0, remainingBefore));
    const excessCents = chargeCents - appliedCents;
    if (excessCents > 0) {
      logger.error({
        paymentRequestId: locked.id,
        sessionId: session.id,
        chargeCents,
        remainingBefore,
        excessCents,
      }, "Digital chat charge exceeded the remaining balance; refunding the excess");
      try {
        const stripe = await getStripeClient();
        const refund = await stripe.refunds.create({
          payment_intent: paymentIntentId || session.id,
          amount: excessCents,
        }, { idempotencyKey: `digital-chat-excess-${session.id}` });
        if (refund.status === "failed" || refund.status === "canceled") {
          throw new Error("Stripe rejected the excess refund");
        }
        // Ensure the refund is recorded even if Stripe's event arrived before
        // the checkout-session row was written locally.
        await tx.execute(sql`
          INSERT INTO digital_chat_checkout_sessions
            (stripe_session_id, payment_request_id, amount_cents, refund_id, refunded_cents)
          VALUES (${session.id}, ${locked.id}, ${chargeCents}, ${refund.id}, ${excessCents})
          ON CONFLICT (stripe_session_id) DO UPDATE
            SET refund_id = EXCLUDED.refund_id, refunded_cents = EXCLUDED.refunded_cents
        `);
      } catch (err) {
        logger.error({ err, paymentRequestId: locked.id, sessionId: session.id }, "Digital chat excess refund failed");
        // Roll back the paid-session transition; webhook failure handling
        // retries the event using the same Stripe idempotency key.
        throw err;
      }
    }
    if (appliedCents <= 0) {
      await tx.execute(sql`
        INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
        VALUES (${session.id}, ${locked.id}, ${chargeCents}, 'paid')
        ON CONFLICT (stripe_session_id) DO UPDATE SET status = 'paid'
      `);
      return { receiptSent: false, receipt: null };
    }
    const paidCents = Number(locked.amount_paid_cents || 0) + appliedCents;
    const fullyPaid = paidCents >= Number(locked.amount_cents);
    await tx.execute(sql`
      INSERT INTO digital_chat_checkout_sessions (stripe_session_id, payment_request_id, amount_cents, status)
      VALUES (${session.id}, ${locked.id}, ${chargeCents}, 'paid')
      ON CONFLICT (stripe_session_id) DO UPDATE SET status = 'paid'
    `);
    if (locked.status !== "paid") {
      await tx.execute(sql`
        UPDATE digital_chat_payment_requests
        SET status = ${fullyPaid ? "paid" : "partial"},
            amount_paid_cents = ${paidCents},
            stripe_payment_intent_id = ${paymentIntentId},
            receipt_url = ${receiptUrl},
            paid_at = ${fullyPaid ? paidAt : locked.paid_at},
            updated_at = NOW()
        WHERE id = ${locked.id}
      `);
      await tx.execute(sql`
        UPDATE digital_service_orders
        SET payment_status = ${fullyPaid ? "paid" : "partial"},
            stripe_payment_intent_id = ${paymentIntentId},
            receipt_url = ${receiptUrl},
            status = CASE WHEN ${fullyPaid ? 1 : 0} = 1 AND status = 'pending_payment' THEN 'confirmed' ELSE status END,
            updated_at = NOW()
        WHERE id = ${locked.order_id}
      `);
    } else if (receiptUrl && !locked.receipt_url) {
      await tx.execute(sql`
        UPDATE digital_chat_payment_requests
        SET receipt_url = ${receiptUrl},
            stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ${paymentIntentId}),
            updated_at = NOW()
        WHERE id = ${locked.id}
      `);
      await tx.execute(sql`
        UPDATE digital_service_orders
        SET receipt_url = COALESCE(receipt_url, ${receiptUrl}),
            stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ${paymentIntentId}),
            updated_at = NOW()
        WHERE id = ${locked.order_id}
      `);
    }

    const paidContent = paymentRequestMessageText({
      orderId: locked.order_id,
      amountCents: locked.amount_cents,
      currency: locked.currency,
      description: locked.title || locked.description,
      checkoutUrl: locked.checkout_url || "",
      status: fullyPaid ? "paid" : "partial",
      paymentRequestId: locked.id,
      paidCents,
    });
    if (locked.payment_message_id) {
      await tx.execute(sql`
        UPDATE messages SET content = ${paidContent}
        WHERE id = ${locked.payment_message_id} AND conversation_id = ${locked.conversation_id}
      `);
    }

    const receiptText = paymentReceiptMessageText({
      orderId: locked.order_id,
      amountCents: chargeCents,
      currency: locked.currency,
      paidAt,
      receiptUrl,
    });
    const clientMessageId = `digital-pay-receipt-${locked.id}-${session.id}`;
    const existingReceipt = rowOne<{ id: number }>(await tx.execute(sql`
      SELECT id FROM messages
      WHERE conversation_id = ${locked.conversation_id} AND client_message_id = ${clientMessageId}
      LIMIT 1
    `));
    let receiptId = existingReceipt?.id ?? null;
    let createdAt = paidAt;
    if (!receiptId) {
      const inserted = rowOne<{ id: number; created_at: Date }>(await tx.execute(sql`
        INSERT INTO messages (conversation_id, sender_id, content, message_type, client_message_id)
        VALUES (${locked.conversation_id}, ${locked.provider_id}, ${receiptText}, ${DIGITAL_CHAT_RECEIPT_MESSAGE_TYPE}, ${clientMessageId})
        RETURNING id, created_at
      `));
      receiptId = inserted?.id ?? null;
      if (inserted?.created_at) createdAt = new Date(inserted.created_at);
    }
    if (receiptId) {
      await tx.execute(sql`
        UPDATE digital_chat_payment_requests
        SET receipt_message_id = ${receiptId}, updated_at = NOW()
        WHERE id = ${locked.id} AND receipt_message_id IS NULL
      `);
      await tx.execute(sql`
        UPDATE conversations
        SET last_message = ${receiptText}, last_message_at = ${createdAt}
        WHERE id = ${locked.conversation_id}
      `);
    }
    return {
      receiptSent: !existingReceipt && receiptId != null,
      receipt: receiptId ? { id: receiptId, content: receiptText, createdAt } : null,
    };
  });

  if (result.receiptSent && result.receipt) {
    emitSavedMessage(row.conversation_id, {
      id: result.receipt.id,
      senderId: row.provider_id,
      content: result.receipt.content,
      messageType: DIGITAL_CHAT_RECEIPT_MESSAGE_TYPE,
      createdAt: result.receipt.createdAt,
    });
  }

  logger.info({ paymentRequestId: row.id, sessionId: session.id, receiptSent: result.receiptSent }, "Digital chat payment confirmed");
  return { handled: true, receiptSent: result.receiptSent };
}

export async function closeDigitalChatPayment(input: {
  sessionId?: string | null;
  paymentRequestId?: string | null;
  paymentIntentId?: string | null;
  status: "expired" | "failed";
  metadata?: Record<string, string> | null;
}): Promise<boolean> {
  const row = await findPaymentRequest({
    sessionId: input.sessionId,
    paymentRequestId: input.paymentRequestId ?? input.metadata?.paymentRequestId,
    paymentIntentId: input.paymentIntentId,
  });
  if (!row) return isDigitalChatPaymentMetadata(input.metadata ?? undefined);

  const updated = await db.transaction(async (tx) => {
    const locked = rowOne<PaymentRow>(await tx.execute(sql`
      SELECT * FROM digital_chat_payment_requests WHERE id = ${row.id} FOR UPDATE
    `));
    if (!locked || (locked.status !== "pending" && locked.status !== "partial")) return null;
    if (input.sessionId) {
      await tx.execute(sql`
        UPDATE digital_chat_checkout_sessions
        SET status = ${input.status}
        WHERE stripe_session_id = ${input.sessionId} AND status = 'pending'
      `);
    }
    const expiresAt = (locked as PaymentRow & { expires_at?: Date | string | null }).expires_at;
    const quoteExpired = expiresAt ? new Date(expiresAt).getTime() <= Date.now() : false;
    if (!quoteExpired) return null;
    await tx.execute(sql`
      UPDATE digital_chat_payment_requests
      SET status = ${input.status},
          stripe_payment_intent_id = COALESCE(stripe_payment_intent_id, ${input.paymentIntentId ?? null}),
          updated_at = NOW()
      WHERE id = ${locked.id} AND status IN ('pending', 'partial')
    `);
    return locked;
  });
  if (!updated) return true;

  await updatePaymentMessage(updated, input.status);
  if (!updated.notice_message_id) {
    const notice = input.status === "expired"
      ? `Paiement expiré pour la commande FS-${updated.order_id}.`
      : `Paiement échoué pour la commande FS-${updated.order_id}.`;
    const message = await insertChatMessage({
      conversationId: updated.conversation_id,
      senderId: updated.provider_id,
      content: notice,
      messageType: "text",
      clientMessageId: `digital-pay-notice-${updated.id}-${input.status}`,
    });
    await db.execute(sql`
      UPDATE digital_chat_payment_requests
      SET notice_message_id = ${message.id}, updated_at = NOW()
      WHERE id = ${updated.id} AND notice_message_id IS NULL
    `);
    if (!message.replay) {
      emitSavedMessage(updated.conversation_id, {
        id: message.id,
        senderId: updated.provider_id,
        content: message.content,
        messageType: "text",
        createdAt: message.createdAt,
      });
    }
  }
  logger.info({ paymentRequestId: updated.id, status: input.status }, "Digital chat payment closed");
  return true;
}

export async function handleDigitalChatStripeEvent(event: Stripe.Event): Promise<boolean> {
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (!isDigitalChatPaymentMetadata(session.metadata ?? undefined)) return false;
    await confirmDigitalChatPayment(session);
    return true;
  }
  if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
    const session = event.data.object as Stripe.Checkout.Session;
    if (!isDigitalChatPaymentMetadata(session.metadata ?? undefined)) return false;
    await closeDigitalChatPayment({
      sessionId: session.id,
      paymentRequestId: session.metadata?.paymentRequestId,
      status: event.type === "checkout.session.expired" ? "expired" : "failed",
      metadata: session.metadata ?? undefined,
    });
    return true;
  }
  if (event.type === "payment_intent.succeeded") {
    const intent = event.data.object as Stripe.PaymentIntent;
    if (!isDigitalChatPaymentMetadata(intent.metadata ?? undefined)) return false;
    await confirmDigitalChatPayment({
      id: intent.id,
      payment_status: "paid",
      amount_total: intent.amount_received || intent.amount,
      currency: intent.currency,
      payment_intent: intent.id,
      metadata: intent.metadata ?? undefined,
    });
    return true;
  }
  if (event.type === "payment_intent.payment_failed") {
    const intent = event.data.object as Stripe.PaymentIntent;
    if (!isDigitalChatPaymentMetadata(intent.metadata ?? undefined)) return false;
    logger.info({ paymentIntentId: intent.id }, "Digital chat card payment failed; devis stays payable");
    return true;
  }
  return false;
}

/**
 * In-memory confirmation used by tests to prove a replay cannot emit a second receipt.
 */
export function applyPaidTransition(state: {
  status: DigitalChatPaymentStatus;
  receiptCount: number;
}): { status: "paid"; receiptCount: number; receiptSent: boolean } {
  if (state.status === "paid" && state.receiptCount > 0) {
    return { status: "paid", receiptCount: state.receiptCount, receiptSent: false };
  }
  return { status: "paid", receiptCount: 1, receiptSent: state.receiptCount === 0 };
}
