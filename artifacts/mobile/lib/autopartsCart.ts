import AsyncStorage from "@react-native-async-storage/async-storage";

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

export async function readAutopartsCart(): Promise<AutopartsCartItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAutopartsCart(items: AutopartsCartItem[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export async function addAutopartsCartItem(item: AutopartsCartItem) {
  const items = await readAutopartsCart();
  const existing = items.find((row) => row.listingId === item.listingId);
  if (existing) {
    existing.quantity = Math.min(99, existing.quantity + Math.max(1, item.quantity));
    existing.price = item.price;
    existing.title = item.title;
  } else {
    items.push({ ...item, quantity: Math.max(1, Math.min(99, item.quantity || 1)) });
  }
  await writeAutopartsCart(items);
  return items;
}

export async function updateAutopartsCartQty(listingId: number, quantity: number) {
  const items = await readAutopartsCart();
  const next = items
    .map((row) =>
      row.listingId === listingId
        ? { ...row, quantity: Math.max(1, Math.min(99, Math.floor(quantity) || 1)) }
        : row,
    )
    .filter((row) => row.quantity > 0);
  await writeAutopartsCart(next);
  return next;
}

export async function removeAutopartsCartItem(listingId: number) {
  const next = (await readAutopartsCart()).filter((row) => row.listingId !== listingId);
  await writeAutopartsCart(next);
  return next;
}

export async function clearAutopartsCart() {
  await AsyncStorage.removeItem(KEY);
}
