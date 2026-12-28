/** Shared Flexa Restaurant dish/restaurant card payload for native chat. */

export const RESTAURANT_CARD_KIND = "restaurant_product_card" as const;
export const RESTAURANT_CARD_MESSAGE_TYPE = "restaurant_card" as const;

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
    const dishIdRaw = data.dishId != null ? Number(data.dishId) : null;
    return {
      v: 1,
      kind: RESTAURANT_CARD_KIND,
      restaurantId,
      dishId: dishIdRaw != null && Number.isFinite(dishIdRaw) && dishIdRaw > 0 ? dishIdRaw : null,
      title: String(data.title || "Restaurant").slice(0, 160),
      image: data.image ? String(data.image) : null,
      price: Number(data.price) || 0,
      currency: String(data.currency || "USD"),
      restaurantName: data.restaurantName ? String(data.restaurantName) : null,
      city: data.city ? String(data.city) : null,
    };
  } catch {
    return null;
  }
}

export function serializeRestaurantCard(payload: RestaurantProductCardPayload): string {
  return JSON.stringify({
    v: 1,
    kind: RESTAURANT_CARD_KIND,
    restaurantId: payload.restaurantId,
    dishId: payload.dishId,
    title: payload.title,
    image: payload.image,
    price: payload.price,
    currency: payload.currency,
    restaurantName: payload.restaurantName,
    city: payload.city,
  });
}
