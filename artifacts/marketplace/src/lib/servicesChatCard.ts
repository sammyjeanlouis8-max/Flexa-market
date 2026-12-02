/** Client-side Flexa Services offering card parser (mirrors api-server helper). */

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
  price: number | null;
  currency: string | null;
  priceType: string | null;
  serviceLocation: string | null;
};

export function parseServicesCard(raw: string | null | undefined): ServicesOfferingCardPayload | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ServicesOfferingCardPayload>;
    if (data?.kind !== SERVICES_CARD_KIND && data?.kind !== "services_offering_card") {
      // Legacy marker fallback: From Flexa Services · Name [services:id]
      return null;
    }
    if (!Number.isFinite(Number(data.businessId))) return null;
    return {
      v: 1,
      kind: SERVICES_CARD_KIND,
      businessId: Number(data.businessId),
      offeringId: data.offeringId != null && Number.isFinite(Number(data.offeringId))
        ? Number(data.offeringId)
        : null,
      title: String(data.title || "Service").slice(0, 160),
      image: data.image ? String(data.image) : null,
      businessName: String(data.businessName || "Professional").slice(0, 120),
      price: data.price == null || !Number.isFinite(Number(data.price)) ? null : Number(data.price),
      currency: data.currency ? String(data.currency) : null,
      priceType: data.priceType ? String(data.priceType) : null,
      serviceLocation: data.serviceLocation ? String(data.serviceLocation) : null,
    };
  } catch {
    return null;
  }
}
