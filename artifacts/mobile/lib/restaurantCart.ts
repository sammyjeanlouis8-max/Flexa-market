import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "flexa_restaurant_cart_v1";
const PENDING_ORDER_KEY = "flexa_restaurant_pending_checkout_v1";

export type RestaurantCartLine = {
  dailyMenuItemId: number;
  name: string;
  price: number;
  currency: string;
  quantity: number;
  photo?: string | null;
  notes?: string;
  optionIds?: number[];
  optionLabels?: string[];
  mode: "order" | "reserve";
};

export type RestaurantCartState = {
  restaurantId: number;
  restaurantName: string;
  lines: RestaurantCartLine[];
  fulfillment: "pickup" | "delivery";
  specialInstructions: string;
  deliveryAddress: string;
  updatedAt: string;
};

export type PendingCheckoutRecovery = {
  orderId?: number;
  restaurantId: number;
  idempotencyKey: string;
  customerId: number;
  cartVersion: string;
  updatedAt: string;
};

/** Serialize AsyncStorage cart writes to avoid races overwriting newer address/notes. */
let writeChain: Promise<unknown> = Promise.resolve();

function enqueueWrite<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeChain.then(fn, fn);
  writeChain = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

function nextVersion(previous: string): string {
  return new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
}

function sanitizeQuantity(qty: number): number {
  if (!Number.isFinite(qty)) return 0;
  return Math.min(20, Math.max(0, Math.floor(qty)));
}

function sanitizeLine(line: RestaurantCartLine): RestaurantCartLine {
  const quantity = sanitizeQuantity(line.quantity);
  const price = Number.isFinite(line.price) && line.price >= 0 ? line.price : 0;
  return {
    ...line,
    quantity,
    price,
    dailyMenuItemId: Number(line.dailyMenuItemId) || 0,
    optionIds: Array.isArray(line.optionIds)
      ? line.optionIds.map(Number).filter((n) => Number.isFinite(n) && n > 0)
      : undefined,
    notes: line.notes ? String(line.notes).slice(0, 500) : undefined,
  };
}

export async function getRestaurantCart(): Promise<RestaurantCartState | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RestaurantCartState;
    if (!parsed?.restaurantId || !Array.isArray(parsed.lines)) return null;
    return {
      ...parsed,
      lines: parsed.lines.map(sanitizeLine).filter((l) => l.dailyMenuItemId > 0 && l.quantity > 0),
      fulfillment: parsed.fulfillment === "delivery" ? "delivery" : "pickup",
      specialInstructions: String(parsed.specialInstructions || ""),
      deliveryAddress: String(parsed.deliveryAddress || ""),
    };
  } catch {
    return null;
  }
}

export async function clearRestaurantCart(): Promise<void> {
  await enqueueWrite(async () => {
    await AsyncStorage.removeItem(KEY);
  });
}

/** True when adding for a different restaurant would replace the current cart. */
export async function cartConflictsWithRestaurant(restaurantId: number): Promise<boolean> {
  const existing = await getRestaurantCart();
  return Boolean(existing && existing.lines.length > 0 && existing.restaurantId !== restaurantId);
}

export async function upsertCartLine(
  restaurant: { id: number; name: string },
  line: RestaurantCartLine,
  operation: "set" | "add" = "set",
): Promise<RestaurantCartState> {
  return enqueueWrite(async () => {
    const existing = await getRestaurantCart();
    const clean = sanitizeLine(line);
    if (!clean.dailyMenuItemId) {
      throw new Error("Invalid dish");
    }

    const base: RestaurantCartState =
      existing && existing.restaurantId === restaurant.id
        ? existing
        : {
            restaurantId: restaurant.id,
            restaurantName: restaurant.name,
            lines: [],
            fulfillment: "pickup",
            specialInstructions: "",
            deliveryAddress: "",
            updatedAt: new Date().toISOString(),
          };

    const optionKey = (ids?: number[]) => (ids || []).slice().sort((a, b) => a - b).join(",");
    const idx = base.lines.findIndex(
      (l) =>
        l.dailyMenuItemId === clean.dailyMenuItemId
        && l.mode === clean.mode
        && (l.notes?.trim() || "") === (clean.notes?.trim() || "")
        && optionKey(l.optionIds) === optionKey(clean.optionIds),
    );
    const lines = [...base.lines];
    if (clean.quantity <= 0) {
      if (idx >= 0) lines.splice(idx, 1);
    } else if (idx >= 0) {
      const quantity = operation === "add" ? sanitizeQuantity(lines[idx].quantity + clean.quantity) : clean.quantity;
      lines[idx] = { ...lines[idx], ...clean, quantity };
    } else {
      lines.push(clean);
    }

    const next: RestaurantCartState = {
      ...base,
      restaurantName: restaurant.name,
      lines,
      updatedAt: nextVersion(base.updatedAt),
    };
    if (lines.length === 0) await AsyncStorage.removeItem(KEY);
    else await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
}

export async function setCartMeta(
  patch: Partial<Pick<RestaurantCartState, "fulfillment" | "specialInstructions" | "deliveryAddress">>,
): Promise<RestaurantCartState | null> {
  return enqueueWrite(async () => {
    const existing = await getRestaurantCart();
    if (!existing) return null;
    const next: RestaurantCartState = {
      ...existing,
      ...patch,
      specialInstructions:
        patch.specialInstructions !== undefined
          ? String(patch.specialInstructions).slice(0, 1000)
          : existing.specialInstructions,
      deliveryAddress:
        patch.deliveryAddress !== undefined
          ? String(patch.deliveryAddress).slice(0, 500)
          : existing.deliveryAddress,
      fulfillment:
        patch.fulfillment === "delivery" || patch.fulfillment === "pickup"
          ? patch.fulfillment
          : existing.fulfillment,
      updatedAt: nextVersion(existing.updatedAt),
    };
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  });
}

/** Orderable lines only — reservation/inquiry lines stay out of payable totals. */
export function orderableLines(cart: RestaurantCartState | null): RestaurantCartLine[] {
  return (cart?.lines ?? []).filter((l) => l.mode === "order" && l.quantity > 0);
}

export function cartTotals(cart: RestaurantCartState | null, deliveryFee = 0, freeDeliveryMin?: number | null) {
  if (!cart) return { itemCount: 0, subtotal: 0, deliveryFee: 0, total: 0, currency: "USD" };
  const lines = orderableLines(cart);
  const subtotal = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const waived = freeDeliveryMin != null && Number.isFinite(freeDeliveryMin)
    && Math.round(subtotal * 100) >= Math.round(freeDeliveryMin * 100);
  const fee = lines.length && !waived && cart.fulfillment === "delivery" ? Math.max(0, deliveryFee) : 0;
  const currency = lines[0]?.currency || cart.lines[0]?.currency || "USD";
  return {
    itemCount: lines.reduce((s, l) => s + l.quantity, 0),
    subtotal,
    deliveryFee: fee,
    total: subtotal + fee,
    currency,
  };
}

export async function getPendingCheckout(): Promise<PendingCheckoutRecovery | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingCheckoutRecovery;
    if (!parsed?.customerId || !parsed.cartVersion || !parsed.idempotencyKey || "clientSecret" in parsed) {
      await clearPendingCheckout();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function savePendingCheckout(data: PendingCheckoutRecovery): Promise<void> {
  await enqueueWrite(async () => {
    await AsyncStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(data));
  });
}

export async function clearPendingCheckout(): Promise<void> {
  await enqueueWrite(async () => {
    await AsyncStorage.removeItem(PENDING_ORDER_KEY);
  });
}

/** A late provider response can only settle its own pending checkout. */
export async function finishPaidCheckout(customerId: number, orderId: number): Promise<void> {
  await enqueueWrite(async () => {
    const raw = await AsyncStorage.getItem(PENDING_ORDER_KEY);
    if (!raw) return;
    const pending = JSON.parse(raw) as PendingCheckoutRecovery;
    if (pending.customerId !== customerId || pending.orderId !== orderId || !pending.cartVersion) return;
    const current = await getRestaurantCart();
    if (current?.restaurantId === pending.restaurantId && current.updatedAt === pending.cartVersion) {
      await AsyncStorage.removeItem(KEY);
    }
    await AsyncStorage.removeItem(PENDING_ORDER_KEY);
  });
}
