/** Server-side Flexa Restaurant chat card payload (mirrors mobile helper). */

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

export function restaurantCardClientMessageId(restaurantId: number): string {
  return `restaurant-card-${restaurantId}`;
}

export function buildRestaurantCardPayload(input: {
  restaurantId: number;
  title: string;
  image?: string | null;
  price?: number;
  currency?: string | null;
  restaurantName?: string | null;
  city?: string | null;
  dishId?: number | null;
}): RestaurantProductCardPayload {
  return {
    v: 1,
    kind: RESTAURANT_CARD_KIND,
    restaurantId: input.restaurantId,
    dishId: input.dishId != null && Number(input.dishId) > 0 ? Number(input.dishId) : null,
    title: String(input.title || "Restaurant").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    price: Number(input.price) || 0,
    currency: String(input.currency || "USD").slice(0, 8),
    restaurantName: input.restaurantName ? String(input.restaurantName).slice(0, 120) : null,
    city: input.city ? String(input.city).slice(0, 80) : null,
  };
}

export function serializeRestaurantCard(payload: RestaurantProductCardPayload): string {
  return JSON.stringify(payload);
}

export function restaurantCardPreview(payload: RestaurantProductCardPayload): string {
  return `From Flexa Restaurant · ${payload.title}`;
}
