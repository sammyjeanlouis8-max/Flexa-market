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
  reservationDate?: string;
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

export function cartLineKey(line: RestaurantCartLine) {
  return JSON.stringify([line.mode, line.dailyMenuItemId, line.reservationDate, line.availableFrom,
    (line.optionIds ?? []).slice().sort((a,b) => a-b), line.notes?.trim() || ""]);
}

export function reservationRequest(cart: RestaurantCartState, line: RestaurantCartLine) {
  return {
    dailyMenuItemId: line.dailyMenuItemId,
    quantity: line.quantity,
    reservationDate: line.reservationDate,
    reservationTime: line.availableFrom,
    fulfillment: cart.fulfillment,
    deliveryAddress: cart.fulfillment === "delivery" ? cart.deliveryAddress.trim() : undefined,
    optionIds: line.optionIds,
    notes: line.notes,
    specialInstructions: cart.specialInstructions,
  };
}

function nextVersion(previous: string): string {
  return new Date(Math.max(Date.now(), (Date.parse(previous) || 0) + 1)).toISOString();
}

/** Keep unsent lines available for retry. Never overwrite a newer cart. */
export function acknowledgeReservation(snapshot: RestaurantCartState, line: RestaurantCartLine) {
  const current = readRaw();
  if (!current || current.restaurantId !== snapshot.restaurantId || current.updatedAt !== snapshot.updatedAt
      || line.mode !== "reserve") return undefined;
  const index = current.lines.findIndex(l => cartLineKey(l) === cartLineKey(line) && l.quantity === line.quantity);
  if (index < 0) return undefined;
  const lines = current.lines.filter((_, i) => i !== index);
  const next = lines.length ? { ...current, lines, updatedAt: nextVersion(current.updatedAt) } : null;
  writeRaw(next);
  return next;
}

export function upsertCartLine(
  restaurant: { id: number; name: string },
  line: RestaurantCartLine,
  operation: "set" | "add" = "set",
): RestaurantCartState {
  const existing = readRaw();
  if (existing && existing.restaurantId !== restaurant.id) {
    // Do not mix restaurants — replace cart with the new restaurant.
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

  const key = cartLineKey(line);
  const idx = base.lines.findIndex(l => cartLineKey(l) === key);
  const lines = [...base.lines];
  const quantity = Math.min(20, line.quantity + (operation==="add" && idx>=0 ? lines[idx].quantity : 0));
  if (line.quantity <= 0) {
    if (idx >= 0) lines.splice(idx, 1);
  } else if (idx >= 0) {
    lines[idx] = { ...lines[idx], ...line, quantity };
  } else {
    lines.push({...line,quantity});
  }

  const next: RestaurantCartState = {
    ...base,
    restaurantName: restaurant.name,
    lines,
    updatedAt: nextVersion(base.updatedAt),
  };
  writeRaw(next);
  return next;
}

export function setCartMeta(
  patch: Partial<Pick<RestaurantCartState, "fulfillment" | "specialInstructions" | "deliveryAddress">>,
): RestaurantCartState | null {
  const existing = readRaw();
  if (!existing) return null;
  const next = { ...existing, ...patch, updatedAt: nextVersion(existing.updatedAt) };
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
  // Basket count includes reservations so a reservation-only cart stays reachable.
  // Only immediate orders qualify for delivery discounts and Stripe payment.
  const payable = cart.lines.filter(line => line.mode === "order" && line.quantity > 0);
  const subtotal = payable.reduce((s, l) => s + l.price * l.quantity, 0);
  const method = opts?.deliveryMethod
    || (cart.fulfillment === "delivery" ? "merchant" : "pickup");
  let fee = 0;
  if (payable.length && method !== "pickup" && cart.fulfillment === "delivery") {
    fee = Math.max(0, Number(deliveryFee) || 0);
    if (String(opts?.feeMode || "").toLowerCase() === "distance") {
      fee += Math.max(0, Number(opts?.feePerKm) || 0) * Math.max(0, Number(opts?.distanceKm) || 0);
    }
    if (
      opts?.freeDeliveryMin != null
      && Number.isFinite(opts.freeDeliveryMin)
      && Math.round(subtotal * 100) >= Math.round(Number(opts.freeDeliveryMin) * 100)
    ) {
      fee = 0;
    }
  }
  const currency = payable[0]?.currency || cart.lines[0]?.currency || "USD";
  return {
    itemCount: cart.lines.reduce((s, l) => s + l.quantity, 0),
    subtotal,
    deliveryFee: fee,
    total: subtotal + fee,
    currency,
  };
}
