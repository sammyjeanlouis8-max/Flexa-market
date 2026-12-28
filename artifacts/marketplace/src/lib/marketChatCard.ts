/** Shared Flexa Market listing card payload for web chat. */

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

export function parseMarketCard(
  content: string | null | undefined,
): MarketListingCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const data = JSON.parse(trimmed) as Partial<MarketListingCardPayload>;
    if (data?.kind !== MARKET_CARD_KIND) return null;
    const listingId = Number(data.listingId);
    if (!Number.isFinite(listingId) || listingId <= 0) return null;
    return {
      v: 1,
      kind: MARKET_CARD_KIND,
      listingId,
      title: String(data.title || "Listing").slice(0, 160),
      image: data.image ? String(data.image) : null,
      price: Number(data.price) || 0,
      currency: String(data.currency || "USD"),
      condition: data.condition ? String(data.condition) : null,
      city: data.city ? String(data.city) : null,
      sellerName: data.sellerName ? String(data.sellerName) : null,
    };
  } catch {
    return null;
  }
}

export function formatMarketCardPrice(price: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 2,
    }).format(price);
  } catch {
    return `${currency || "USD"} ${price.toFixed(2)}`;
  }
}
