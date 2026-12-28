/** Server-side Flexa Auto Parts product card payload for Market chat. */

export const AUTOPARTS_CARD_KIND = "autoparts_product_card" as const;
export const AUTOPARTS_CARD_MESSAGE_TYPE = "autoparts_card" as const;

/** Canonical English source label — clients may translate for display. */
export const AUTOPARTS_SOURCE_LABEL_EN = "From Auto Parts" as const;

export type AutopartsProductCardPayload = {
  v: 1;
  kind: typeof AUTOPARTS_CARD_KIND;
  listingId: number;
  storeId: number;
  title: string;
  image: string | null;
  price: number;
  currency: string;
  brand: string | null;
  oem: string | null;
  condition: string | null;
  storeName: string | null;
};

export function autopartsCardClientMessageId(listingId: number): string {
  return `autoparts-card-${listingId}`;
}

export function buildAutopartsCardPayload(input: {
  listingId: number;
  storeId: number;
  title: string;
  image?: string | null;
  price: number;
  currency?: string | null;
  brand?: string | null;
  oem?: string | null;
  condition?: string | null;
  storeName?: string | null;
}): AutopartsProductCardPayload {
  return {
    v: 1,
    kind: AUTOPARTS_CARD_KIND,
    listingId: Number(input.listingId),
    storeId: Number(input.storeId),
    title: String(input.title || "Auto part").slice(0, 160),
    image: input.image ? String(input.image).slice(0, 500) : null,
    price: Number(input.price) || 0,
    currency: String(input.currency || "USD").slice(0, 8),
    brand: input.brand ? String(input.brand).slice(0, 80) : null,
    oem: input.oem ? String(input.oem).slice(0, 80) : null,
    condition: input.condition ? String(input.condition).slice(0, 40) : null,
    storeName: input.storeName ? String(input.storeName).slice(0, 120) : null,
  };
}

export function serializeAutopartsCard(payload: AutopartsProductCardPayload): string {
  return JSON.stringify(payload);
}

export function autopartsCardPreview(payload: AutopartsProductCardPayload): string {
  return `🔧 ${payload.title}`;
}

export function autopartsSourceLabel(lang?: string | null): string {
  const l = String(lang || "en").toLowerCase().slice(0, 2);
  if (l === "fr") return "Depuis Auto Parts";
  if (l === "ht") return "Soti nan Auto Parts";
  if (l === "es") return "Desde Auto Parts";
  return AUTOPARTS_SOURCE_LABEL_EN;
}
