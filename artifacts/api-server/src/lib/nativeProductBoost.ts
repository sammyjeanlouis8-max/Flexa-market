/** Product photos always come from the seller's approved listing. */
export const IMAGE_DRAFT_METHOD = "iap_listing_photo";

type Product = {
  sellerId: number | null;
  country: string | null;
  moderationStatus: string;
  lifecycleStatus: string;
  status: string;
  isBoosted: boolean | null;
  boostExpiresAt: Date | null;
  images: string[];
};

export function productBoostPhoto(row: Product, seller: number, country: string | null): string | null {
  if (!country || row.country !== country || row.sellerId !== seller ||
      row.status !== "available" || row.moderationStatus !== "approved" ||
      row.lifecycleStatus !== "published" ||
      (row.isBoosted && row.boostExpiresAt && row.boostExpiresAt > new Date())) return null;
  return row.images[0]?.trim() || null;
}

export function isProductPhotoDraft(row: {
  paymentMethod: string; paymentStatus: string; campaignStatus: string | null;
  paymentRef: string | null; videoUrl: string | null; adFormat: string | null;
  plan: string; budget: number | null; durationDays: number | null;
}, plan: string, terms: { amountUsd: number; days: number }): boolean {
  return row.paymentMethod === IMAGE_DRAFT_METHOD && row.paymentStatus === "draft" &&
    row.campaignStatus === "draft" && row.paymentRef === null &&
    row.videoUrl === null && row.adFormat === "image" && row.plan === plan &&
    row.budget === terms.amountUsd && row.durationDays === terms.days;
}

// Same impression budget as the campaign spending report. A unique viewer
// requires at least one impression. The result is an upper bound, not a promise.
export const IMPRESSIONS_PER_USD = 200;

export function activeAudienceLimit(active: number, budget: number): number | null {
  if (!Number.isSafeInteger(active) || active < 10 || !Number.isFinite(budget) || budget <= 0) return null;
  return Math.min(active, Math.floor(budget * IMPRESSIONS_PER_USD)) || null;
}
