/**
 * Native listing image URL rules — keep in sync with
 * artifacts/api-server/src/lib/listingMedia.ts
 */
import { resolveMediaUrl } from "./mediaUrl.ts";

const PLACEHOLDER_HOSTS = ["placehold.co", "via.placeholder.com"];

/** True when a URL/path can actually render as a product photo. */
export function isDisplayableListingImageUrl(url: unknown): boolean {
  if (typeof url !== "string") return false;
  const image = url.trim();
  if (!image) return false;
  const lower = image.toLowerCase();
  if (PLACEHOLDER_HOSTS.some((host) => lower.includes(host))) return false;

  if (/^https?:\/\//i.test(image)) {
    try {
      const parsed = new URL(image);
      return Boolean(parsed.hostname) && parsed.pathname.replace(/\/+$/, "").length > 0;
    } catch {
      return false;
    }
  }

  const storageKey = image.match(/^\/api\/storage\/objects\/(.+)$/i)?.[1]
    ?? image.match(/^\/objects\/(.+)$/i)?.[1]
    ?? null;
  if (storageKey != null) {
    return storageKey.replace(/^\/+/, "").trim().length > 0;
  }

  // Wasabi image proxy: /api/storage/wasabi-image?key=<object-key>
  const wasabiMatch = image.match(/^\/api\/storage\/wasabi-image\?([^#]*)$/i);
  if (wasabiMatch) {
    try {
      const key = new URLSearchParams(wasabiMatch[1]).get("key");
      return Boolean(key && key.replace(/^\/+/, "").trim().length > 0);
    } catch {
      return false;
    }
  }

  return false;
}

/** Absolutize relative Wasabi / storage paths for native Image. */
export function resolveListingImageUrl(url: unknown): string | undefined {
  if (!isDisplayableListingImageUrl(url)) return undefined;
  return resolveMediaUrl(String(url).trim());
}

export function cleanListingImageUrls(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const image of images) {
    const absolute = resolveListingImageUrl(image);
    if (!absolute) continue;
    if (seen.has(absolute)) continue;
    seen.add(absolute);
    out.push(absolute);
  }
  return out;
}

export function hasDisplayableListingImage(images: unknown): boolean {
  return cleanListingImageUrls(images).length > 0;
}
