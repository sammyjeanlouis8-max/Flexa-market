/** Server-side Flexa Digital Services gig card for Market chat. */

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

export function digitalServicesCardClientMessageId(
  sellerId: number,
  listingId: number | null,
): string {
  return listingId != null
    ? `digital-services-card-${sellerId}-${listingId}`
    : `digital-services-card-${sellerId}`;
}

export function buildDigitalServicesCardPayload(input: {
  sellerId: number;
  listingId?: number | null;
  title: string;
  image?: string | null;
  sellerName?: string | null;
  price?: number | null;
  currency?: string | null;
}): DigitalServiceCardPayload {
  const price =
    input.price == null || !Number.isFinite(Number(input.price))
      ? null
      : Number(input.price);
  return {
    v: 1,
    kind: DIGITAL_SERVICES_CARD_KIND,
    listingId:
      input.listingId != null && Number.isFinite(input.listingId) && Number(input.listingId) > 0
        ? Number(input.listingId)
        : null,
    sellerId: Number(input.sellerId),
    title: String(input.title || "Digital service").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    sellerName: input.sellerName ? String(input.sellerName).slice(0, 120) : null,
    price,
    currency: input.currency ? String(input.currency).slice(0, 8) : null,
  };
}

export function serializeDigitalServicesCard(payload: DigitalServiceCardPayload): string {
  return JSON.stringify(payload);
}

export function digitalServicesCardPreview(payload: DigitalServiceCardPayload): string {
  return `💻 ${payload.title}`;
}
