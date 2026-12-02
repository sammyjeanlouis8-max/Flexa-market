/**
 * Shared Wasabi/object-storage image upload for marketplace modules.
 * Reuses the existing /api/storage/uploads/request-url flow — no new storage.
 */

export type MediaUploadOptions = {
  /** Max bytes (default 8 MB). */
  maxBytes?: number;
  /** Fallback file name when File.name is empty. */
  fallbackName?: string;
};

function authToken(): string | null {
  try {
    return localStorage.getItem("flexamarket_token") ?? localStorage.getItem("token");
  } catch {
    return null;
  }
}

/** Upload an image via the existing Flexa Market storage proxy. Returns a displayable URL. */
export async function uploadMarketImage(
  file: File,
  options: MediaUploadOptions = {},
): Promise<string> {
  const token = authToken();
  if (!token) throw new Error("Sign in required to upload");
  if (!file.type.startsWith("image/")) throw new Error("Only image files are allowed");
  const maxBytes = options.maxBytes ?? 8 * 1024 * 1024;
  if (file.size > maxBytes) throw new Error("Image must be under 8 MB");

  const presignRes = await fetch("/api/storage/uploads/request-url", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      name: file.name || options.fallbackName || "photo.jpg",
      size: file.size,
      contentType: file.type,
    }),
  });
  if (!presignRes.ok) {
    const err = await presignRes.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || "Upload URL failed");
  }
  const { uploadURL, objectPath } = await presignRes.json();
  const putRes = await fetch(uploadURL, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
      Authorization: `Bearer ${token}`,
    },
    body: file,
  });
  if (!putRes.ok) throw new Error("Image upload failed");
  const data = await putRes.json().catch(() => ({} as { url?: string }));
  if (
    typeof data?.url === "string" &&
    (data.url.startsWith("http") || data.url.startsWith("/api/storage/"))
  ) {
    return data.url;
  }
  const path = String(objectPath || "").replace(/^\/objects/, "");
  return `/api/storage/objects${path.startsWith("/") ? path : `/${path}`}`;
}
