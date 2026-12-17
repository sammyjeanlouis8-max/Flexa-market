/** Shared video URL validation for Today's Deals boosted cards. */
export function isValidProductVideoUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string") return false;
  const u = url.trim();
  if (!u) return false;
  if (u.startsWith("http://") || u.startsWith("https://")) return true;
  if (u.startsWith("/api/") || u.startsWith("/objects/") || u.startsWith("/api/storage/")) return true;
  return false;
}

export function resolveValidProductVideoUrl(listing: {
  boostVideoUrl?: string | null;
  listingVideoUrl?: string | null;
}): string | null {
  if (isValidProductVideoUrl(listing.boostVideoUrl)) return listing.boostVideoUrl!.trim();
  if (isValidProductVideoUrl(listing.listingVideoUrl)) return listing.listingVideoUrl!.trim();
  return null;
}

/**
 * Home / shop grid product video — seller-uploaded listing video only.
 * Boost promo clips stay on the Boost / Videos feed (not mixed into product tiles).
 */
export function resolveListingProductVideoUrl(listing: {
  listingVideoUrl?: string | null;
}): string | null {
  if (isValidProductVideoUrl(listing.listingVideoUrl)) return listing.listingVideoUrl!.trim();
  return null;
}

/** Normalize storage / relative paths for <video src>. */
export function toPlayableProductVideoUrl(raw: string | null | undefined): string | null {
  if (!isValidProductVideoUrl(raw)) return null;
  const value = raw!.trim();
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("/api/")) return value;
  if (value.startsWith("/") && !value.startsWith("/objects/")) return value;
  const trimmed = value.startsWith("/objects/") ? value.slice("/objects/".length) : value;
  return `/api/storage/objects/${trimmed}`;
}
