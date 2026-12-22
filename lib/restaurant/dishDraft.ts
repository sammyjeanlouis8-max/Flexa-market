// Partition by verified owner, restaurant, and exact server version. Never persist
// tokens, binary picker data or a payment/order reference with a draft.
export function dishDraftKey(
  owner: number,
  restaurant: number,
  dish?: { id: number; updatedAt?: string } | null,
) {
  return ["flexa-dish-v1", owner, restaurant, dish?.id ?? "new"].join(":");
}
export type DishDraft = {
  name: string;
  description: string;
  ingredients: string;
  allergens: string;
  price: string;
  currency: string;
  prep: string;
  photos: string[];
  category: string;
  attributes: Record<string, unknown>;
  publish: boolean;
};
export function encodeDraft(fields: DishDraft, revision?: string) {
  return JSON.stringify({ savedAt: Date.now(), revision, fields });
}
export function decodeDraft(
  raw: string | null,
  revision?: string,
): DishDraft | null {
  if (!raw) return null;
  try {
    const { savedAt, revision: source, fields } = JSON.parse(raw);
    if (
      source !== revision ||
      !Number.isFinite(savedAt) ||
      Date.now() - savedAt > 7 * 86400000
    )
      return null;
    if (
      !fields ||
      typeof fields.publish !== "boolean" ||
      !fields.attributes ||
      typeof fields.attributes !== "object" ||
      Array.isArray(fields.attributes)
    )
      return null;
    if (
      ![
        "name",
        "description",
        "ingredients",
        "allergens",
        "price",
        "currency",
        "prep",
        "category",
      ].every((k) => typeof fields[k] === "string")
    )
      return null;
    if (
      !Array.isArray(fields.photos) ||
      fields.photos.length > 8 ||
      !fields.photos.every(
        (p: unknown) =>
          typeof p === "string" && /^(https?:\/\/|\/api\/storage\/)/i.test(p),
      )
    )
      return null;
    return fields;
  } catch {
    return null;
  }
}
