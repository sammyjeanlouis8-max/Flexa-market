import { getBaseUrl as getApiBase } from "./apiBase.ts";

/**
 * Resolve listing/media paths to absolute https URLs for native Image.
 * - Relative Wasabi proxy paths → absolute against API origin
 * - Cloudinary .avif → f_jpg (AVIF often fails to decode on RN Image / older iOS)
 */
export function resolveMediaUrl(uri?: string | null): string | undefined {
  if (!uri) return undefined;
  let out = uri.trim();
  if (!out) return undefined;

  if (/^(?:data:|file:|content:|ph:)/i.test(out)) return out;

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

function apiOrigin(): string {
  return getApiBase().replace(/\/api\/?$/, "");
}

/** Extract storage object key from a Wasabi proxy / video-stream URL. */
export function extractStorageKey(uri?: string | null): string | null {
  const resolved = resolveMediaUrl(uri);
  if (!resolved) return null;
  try {
    const u = new URL(resolved);
    const key = u.searchParams.get("key");
    return key && key.trim() ? key : null;
  } catch {
    const m = /[?&]key=([^&]+)/i.exec(resolved);
    if (!m?.[1]) return null;
    try {
      return decodeURIComponent(m[1]);
    } catch {
      return m[1];
    }
  }
}

/**
 * Absolute playable URL for native Video (expo-av).
 * Upload finalize returns a root-relative `/api/storage/wasabi-image?...` path —
 * RN cannot load that as-is (black player, play never starts). Prefer the
 * Range-capable video-stream route used by PDP / Boost playback.
 */
export function toPlayableVideoUrl(uri?: string | null): string | undefined {
  const resolved = resolveMediaUrl(uri);
  if (!resolved) return undefined;
  try {
    const u = new URL(resolved);
    const key = u.searchParams.get("key");
    const isWasabiImage = /\/api\/storage\/wasabi-image\/?$/i.test(u.pathname);
    const looksVideo =
      !!key &&
      (/\/videos\//i.test(key) || /\.(mp4|mov|m4v|webm|quicktime)(\?|$)/i.test(key));
    if (isWasabiImage && looksVideo && key) {
      const asset = u.searchParams.get("asset");
      let out = `${u.origin}/api/storage/video-stream?key=${encodeURIComponent(key)}`;
      if (asset) out += `&asset=${encodeURIComponent(asset)}`;
      return out;
    }
  } catch {
    /* keep resolved */
  }
  return resolved;
}

/** First-frame JPEG poster for a stored listing/Boost video (same-origin proxy). */
export function toVideoPosterUrl(uri?: string | null): string | undefined {
  const key = extractStorageKey(uri);
  if (!key) return undefined;
  return `${apiOrigin()}/api/storage/video-poster?key=${encodeURIComponent(key)}`;
}

/** Admin-only media requests: normalize storage paths and only attach the
 * staff Authorization header to this API's own media endpoints. */
export function adminPromoMediaSource(
  uri: string | null | undefined,
  token?: string | null,
  kind: "video" | "image" = "image",
): { uri: string; headers?: Record<string, string> } | undefined {
  const resolved = kind === "video" ? toPlayableVideoUrl(uri) : resolveMediaUrl(uri);
  if (!resolved) return undefined;
  try {
    const url = new URL(resolved);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return undefined;
    const trusted = url.origin === apiOrigin() &&
      /^\/api\/storage\/(?:video-stream|video-poster|wasabi-image)\/?$/.test(url.pathname);
    if (kind === "video" && (!trusted || !/^\/api\/storage\/video-stream\/?$/.test(url.pathname) || !url.searchParams.get("key"))) return undefined;
    return {
      uri: url.toString(),
      ...(token && trusted ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    };
  } catch {
    return undefined;
  }
}

/** First frame of the actual campaign video, including its private asset proof.
 * The server still enforces media access on the poster endpoint. */
export function adminPromoVideoPosterUrl(uri?: string | null): string | undefined {
  const resolved = toPlayableVideoUrl(uri);
  if (!resolved) return undefined;
  try {
    const url = new URL(resolved);
    if (url.origin !== apiOrigin() || !/^\/api\/storage\/video-stream\/?$/.test(url.pathname)) return undefined;
    const key = url.searchParams.get("key");
    if (!key) return undefined;
    const poster = new URL("/api/storage/video-poster", apiOrigin());
    poster.searchParams.set("key", key);
    const proof = url.searchParams.get("asset");
    if (proof) poster.searchParams.set("asset", proof);
    return poster.toString();
  } catch {
    return undefined;
  }
}

/** Normalizes stored profile photo URLs, including legacy direct storage links. */
export function adminAvatarSource(uri: string | null | undefined, token?: string | null) {
  const raw = typeof uri === "string" ? uri.trim() : "";
  if (!raw || raw === "null" || raw === "undefined") return undefined;
  if (/^data:image\//i.test(raw)) return { uri: raw };
  let out = raw;
  const wasabi = /^https?:\/\/[^/]*wasabisys\.com\/[^/]+\/([^?#]+)$/i.exec(raw);
  if (wasabi) out = `/api/storage/wasabi-image?key=${encodeURIComponent(decodeURIComponent(wasabi[1]))}`;
  else if (/^(uploads|avatars)\//.test(raw)) out = `/api/storage/wasabi-image?key=${encodeURIComponent(raw)}`;
  else if (raw.startsWith("/storage/")) out = `/api${raw}`;
  else {
    const own = /^https?:\/\/(?:www\.)?(?:flexamarket\.com|lionfish-app-feohg\.ondigitalocean\.app)(\/api\/storage\/.*)$/i.exec(raw);
    if (own) out = own[1];
  }
  out = out.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(v\d+\/)/i, "$1c_fill,w_240,h_240,q_auto,f_jpg/$2");
  return adminPromoMediaSource(out, token);
}
