export const SERVICES_CARD_MESSAGE_TYPE = "services_card" as const;
export const SERVICES_INBOX_LABEL = "From Flexa Services" as const;

export type ServicesOfferingCardPayload = {
  v: 1;
  kind: string;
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
    if (data?.kind !== "services_offering_card") return null;
    if (!Number.isFinite(Number(data.businessId))) return null;
    return {
      v: 1,
      kind: "services_offering_card",
      businessId: Number(data.businessId),
      offeringId: data.offeringId != null && Number.isFinite(Number(data.offeringId))
        ? Number(data.offeringId)
        : null,
      title: String(data.title || "Service"),
      image: data.image ? String(data.image) : null,
      businessName: String(data.businessName || "Professional"),
      price: data.price == null || !Number.isFinite(Number(data.price)) ? null : Number(data.price),
      currency: data.currency ? String(data.currency) : null,
      priceType: data.priceType ? String(data.priceType) : null,
      serviceLocation: data.serviceLocation ? String(data.serviceLocation) : null,
    };
  } catch {
    return null;
  }
}
