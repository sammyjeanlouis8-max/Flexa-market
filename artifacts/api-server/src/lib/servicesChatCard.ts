/** Server-side Flexa Services offering card payload (mirrors marketplace helper). */

export const SERVICES_CARD_KIND = "services_offering_card" as const;
export const SERVICES_CARD_MESSAGE_TYPE = "services_card" as const;
export const SERVICES_INBOX_LABEL = "From Flexa Services" as const;

export type ServicesOfferingCardPayload = {
  v: 1;
  kind: typeof SERVICES_CARD_KIND;
  businessId: number;
  offeringId: number | null;
  title: string;
  image: string | null;
  businessName: string;
  /** Major units when a fixed/hourly price exists; null for quote-only. */
  price: number | null;
  currency: string | null;
  priceType: string | null;
  serviceLocation: string | null;
};

export function servicesCardClientMessageId(businessId: number, offeringId: number | null): string {
  return offeringId != null
    ? `services-card-${businessId}-${offeringId}`
    : `services-card-${businessId}`;
}

export function buildServicesCardPayload(input: {
  businessId: number;
  offeringId?: number | null;
  title: string;
  image?: string | null;
  businessName: string;
  price?: number | null;
  currency?: string | null;
  priceType?: string | null;
  serviceLocation?: string | null;
}): ServicesOfferingCardPayload {
  const price =
    input.price == null || !Number.isFinite(Number(input.price))
      ? null
      : Number(input.price);
  return {
    v: 1,
    kind: SERVICES_CARD_KIND,
    businessId: input.businessId,
    offeringId: input.offeringId != null && Number.isFinite(input.offeringId)
      ? Number(input.offeringId)
      : null,
    title: String(input.title || "Service").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    businessName: String(input.businessName || "Professional").slice(0, 120),
    price,
    currency: input.currency ? String(input.currency).slice(0, 8) : null,
    priceType: input.priceType ? String(input.priceType).slice(0, 40) : null,
    serviceLocation: input.serviceLocation
      ? String(input.serviceLocation).slice(0, 40)
      : null,
  };
}

export function serializeServicesCard(payload: ServicesOfferingCardPayload): string {
  return JSON.stringify(payload);
}

export function servicesCardPreview(payload: ServicesOfferingCardPayload): string {
  return `🔧 ${payload.title}`;
}
