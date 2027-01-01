import sharp from "sharp";
import { getWasabiObject } from "./s3";

const limit = 20 * 1024 * 1024;
const proxy = "/api/storage/wasabi-image";

function photoKey(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const url = new URL(value, "https://flexamarket.com");
  if (url.pathname !== proxy || url.protocol !== "https:") return null;
  const key = url.searchParams.get("key");
  return key && /^uploads\/(?:images\/(?:[1-9]\d*\/)?)?[a-f0-9-]{36}\.[a-z0-9]+$/i.test(key) ? key : null;
}

// Existing approved listings may still reference their original Cloudinary photos.
// Never accept a new Cloudinary URL from a client, perform a remote URL fetch, or
// treat a different Cloudinary account/folder as our historical listing storage.
function isLegacyCloudinaryListingPhoto(value: string): boolean {
  try {
    const url = new URL(value);
    const cloud = process.env.CLOUDINARY_CLOUD_NAME ?? "dvkbgodbk";
    const prefix = `/${cloud}/image/upload/`;
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com" &&
      !url.port && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname.startsWith(prefix) &&
      /^v\d+\/flexa-market\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:jpe?g|png|webp|gif|heif|heic|avif)$/i.test(url.pathname.slice(prefix.length));
  } catch {
    return false;
  }
}

// Only read server-generated keys. Never fetch a client URL or persist its host.
export async function verifiedListingPhotos(
  input: unknown, sellerId: number, existing: string[] = [],
  options: { allowRetainedLegacyCloudinary?: boolean } = {},
): Promise<string[] | null> {
  if (!Array.isArray(input) || input.length < 1 || input.length > 5) return null;
  try {
    const prior = new Set(existing.map(value => {
      try { return photoKey(value); } catch { return null; }
    }));
    const existingUrls = new Set(existing);
    const refs = input.map(value => {
      if (options.allowRetainedLegacyCloudinary && typeof value === "string" &&
          existingUrls.has(value) && isLegacyCloudinaryListingPhoto(value)) {
        return { kind: "retained" as const, key: value };
      }
      const key = photoKey(value);
      return key ? { kind: "wasabi" as const, key } : null;
    });
    if (refs.some(ref => !ref) || new Set(refs.map(ref => ref?.key)).size !== refs.length) return null;
    const result: string[] = [];
    for (const ref of refs) {
      if (!ref) return null;
      const { key } = ref;
      if (ref.kind === "retained") {
        result.push(key);
        continue;
      }
      const legacy = key.split("/").length <= 3 && prior.has(key);
      if (!legacy && !key.startsWith(`uploads/images/${sellerId}/`)) return null;
      // Bound the read even if the object is oversized. Decode sequentially.
      const object = await getWasabiObject(key, `bytes=0-${limit}`);
      if (!object.Body) return null;
      const bytes = await object.Body.transformToByteArray();
      if (!bytes.length || bytes.length > limit || bytes.length !== object.ContentLength) return null;
      const image = sharp(bytes, { limitInputPixels: 60_000_000, failOn: "warning" });
      const meta = await image.metadata();
      if (!["jpeg", "png", "webp", "gif", "heif"].includes(meta.format) ||
          !meta.width || !meta.height || meta.width < 2 || meta.height < 2) return null;
      await image.resize(512, 512, { fit: "inside" }).jpeg().toBuffer();
      result.push(proxy + "?key=" + encodeURIComponent(key));
    }
    return result;
  } catch {
    // Missing object, unavailable storage and corrupt images all block publication.
    return null;
  }
}
