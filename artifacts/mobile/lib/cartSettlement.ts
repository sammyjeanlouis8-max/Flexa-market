export type PendingOrder = { orderId: number; buyerId: number; quantity: number };
type Line = { listingId: number; quantity: number; pending?: PendingOrder[] };

export function restorePending(raw: unknown): PendingOrder[] {
  if (!Array.isArray(raw)) return [];
  const orders = new Map<number, PendingOrder>();
  for (const row of raw) {
    if (!Number.isSafeInteger(row?.orderId) || row.orderId <= 0 ||
        !Number.isSafeInteger(row.buyerId) || row.buyerId <= 0 ||
        !Number.isSafeInteger(row.quantity) || row.quantity < 1 || row.quantity > 30) continue;
    orders.set(row.orderId, { orderId: row.orderId, buyerId: row.buyerId, quantity: row.quantity });
  }
  return [...orders.values()];
}

// The receipt and the quantity change belong to the same persisted snapshot.
// Removing a cart line also removes all receipts that could change it later.
export function finishCartOrder<T extends Line>(
  items: T[], buyerId: number | undefined, orderId: number, listingId: number, paid: boolean,
): T[] {
  const item = items.find(i => i.listingId === listingId);
  const line = item?.pending?.find(o => o.orderId === orderId && o.buyerId === buyerId);
  if (!item || !line) return items;
  const pending = item.pending?.filter(o => o !== line);
  const quantity = paid ? item.quantity - line.quantity : item.quantity;
  if (quantity <= 0) return items.filter(i => i !== item);
  return items.map(i => i === item ? { ...item, pending, quantity } : i);
}
