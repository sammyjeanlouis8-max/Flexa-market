/** Server-side Flexa Market listing card payload (mirrors mobile/marketplace helpers). */

export const MARKET_CARD_KIND = "market_listing_card" as const;
export const MARKET_CARD_MESSAGE_TYPE = "market_card" as const;
export const MARKET_SOURCE_LABEL_EN = "From Flexa Market" as const;

export type MarketListingCardPayload = {
  v: 1;
  kind: typeof MARKET_CARD_KIND;
  listingId: number;
  title: string;
  image: string | null;
  price: number;
  currency: string;
  condition: string | null;
  city: string | null;
  sellerName: string | null;
};

export function marketCardClientMessageId(listingId: number): string {
  return `market-card-${listingId}`;
}

export function buildMarketCardPayload(input: {
  listingId: number;
  title: string;
  image?: string | null;
  price: number;
  currency?: string | null;
  condition?: string | null;
  city?: string | null;
  sellerName?: string | null;
}): MarketListingCardPayload {
  return {
    v: 1,
    kind: MARKET_CARD_KIND,
    listingId: input.listingId,
    title: String(input.title || "Listing").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    price: Number(input.price) || 0,
    currency: String(input.currency || "USD").slice(0, 8),
    condition: input.condition ? String(input.condition).slice(0, 40) : null,
    city: input.city ? String(input.city).slice(0, 80) : null,
    sellerName: input.sellerName ? String(input.sellerName).slice(0, 120) : null,
  };
}

export function serializeMarketCard(payload: MarketListingCardPayload): string {
  return JSON.stringify(payload);
}

export function marketCardPreview(payload: MarketListingCardPayload): string {
  const price =
    payload.price > 0
      ? ` · ${payload.currency} ${payload.price.toFixed(2)}`
      : "";
  return `${MARKET_SOURCE_LABEL_EN} · ${payload.title}${price}`;
}
