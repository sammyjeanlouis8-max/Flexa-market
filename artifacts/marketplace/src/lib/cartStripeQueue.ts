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
};

export type CartStripeQueuePayload = {
  items: CartStripeQueueItem[];
  /** Index of the item currently being paid (or just paid). */
  index: number;
  shipping: {
    shippingName: string;
    shippingPhone: string;
    shippingStreet: string;
    shippingCity: string;
    shippingRegion?: string;
    shippingCountry?: string;
  };
  deliveryMethod: "motorcycle";
  savedAt: number;
};

export function saveCartStripeQueue(payload: CartStripeQueuePayload): void {
  try {
    sessionStorage.setItem(CART_STRIPE_QUEUE_KEY, JSON.stringify(payload));
  } catch {
    /* private mode */
  }
}

export function readCartStripeQueue(): CartStripeQueuePayload | null {
  try {
    const raw = sessionStorage.getItem(CART_STRIPE_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CartStripeQueuePayload;
    if (!parsed || !Array.isArray(parsed.items) || parsed.items.length === 0) return null;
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

/** After a successful payment for queue.index, advance or clear. */
export function advanceCartStripeQueue(): CartStripeQueuePayload | null {
  const q = readCartStripeQueue();
  if (!q) return null;
  const nextIndex = (q.index ?? 0) + 1;
  if (nextIndex >= q.items.length) {
    clearCartStripeQueue();
    return null;
  }
  const next: CartStripeQueuePayload = { ...q, index: nextIndex, savedAt: Date.now() };
  saveCartStripeQueue(next);
  return next;
}
