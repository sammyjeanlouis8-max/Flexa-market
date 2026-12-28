/**
 * Per-restaurant cart (never mixes unrelated restaurants).
 * Persisted in sessionStorage for the browser session only.
 */

export type RestaurantCartLine = {
  dailyMenuItemId: number;
  name: string;
  price: number;
  currency: string;
  quantity: number;
  photo?: string | null;
  availableFrom?: string;
  availableUntil?: string;
  notes?: string;
  /** Selected dish option ids (sizes / toppings / extras). */
  optionIds?: number[];
  optionLabels?: string[];
  /** order = available now; reserve = tomorrow / advance reservation */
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

const KEY = "flexa_restaurant_cart_v1";

function readRaw(): RestaurantCartState | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw) as RestaurantCartState;
  } catch {
    return null;
  }
}

function writeRaw(cart: RestaurantCartState | null) {
  try {
    if (!cart || cart.lines.length === 0) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(cart));
  } catch {
    /* ignore quota */
  }
}

export function getRestaurantCart(): RestaurantCartState | null {
  return readRaw();
}

export function clearRestaurantCart() {
  writeRaw(null);
}

/** True when adding for a different restaurant would replace the current cart. */
export function cartConflictsWithRestaurant(restaurantId: number): boolean {
  const existing = readRaw();
  return Boolean(existing && existing.lines.length > 0 && existing.restaurantId !== restaurantId);
}

const MAX_LINE_QUANTITY = 99;

function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) return 0;
  return Math.max(0, Math.min(MAX_LINE_QUANTITY, Math.floor(quantity)));
}

export function upsertCartLine(
  restaurant: { id: number; name: string },
  line: RestaurantCartLine,
  opts?: { replaceQuantity?: boolean },
): RestaurantCartState {
  const existing = readRaw();
  if (existing && existing.lines.length > 0 && existing.restaurantId !== restaurant.id) {
    throw new Error("CART_RESTAURANT_CONFLICT");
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
      l.dailyMenuItemId === line.dailyMenuItemId
      && l.mode === line.mode
      && optionKey(l.optionIds) === optionKey(line.optionIds),
  );
  const lines = [...base.lines];
  const incomingQty = clampQuantity(line.quantity);
  if (incomingQty <= 0) {
    if (idx >= 0) lines.splice(idx, 1);
  } else if (idx >= 0) {
    const nextQty = opts?.replaceQuantity
      ? incomingQty
      : clampQuantity(lines[idx].quantity + incomingQty);
    lines[idx] = { ...lines[idx], ...line, quantity: nextQty };
  } else {
    lines.push({ ...line, quantity: incomingQty });
  }

  const next: RestaurantCartState = {
    ...base,
    restaurantName: restaurant.name,
    lines,
    updatedAt: new Date().toISOString(),
  };
  writeRaw(next);
  return next;
}

export function setCartMeta(
  patch: Partial<Pick<RestaurantCartState, "fulfillment" | "specialInstructions" | "deliveryAddress">>,
): RestaurantCartState | null {
  const existing = readRaw();
  if (!existing) return null;
  const next = { ...existing, ...patch, updatedAt: new Date().toISOString() };
  writeRaw(next);
  return next;
}

export function cartTotals(
  cart: RestaurantCartState | null,
  deliveryFee = 0,
  opts?: {
    freeDeliveryMin?: number | null;
    feeMode?: string;
    feePerKm?: number;
    distanceKm?: number | null;
    deliveryMethod?: "pickup" | "merchant" | "flexa";
  },
) {
  if (!cart) return { itemCount: 0, subtotal: 0, deliveryFee: 0, total: 0, currency: "USD" };
  const subtotal = cart.lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const method = opts?.deliveryMethod
    || (cart.fulfillment === "delivery" ? "merchant" : "pickup");
  let fee = 0;
  if (method !== "pickup" && cart.fulfillment === "delivery") {
    fee = Math.max(0, Number(deliveryFee) || 0);
    if (String(opts?.feeMode || "").toLowerCase() === "distance") {
      fee += Math.max(0, Number(opts?.feePerKm) || 0) * Math.max(0, Number(opts?.distanceKm) || 0);
    }
    if (
      opts?.freeDeliveryMin != null
      && Number.isFinite(opts.freeDeliveryMin)
      && subtotal >= Number(opts.freeDeliveryMin)
    ) {
      fee = 0;
    }
  }
  const currency = cart.lines[0]?.currency || "USD";
  return {
    itemCount: cart.lines.reduce((s, l) => s + l.quantity, 0),
    subtotal,
    deliveryFee: fee,
    total: subtotal + fee,
    currency,
  };
}
