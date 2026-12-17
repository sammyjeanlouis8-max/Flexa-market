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

/**
 * Normalize storage / relative paths for <video src>.
 * Prefer the Range-capable `/api/storage/video-stream` proxy for Wasabi keys so
 * mobile Safari / WebView actually decode frames (wasabi-image alone can stick
 * on the poster with a decorative Play control).
 */
export function toPlayableProductVideoUrl(raw: string | null | undefined): string | null {
  if (!isValidProductVideoUrl(raw)) return null;
  const value = raw!.trim();

  const rewriteWasabiImage = (href: string): string | null => {
    try {
      const base =
        typeof window !== "undefined" && window.location?.origin
          ? window.location.origin
          : "https://flexamarket.com";
      const u = new URL(href, base);
      const key = u.searchParams.get("key");
      const isWasabiImage = /\/api\/storage\/wasabi-image\/?$/i.test(u.pathname);
      const looksVideo =
        !!key &&
        (/\/videos\//i.test(key) || /\.(mp4|mov|m4v|webm|quicktime)(\?|$)/i.test(key));
      if (isWasabiImage && looksVideo && key) {
        const asset = u.searchParams.get("asset");
        let out = `/api/storage/video-stream?key=${encodeURIComponent(key)}`;
        if (asset) out += `&asset=${encodeURIComponent(asset)}`;
        return out;
      }
    } catch {
      /* keep original */
    }
    return null;
  };

  if (/^https?:\/\//i.test(value)) {
    return rewriteWasabiImage(value) ?? value;
  }
  if (value.startsWith("/api/")) {
    return rewriteWasabiImage(value) ?? value;
  }
  if (value.startsWith("/") && !value.startsWith("/objects/")) {
    return rewriteWasabiImage(value) ?? value;
  }
  const trimmed = value.startsWith("/objects/") ? value.slice("/objects/".length) : value;
  return `/api/storage/objects/${trimmed}`;
}
