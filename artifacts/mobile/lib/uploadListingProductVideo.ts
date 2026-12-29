/**
 * Chunked upload for optional Market product videos (not Boost promo).
 * purpose=listing → server normalizes to H.264 MP4 + asset proof for listingVideoUrl.
 */
import { getApiBase } from "./api";
import { openChunkSource } from "./chunkSource";

/** Must equal the server's CHUNK_SIZE_BYTES (api-server routes/storage.ts). */
const CHUNK_SIZE = 8 * 1024 * 1024;
/** Client-side cap — must stay ≤ server listing video limit. */
export const LISTING_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const LISTING_VIDEO_MIN_SECONDS = 9;
export const LISTING_VIDEO_MAX_SECONDS = 120;

type Auth = { token: string };

async function apiJson<T>(
  path: string,
  opts: Auth & { method?: string; body?: unknown },
): Promise<T> {
  const res = await fetch(`${getApiBase()}${path.startsWith("/") ? path : `/${path}`}`, {
    method: opts.method || "GET",
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
      ...(opts.body != null ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body != null ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      (data as { error?: string }).error || `Upload request failed (${res.status})`,
    );
  }
  return data as T;
}

export async function uploadListingProductVideo(
  localUri: string,
  opts: Auth & {
    contentType?: string;
    durationSeconds?: number | null;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  },
): Promise<string> {
  if (opts.signal?.aborted) throw new Error("Upload cancelled");
  // Streams the file chunk by chunk (no full-video Blob in memory).
  const source = await openChunkSource(localUri);
  const totalBytes = source.size;
  if (totalBytes < 1) throw new Error("Video file is empty.");
  if (totalBytes > LISTING_VIDEO_MAX_BYTES) {
    throw new Error("Video must be 100 MB or smaller.");
  }
  const contentType = opts.contentType || source.type || "video/mp4";
  if (!/^(video\/(mp4|quicktime|mov)|application\/octet-stream)/i.test(contentType) && !contentType.startsWith("video/")) {
    throw new Error("Only MP4 and MOV videos are supported.");
  }
  const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);

  const init = await apiJson<{ uploadId: string }>("/storage/uploads/chunk-init", {
    token: opts.token,
    method: "POST",
    body: {
      totalChunks,
      totalBytes,
      contentType: contentType.includes("quicktime") || contentType.includes("mov")
        ? "video/quicktime"
        : "video/mp4",
      purpose: "listing",
      ...(typeof opts.durationSeconds === "number" && Number.isFinite(opts.durationSeconds) && opts.durationSeconds > 0
        ? { durationSeconds: opts.durationSeconds } : {}),
    },
  });

  for (let index = 0; index < totalChunks; index += 1) {
    if (opts.signal?.aborted) throw new Error("Upload cancelled");
    const start = index * CHUNK_SIZE;
    const buf = await source.read(start, CHUNK_SIZE);
    const res = await fetch(
      `${getApiBase()}/storage/uploads/chunk/${init.uploadId}/${index}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${opts.token}`,
          "Content-Type": contentType,
        },
        body: buf,
        signal: opts.signal,
      },
    );
    if (!res.ok) throw new Error(`Chunk ${index + 1} upload failed`);
    opts.onProgress?.(Math.round(((index + 1) / totalChunks) * 90));
  }

  let finalized = await apiJson<{ status?: string; url?: string }>(
    `/storage/uploads/chunk-finalize/${init.uploadId}`,
    { token: opts.token, method: "POST", body: {} },
  );
  if (finalized.status === "complete" && finalized.url) {
    opts.onProgress?.(100);
    return finalized.url;
  }

  // Server-side H.264 normalization can queue behind other uploads: wait up to ~6 min.
  for (let i = 0; i < 180; i += 1) {
    if (opts.signal?.aborted) throw new Error("Upload cancelled");
    await new Promise((r) => setTimeout(r, 2000));
    const status = await apiJson<{ status?: string; url?: string }>(
      `/storage/uploads/chunk-status/${init.uploadId}`,
      { token: opts.token },
    );
    opts.onProgress?.(90 + Math.min(9, i));
    if (status.status === "complete" && status.url) {
      opts.onProgress?.(100);
      return status.url;
    }
    if (status.status === "failed") throw new Error("Video processing failed");
  }
  throw new Error("Video processing timed out");
}
