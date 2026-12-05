import { getApiBase } from "./api";

/**
 * Resolve listing/media paths to absolute https URLs for native Image.
 * - Relative Wasabi proxy paths → absolute against API origin
 * - Cloudinary .avif → f_jpg (AVIF often fails to decode on RN Image / older iOS)
 */
export function resolveMediaUrl(uri?: string | null): string | undefined {
  if (!uri) return undefined;
  let out = uri.trim();
  if (!out) return undefined;

  if (out.startsWith("data:")) return out;

  const origin = getApiBase().replace(/\/api\/?$/, "");

  if (out.startsWith("/")) {
    out = `${origin}${out}`;
  } else if (!/^https?:\/\//i.test(out)) {
    out = `${origin}/${out}`;
  }

  // Prefer JPEG for Cloudinary AVIF (blank image risk on native)
  if (/res\.cloudinary\.com\/[^/]+\/image\/upload\//i.test(out)) {
    if (/\.avif(\?|$)/i.test(out) && !/\/f_jpg\//i.test(out) && !/\/f_png\//i.test(out)) {
      out = out.replace(/\/image\/upload\//i, "/image/upload/f_jpg/");
      out = out.replace(/\.avif(\?|$)/i, ".jpg$1");
    }
  }

  return out;
}
