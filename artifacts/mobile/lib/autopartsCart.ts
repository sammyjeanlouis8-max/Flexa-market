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

/** Serialize AsyncStorage mutations — prevent overlapping cart writes. */
let cartChain: Promise<unknown> = Promise.resolve();

function withCartLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = cartChain.then(fn, fn);
  cartChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function readAutopartsCart(): Promise<AutopartsCartItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((row: any) => {
        const listingId = Number(row?.listingId);
        const price = Number(row?.price);
        const quantity = Number(row?.quantity);
        if (!listingId || !Number.isFinite(price)) return null;
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) {
          return {
            listingId,
            title: String(row?.title ?? "Part"),
            price,
            currency: String(row?.currency || "USD"),
            quantity: 1,
            imageUrl: row?.imageUrl ?? null,
            storeId: row?.storeId != null ? Number(row.storeId) : undefined,
          } as AutopartsCartItem;
        }
        return {
          listingId,
          title: String(row?.title ?? "Part"),
          price,
          currency: String(row?.currency || "USD"),
          quantity,
          imageUrl: row?.imageUrl ?? null,
          storeId: row?.storeId != null ? Number(row.storeId) : undefined,
        } as AutopartsCartItem;
      })
      .filter(Boolean) as AutopartsCartItem[];
  } catch {
    return [];
  }
}

async function writeAutopartsCart(items: AutopartsCartItem[]) {
  await AsyncStorage.setItem(KEY, JSON.stringify(items));
}

export async function addAutopartsCartItem(item: AutopartsCartItem) {
  return withCartLock(async () => {
    const items = await readAutopartsCart();
    const qty = Number.isSafeInteger(item.quantity)
      ? Math.max(1, Math.min(99, item.quantity))
      : 1;
    const existing = items.find((row) => row.listingId === item.listingId);
    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + qty);
      existing.price = item.price;
      existing.title = item.title;
      existing.currency = item.currency;
      existing.imageUrl = item.imageUrl;
      existing.storeId = item.storeId;
    } else {
      items.push({ ...item, quantity: qty });
    }
    await writeAutopartsCart(items);
    return items;
  });
}

export async function updateAutopartsCartQty(listingId: number, quantity: number) {
  return withCartLock(async () => {
    if (
      !Number.isSafeInteger(quantity)
      || quantity < 0
      || quantity > 99
    ) {
      throw new Error("INVALID_AUTOPARTS_QUANTITY");
    }
    const items = await readAutopartsCart();
    const next =
      quantity === 0
        ? items.filter((row) => row.listingId !== listingId)
        : items.map((row) =>
            row.listingId === listingId ? { ...row, quantity } : row,
          );
    await writeAutopartsCart(next);
    return next;
  });
}

export async function removeAutopartsCartItem(listingId: number) {
  return withCartLock(async () => {
    const next = (await readAutopartsCart()).filter((row) => row.listingId !== listingId);
    await writeAutopartsCart(next);
    return next;
  });
}

export async function clearAutopartsCart() {
  return withCartLock(async () => {
    await AsyncStorage.removeItem(KEY);
  });
}
