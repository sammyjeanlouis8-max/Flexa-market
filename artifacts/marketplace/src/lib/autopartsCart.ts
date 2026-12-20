const KEY = "flexa_autoparts_cart_v1";

export type AutopartsCartItem = {
  listingId: number;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  imageUrl?: string | null;
  storeId?: number;
  checkout?: { buyerId: number; key: string; quantity: number; replaces?: string; pending?: boolean };
};

export function readAutopartsCart(): AutopartsCartItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(items: AutopartsCartItem[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function addAutopartsCartItem(item: AutopartsCartItem) {
  const items = readAutopartsCart();
  const existing = items.find((row) => row.listingId === item.listingId);
  if (existing) existing.quantity = Math.min(99, existing.quantity + Math.max(1, item.quantity));
  else items.push({ ...item, quantity: Math.max(1, Math.min(99, item.quantity || 1)) });
  write(items);
  return items;
}

export function updateAutopartsCartQty(listingId: number, quantity: number) {
  const next = readAutopartsCart().map((row) =>
    row.listingId === listingId ? { ...row, quantity: Math.max(1, Math.min(99, Math.floor(quantity) || 1)) } : row,
  );
  write(next);
  return next;
}

export function removeAutopartsCartItem(listingId: number) {
  const next = readAutopartsCart().filter((row) => row.listingId !== listingId);
  write(next);
  return next;
}

export function clearAutopartsCart() {
  localStorage.removeItem(KEY);
}

// Persist only the opaque checkout reference. A redirect or a refresh must reuse the same order.
export function beginCartCheckout(row: AutopartsCartItem, buyerId: number) {
  const items = readAutopartsCart();
  const current = items.find((item) => item.listingId === row.listingId);
  if (!current || current.quantity !== row.quantity) throw new Error("Cart changed. Please retry.");
  const prior = current.checkout;
  if (prior?.buyerId === buyerId && prior.quantity === row.quantity) return prior;
  const checkout = {
    buyerId, key: crypto.randomUUID(), quantity: row.quantity,
    pending: true,
    replaces: prior?.buyerId === buyerId ? (prior.pending ? prior.replaces : prior.key) : undefined,
  };
  current.checkout = checkout;
  write(items);
  return checkout;
}

// Advance the replacement chain only after the server acknowledges this order.
export function acknowledgeCartCheckout(listingId: number, key: string) {
  const items = readAutopartsCart();
  const current = items.find((item) => item.listingId === listingId)?.checkout;
  if (current?.key !== key) return;
  current.pending = false;
  write(items);
}

export function settleCartCheckout(order: {
  listingId: number; buyerId: number; quantity: number; buyerNote?: string | null; paymentStatus: string;
}) {
  if (order.paymentStatus !== "paid") return;
  const items = readAutopartsCart();
  const row = items.find((item) => item.listingId === order.listingId);
  const checkout = row?.checkout;
  if (!row || !checkout || checkout.buyerId !== order.buyerId || checkout.quantity !== order.quantity ||
      !order.buyerNote?.startsWith(`[ck:${checkout.key}]`)) return;
  // Preserve items added while the payment page was open.
  row.quantity = Math.max(0, row.quantity - order.quantity);
  delete row.checkout;
  write(items.filter((item) => item.quantity > 0));
}
