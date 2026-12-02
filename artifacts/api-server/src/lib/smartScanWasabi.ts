/**
 * Secure Wasabi object retrieval for Smart Scan photo analysis.
 * Rejects remote URLs, path traversal, and keys outside allowed upload prefixes.
 */
import { getWasabiObject, isWasabiConfigured } from "./s3";

const ALLOWED_KEY_PREFIXES = [
  "uploads/",
  "smart-scan/",
  "objects/",
  "ai/",
  "tmp/",
];

export type SmartScanWasabiOk = {
  ok: true;
  key: string;
  buffer: Buffer;
  contentType: string | undefined;
};

export type SmartScanWasabiErr = {
  ok: false;
  error: string;
  code:
    | "WASABI_NOT_CONFIGURED"
    | "INVALID_KEY"
    | "KEY_NOT_ALLOWED"
    | "OBJECT_NOT_FOUND"
    | "OBJECT_TOO_LARGE"
    | "FETCH_FAILED";
};

const MAX_FETCH_BYTES = 10 * 1024 * 1024;

/** Normalize and reject SSRF / traversal / absolute URL keys. */
export function sanitizeSmartScanObjectKey(raw: string): string | null {
  const value = String(raw || "").trim();
  if (!value || value.length > 512) return null;
  if (/^https?:\/\//i.test(value) || value.includes("://")) return null;
  if (value.includes("\\") || value.includes("\0")) return null;
  if (value.includes("..")) return null;
  // Disallow absolute / rooted paths and query strings
  if (value.startsWith("/") || value.includes("?") || value.includes("#")) return null;
  // Collapse accidental leading ./
  const key = value.replace(/^\.\//, "");
  if (!key || key.startsWith(".")) return null;
  return key;
}

export function isAllowedSmartScanObjectKey(key: string): boolean {
  const lower = key.toLowerCase();
  return ALLOWED_KEY_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

async function streamToBuffer(
  body: AsyncIterable<Uint8Array> | ReadableStream | NodeJS.ReadableStream | undefined,
  maxBytes: number,
): Promise<Buffer> {
  if (!body) throw new Error("Empty object body");
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      throw Object.assign(new Error("Object exceeds max size"), { code: "OBJECT_TOO_LARGE" });
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/**
 * Fetch an authorized Smart Scan image from Wasabi by object key.
 * Caller must already have authenticated the user for photo analysis.
 */
export async function fetchSmartScanWasabiImage(
  rawKey: string,
): Promise<SmartScanWasabiOk | SmartScanWasabiErr> {
  if (!isWasabiConfigured()) {
    return { ok: false, error: "Object storage is not configured", code: "WASABI_NOT_CONFIGURED" };
  }
  const key = sanitizeSmartScanObjectKey(rawKey);
  if (!key) {
    return {
      ok: false,
      error: "Invalid storage key. Remote URLs and unsafe paths are rejected.",
      code: "INVALID_KEY",
    };
  }
  if (!isAllowedSmartScanObjectKey(key)) {
    return {
      ok: false,
      error: "Storage key is outside the allowed Smart Scan upload prefixes.",
      code: "KEY_NOT_ALLOWED",
    };
  }

  try {
    const obj = await getWasabiObject(key);
    const contentLength = Number(obj.ContentLength ?? 0);
    if (contentLength > MAX_FETCH_BYTES) {
      return { ok: false, error: "Image object is too large", code: "OBJECT_TOO_LARGE" };
    }
    const buffer = await streamToBuffer(obj.Body as any, MAX_FETCH_BYTES);
    if (!buffer.length) {
      return { ok: false, error: "Image object not found or empty", code: "OBJECT_NOT_FOUND" };
    }
    return {
      ok: true,
      key,
      buffer,
      contentType: obj.ContentType,
    };
  } catch (err: any) {
    const name = String(err?.name || err?.Code || "");
    if (name.includes("NoSuchKey") || name.includes("NotFound") || err?.$metadata?.httpStatusCode === 404) {
      return { ok: false, error: "Image object not found", code: "OBJECT_NOT_FOUND" };
    }
    if (err?.code === "OBJECT_TOO_LARGE") {
      return { ok: false, error: "Image object is too large", code: "OBJECT_TOO_LARGE" };
    }
    return { ok: false, error: "Failed to retrieve Smart Scan image", code: "FETCH_FAILED" };
  }
}
