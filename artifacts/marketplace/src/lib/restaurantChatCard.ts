/** Shared Flexa Restaurant product-card payload for Market chat. */

export const RESTAURANT_CARD_KIND = "restaurant_product_card" as const;
export const RESTAURANT_CARD_MESSAGE_TYPE = "restaurant_card" as const;
export const RESTAURANT_SOURCE_LABEL = "From Flexa Restaurant" as const;

export type RestaurantProductCardPayload = {
  v: 1;
  kind: typeof RESTAURANT_CARD_KIND;
  restaurantId: number;
  dishId: number | null;
  title: string;
  image: string | null;
  price: number;
  currency: string;
  restaurantName: string | null;
  city: string | null;
};

export function restaurantCardClientMessageId(restaurantId: number): string {
  return `restaurant-card-${restaurantId}`;
}

export function parseRestaurantCard(
  content: string | null | undefined,
): RestaurantProductCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const data = JSON.parse(trimmed) as Partial<RestaurantProductCardPayload>;
    if (data?.kind !== RESTAURANT_CARD_KIND) return null;
    const restaurantId = Number(data.restaurantId);
    if (!Number.isFinite(restaurantId) || restaurantId <= 0) return null;
    const dishRaw = data.dishId != null ? Number(data.dishId) : null;
    return {
      v: 1,
      kind: RESTAURANT_CARD_KIND,
      restaurantId,
      dishId: dishRaw != null && Number.isFinite(dishRaw) && dishRaw > 0 ? dishRaw : null,
      title: String(data.title || "Restaurant").slice(0, 160),
      image: data.image ? String(data.image).slice(0, 500) : null,
      price: Math.max(0, Number(data.price) || 0),
      currency: String(data.currency || "USD").slice(0, 8),
      restaurantName: data.restaurantName ? String(data.restaurantName).slice(0, 120) : null,
      city: data.city ? String(data.city).slice(0, 80) : null,
    };
  } catch {
    return null;
  }
}

export function formatRestaurantCardPrice(price: number, currency: string): string {
  const cur = String(currency || "USD").toUpperCase();
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: cur,
      maximumFractionDigits: 2,
    }).format(price);
  } catch {
    return `${cur} ${price.toFixed(2)}`;
  }
}
