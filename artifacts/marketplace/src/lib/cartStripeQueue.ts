/**
 * Honest multi-item Stripe cart: one Checkout Session per listing.
 * Remaining items + shipping are stored so /checkout/success can resume the next charge.
 */

export const CART_STRIPE_QUEUE_KEY = "flexa_cart_stripe_queue_v1";

export type CartStripeQueueItem = {
  listingId: number;
  sellerId: number;
  quantity: number;
  title: string;
  price: number;
  expectedTotalCents?: number;
  deliveryMethod?: string;
};

export type CartStripeQueuePayload = {
  buyerId: number;
  sessionId: string | null;
  items: CartStripeQueueItem[];
  /** Index of the item currently being paid (or just paid). */
  index: number;
  shipping: {
    shippingName: string;
    shippingPhone: string;
    shippingStreet: string;
    shippingCity: string;
    shippingRegion?: string;
    shippingZip?: string;
    shippingCountry?: string;
  };
  deliveryMethod: string;
  savedAt: number;
};

export function saveCartStripeQueue(payload: CartStripeQueuePayload): boolean {
  try {
    sessionStorage.setItem(CART_STRIPE_QUEUE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function readCartStripeQueue(): CartStripeQueuePayload | null {
  try {
    const raw = sessionStorage.getItem(CART_STRIPE_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CartStripeQueuePayload;
    if (!parsed || !Array.isArray(parsed.items) || !parsed.items[parsed.index] || !parsed.buyerId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearCartStripeQueue(): void {
  try {
    sessionStorage.removeItem(CART_STRIPE_QUEUE_KEY);
  } catch {
    /* ignore */
  }
}

/** Consume a verified cart session once. A refresh or unrelated payment leaves the queue intact. */
export function advanceCartStripeQueue(sessionId: string, buyerId: number, result: {
  status: string;
  paymentState?: string;
  buyerUserId: number;
  quantity: number;
  transaction?: { id: number; listingId: number | null } | null;
}, consume: (id: number, quantity: number) => void) {
  const q = readCartStripeQueue();
  const item = q?.items[q.index];
  if (!q || !item || !sessionId || q.sessionId !== sessionId ||
      q.buyerId !== buyerId || result.buyerUserId !== buyerId ||
      (result.paymentState ?? result.status) !== "paid" || !result.transaction?.id ||
      result.transaction.listingId !== item.listingId || result.quantity !== item.quantity) return null;

  consume(item.listingId, item.quantity);
  if (q.index + 1 >= q.items.length) {
    clearCartStripeQueue();
    return null;
  }
  const next = { ...q, index: q.index + 1, sessionId: null, savedAt: Date.now() };
  return saveCartStripeQueue(next) ? next : null;
}

export function remainingCartIds(buyerId: number) {
  const q = readCartStripeQueue();
  return q?.buyerId === buyerId ? q.items.slice(q.index).map(item => item.listingId) : [];
}
