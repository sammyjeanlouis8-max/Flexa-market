const KEY = "flexa_autoparts_cart_v1";

export type AutopartsCartItem = {
  listingId: number;
  title: string;
  price: number;
  currency: string;
  quantity: number;
  imageUrl?: string | null;
  storeId?: number;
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
