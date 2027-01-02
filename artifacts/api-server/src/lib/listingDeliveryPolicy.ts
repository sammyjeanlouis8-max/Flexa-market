/**
 * Listing policy only. Historical orders retain their fulfillment records.
 * New listings do not lock a delivery method: the seller chooses after seeing
 * the buyer's city and distance. null means fulfillment is still open.
 */
export function resolveListingDeliveryMethod(
  country: string | null | undefined,
  submitted: string | null | undefined,
  existing?: string | null,
): string | null {
  if (submitted && ["motorcycle", "car", "bus"].includes(submitted) && country !== "Haiti") {
    throw new Error("FM motorcycle, car and bus delivery is only available in Haiti.");
  }
  // Edits that omit the field keep the stored value so old orders stay stable.
  if (submitted === undefined) {
    if (existing && ["motorcycle", "car", "bus"].includes(existing) && country !== "Haiti") return null;
    return existing ?? null;
  }
  // Publishing no longer asks the seller to choose self-delivery vs company.
  return null;
}
