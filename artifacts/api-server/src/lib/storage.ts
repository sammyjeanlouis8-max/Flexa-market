/**
 * Unified storage helper — routes ALL file uploads to Wasabi.
 *
 * In production (DigitalOcean) Wasabi credentials are always set, so every
 * file lands on Wasabi and gets a permanent public URL.
 * In local dev where Wasabi is not configured, falls back to Replit Object
 * Storage so developers can still test uploads without Wasabi keys.
 *
 * Every upload route (listings, KYC, selfie, TV, boost videos, avatars…)
 * must import and call `uploadToStorage` instead of touching ObjectStorage
 * or Wasabi directly.
 */

import { randomUUID } from "crypto";
import { isConfigured as wasabiConfigured, uploadMedia, uploadMediaStream } from "./wasabi";
import { createReadStream } from "node:fs";
import { ObjectStorageService } from "./objectStorage";

const _objectStorage = new ObjectStorageService();

export interface StorageUploadResult {
  /** Publicly accessible URL to serve to clients */
  url: string;
  /** Backend used: "wasabi" | "object-storage" */
  backend: "wasabi" | "object-storage";
  /** Object key when available (Wasabi). */
  key?: string;
}

/**
 * Upload a file buffer and return a public URL.
 *
 * @param buffer      Raw file bytes
 * @param mimetype    MIME type e.g. "image/jpeg", "video/mp4", "audio/mpeg"
 * @param keyPrefix   Optional path prefix inside bucket, e.g. "kyc", "avatars"
 *                    Wasabi stores as `{prefix}/{uuid}.{ext}`, object storage
 *                    ignores the prefix (uses UUID only).
 */
export async function uploadToStorage(
  buffer: Buffer,
  mimetype: string,
  keyPrefix?: string,
): Promise<StorageUploadResult> {
  if (wasabiConfigured()) {
    // If a prefix is requested, temporarily rename the upload path.
    // uploadMedia already appends uploads/{uuid}.{ext}; we rewrite
    // the first segment by adjusting the mime-derived path in wasabi.ts.
    // For simplicity we always call uploadMedia and let wasabi handle naming.
    const result = await uploadMedia(buffer, mimetype, keyPrefix);
    // Marketplace image/video buckets are private — never return a raw
    // wasabisys.com URL (anonymous GET → 403). Serve via the app proxy,
    // matching POST /api/storage/uploads/:token streaming uploads.
    const mime = String(mimetype || "").split(";")[0].trim().toLowerCase();
    const isVideo = mime.startsWith("video/");
    const proxyPath = isVideo
      ? `/api/storage/video-stream?key=${encodeURIComponent(result.key)}`
      : `/api/storage/wasabi-image?key=${encodeURIComponent(result.key)}`;
    return { url: proxyPath, backend: "wasabi", key: result.key };
  }

  // Fallback: Replit Object Storage (dev only)
  const objectId = keyPrefix ? `${keyPrefix}/${randomUUID()}` : randomUUID();
  const storedUrl = await _objectStorage.uploadBufferById(objectId, buffer, mimetype);
  // uploadBufferById returns the public URL directly
  return {
    url: storedUrl ?? `/api/storage/objects/uploads/${objectId}`,
    backend: "object-storage",
    key: objectId,
  };
}

/**
 * Stream a spooled file from disk to the same backend and URL shape as buffer
 * uploads. The caller owns the temporary file and is responsible for cleanup.
 */
export async function uploadFileToStorage(
  filePath: string,
  bytes: number,
  mimetype: string,
  keyPrefix?: string,
): Promise<StorageUploadResult> {
  if (!Number.isSafeInteger(bytes) || bytes < 1) throw new Error("Invalid upload length");
  const stream = createReadStream(filePath);
  try {
    if (wasabiConfigured()) {
      const result = await uploadMediaStream(stream, bytes, mimetype, keyPrefix);
      const mime = String(mimetype || "").split(";")[0].trim().toLowerCase();
      const proxyPath = mime.startsWith("video/")
        ? `/api/storage/video-stream?key=${encodeURIComponent(result.key)}`
        : `/api/storage/wasabi-image?key=${encodeURIComponent(result.key)}`;
      return { url: proxyPath, backend: "wasabi", key: result.key };
    }
    const objectId = keyPrefix ? `${keyPrefix}/${randomUUID()}` : randomUUID();
    const storedUrl = await _objectStorage.uploadStreamById(objectId, stream, mimetype);
    return {
      url: storedUrl ?? `/api/storage/objects/uploads/${objectId}`,
      backend: "object-storage",
      key: objectId,
    };
  } finally {
    stream.destroy();
  }
}
