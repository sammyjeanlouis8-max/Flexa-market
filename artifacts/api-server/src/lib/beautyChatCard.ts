/** Durable Séduire Beauty service reference card for Market chat. */

export const BEAUTY_CARD_KIND = "beauty_service_card" as const;
export const BEAUTY_CARD_MESSAGE_TYPE = "beauty_card" as const;
export const BEAUTY_SOURCE_LABEL = "From Séduire Beauty" as const;

export type BeautyServiceCardPayload = {
  v: 1;
  kind: typeof BEAUTY_CARD_KIND;
  serviceId: number;
  businessId: number;
  title: string;
  image: string | null;
  businessName: string;
  professionalName: string | null;
  priceMinor: number;
  currency: string;
  durationMinutes: number;
};

export function beautyCardClientMessageId(serviceId: number): string {
  return `beauty-card-${serviceId}`;
}

export function buildBeautyCardPayload(input: {
  serviceId: number;
  businessId: number;
  title: string;
  image?: string | null;
  businessName: string;
  professionalName?: string | null;
  priceMinor: number;
  currency?: string | null;
  durationMinutes: number;
}): BeautyServiceCardPayload {
  return {
    v: 1,
    kind: BEAUTY_CARD_KIND,
    serviceId: Number(input.serviceId),
    businessId: Number(input.businessId),
    title: String(input.title || "Beauty service").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    businessName: String(input.businessName || "Séduire Beauty").slice(0, 160),
    professionalName: input.professionalName ? String(input.professionalName).slice(0, 120) : null,
    priceMinor: Math.max(0, Math.floor(Number(input.priceMinor) || 0)),
    currency: String(input.currency || "USD").slice(0, 8),
    durationMinutes: Math.max(1, Math.floor(Number(input.durationMinutes) || 30)),
  };
}

export function serializeBeautyCard(payload: BeautyServiceCardPayload): string {
  return JSON.stringify(payload);
}

export function parseBeautyCard(content: string | null | undefined): BeautyServiceCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) {
    const m = trimmed.match(/\[beauty-service:(\d+)\]/);
    if (!m) return null;
    const serviceId = Number(m[1]);
    if (!Number.isFinite(serviceId) || serviceId <= 0) return null;
    return {
      v: 1,
      kind: BEAUTY_CARD_KIND,
      serviceId,
      businessId: 0,
      title: "Beauty service",
      image: null,
      businessName: "Séduire Beauty",
      professionalName: null,
      priceMinor: 0,
      currency: "USD",
      durationMinutes: 30,
    };
  }
  try {
    const data = JSON.parse(trimmed) as Partial<BeautyServiceCardPayload>;
    if (data?.kind !== BEAUTY_CARD_KIND) return null;
    const serviceId = Number(data.serviceId);
    const businessId = Number(data.businessId);
    if (!Number.isFinite(serviceId) || serviceId <= 0) return null;
    return {
      v: 1,
      kind: BEAUTY_CARD_KIND,
      serviceId,
      businessId: Number.isFinite(businessId) ? businessId : 0,
      title: String(data.title || "Beauty service").slice(0, 160),
      image: data.image ? String(data.image) : null,
      businessName: String(data.businessName || "Séduire Beauty").slice(0, 160),
      professionalName: data.professionalName ? String(data.professionalName) : null,
      priceMinor: Math.max(0, Math.floor(Number(data.priceMinor) || 0)),
      currency: String(data.currency || "USD"),
      durationMinutes: Math.max(1, Math.floor(Number(data.durationMinutes) || 30)),
    };
  } catch {
    return null;
  }
}

export function beautyCardPreview(payload: BeautyServiceCardPayload): string {
  return `💅 ${payload.title}`;
}
