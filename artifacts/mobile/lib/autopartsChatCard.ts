/** Shared Flexa Auto Parts product-card payload for Market chat. */

export const AUTOPARTS_CARD_KIND = "autoparts_product_card" as const;
export const AUTOPARTS_CARD_MESSAGE_TYPE = "autoparts_card" as const;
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

export function parseAutopartsCard(
  content: string | null | undefined,
): AutopartsProductCardPayload | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const data = JSON.parse(trimmed) as Partial<AutopartsProductCardPayload>;
    if (data?.kind !== AUTOPARTS_CARD_KIND) return null;
    const listingId = Number(data.listingId);
    if (!Number.isFinite(listingId) || listingId <= 0) return null;
    return {
      v: 1,
      kind: AUTOPARTS_CARD_KIND,
      listingId,
      storeId: Number(data.storeId) || 0,
      title: String(data.title || "Auto part").slice(0, 160),
      image: data.image ? String(data.image) : null,
      price: Number(data.price) || 0,
      currency: String(data.currency || "USD"),
      brand: data.brand ? String(data.brand) : null,
      oem: data.oem ? String(data.oem) : null,
      condition: data.condition ? String(data.condition) : null,
      storeName: data.storeName ? String(data.storeName) : null,
    };
  } catch {
    return null;
  }
}
