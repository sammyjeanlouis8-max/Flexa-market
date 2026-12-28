/** Client-side Flexa Digital Services gig card parser (mirrors api-server helper). */

export const DIGITAL_SERVICES_CARD_KIND = "digital_service_card" as const;
export const DIGITAL_SERVICES_CARD_MESSAGE_TYPE = "digital_services_card" as const;
export const DIGITAL_SERVICES_INBOX_LABEL = "From Flexa Services" as const;

export type DigitalServiceCardPayload = {
  v: 1;
  kind: typeof DIGITAL_SERVICES_CARD_KIND;
  listingId: number | null;
  sellerId: number;
  title: string;
  image: string | null;
  sellerName: string | null;
  price: number | null;
  currency: string | null;
};

export function parseDigitalServicesCard(
  content: string | null | undefined,
): DigitalServiceCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const data = JSON.parse(trimmed) as Partial<DigitalServiceCardPayload>;
    if (data?.kind !== DIGITAL_SERVICES_CARD_KIND) return null;
    const sellerId = Number(data.sellerId);
    if (!Number.isFinite(sellerId) || sellerId <= 0) return null;
    const listingRaw = data.listingId != null ? Number(data.listingId) : null;
    const price =
      data.price == null || !Number.isFinite(Number(data.price)) ? null : Number(data.price);
    return {
      v: 1,
      kind: DIGITAL_SERVICES_CARD_KIND,
      listingId:
        listingRaw != null && Number.isFinite(listingRaw) && listingRaw > 0 ? listingRaw : null,
      sellerId,
      title: String(data.title || "Digital service").slice(0, 160),
      image: data.image ? String(data.image).slice(0, 500) : null,
      sellerName: data.sellerName ? String(data.sellerName).slice(0, 120) : null,
      price,
      currency: data.currency ? String(data.currency).slice(0, 8) : null,
    };
  } catch {
    return null;
  }
}

export function formatDigitalServicesCardPrice(
  price: number,
  currency: string | null | undefined,
): string {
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

export function digitalServicesCardHref(card: DigitalServiceCardPayload): string {
  if (card.listingId != null && card.listingId > 0) {
    return `/services/digital/${card.listingId}`;
  }
  return `/services/provider/${card.sellerId}`;
}
