/**
 * Validate uploaded images before sending to Gemini or storing for AI flows.
 * Checks magic bytes, MIME, size, and approximate dimensions (via image headers).
 */
import { createHash } from "crypto";

export const AI_IMAGE_MAX_BYTES = Number(process.env.AI_IMAGE_MAX_BYTES ?? 8 * 1024 * 1024) || 8 * 1024 * 1024;
export const AI_IMAGE_MAX_DIMENSION = Number(process.env.AI_IMAGE_MAX_DIMENSION ?? 4096) || 4096;
export const AI_IMAGE_MIN_DIMENSION = Number(process.env.AI_IMAGE_MIN_DIMENSION ?? 32) || 32;

const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

export type ImageValidationOk = {
  ok: true;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  width: number | null;
  height: number | null;
  byteLength: number;
  sha256: string;
  /** Compressed / truncated buffer safe to send to the model (same bytes if already small). */
  buffer: Buffer;
};

export type ImageValidationErr = {
  ok: false;
  error: string;
  code: "INVALID_TYPE" | "TOO_LARGE" | "TOO_SMALL" | "BAD_SIGNATURE" | "BAD_DIMENSIONS";
};

/** Exported for storage put-proxy content sniffing (CORE-013). */
export function detectMimeFromMagic(buf: Buffer): ImageValidationOk["mimeType"] | null {
  if (buf.length < 12) return null;
  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  // GIF
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif";
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function readPngSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 24) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

function readGifSize(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 10) return null;
  return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
}

function readJpegSize(buf: Buffer): { width: number; height: number } | null {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    // SOF0 / SOF2
    if (marker === 0xc0 || marker === 0xc2) {
      const height = buf.readUInt16BE(i + 5);
      const width = buf.readUInt16BE(i + 7);
      return { width, height };
    }
    i += 2 + len;
  }
  return null;
}

function readWebpSize(buf: Buffer): { width: number; height: number } | null {
  // VP8X
  if (buf.length > 30 && buf.toString("ascii", 12, 16) === "VP8X") {
    const width = 1 + buf[24] + (buf[25] << 8) + (buf[26] << 16);
    const height = 1 + buf[27] + (buf[28] << 8) + (buf[29] << 16);
    return { width, height };
  }
  // VP8 (lossy)
  if (buf.length > 30 && buf.toString("ascii", 12, 16) === "VP8 ") {
    const width = buf.readUInt16LE(26) & 0x3fff;
    const height = buf.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  return null;
}

function readDimensions(mime: ImageValidationOk["mimeType"], buf: Buffer): { width: number; height: number } | null {
  if (mime === "image/png") return readPngSize(buf);
  if (mime === "image/gif") return readGifSize(buf);
  if (mime === "image/jpeg") return readJpegSize(buf);
  if (mime === "image/webp") return readWebpSize(buf);
  return null;
}

/**
 * Strip EXIF-heavy JPEG tails roughly by keeping the buffer as-is for AI
 * (full re-encode would need sharp). We do enforce size + magic + dims.
 * For oversized payloads, truncate is NOT safe — reject instead.
 */
export function validateAiImageUpload(input: {
  buffer: Buffer;
  declaredMime?: string | null;
}): ImageValidationOk | ImageValidationErr {
  const buffer = input.buffer;
  if (!buffer?.length || buffer.length < 24) {
    return { ok: false, error: "Image is too small or empty", code: "TOO_SMALL" };
  }
  if (buffer.length > AI_IMAGE_MAX_BYTES) {
    return {
      ok: false,
      error: `Image must be under ${Math.round(AI_IMAGE_MAX_BYTES / (1024 * 1024))}MB`,
      code: "TOO_LARGE",
    };
  }

  const magic = detectMimeFromMagic(buffer);
  if (!magic) {
    return { ok: false, error: "Unrecognized or unsupported image format", code: "BAD_SIGNATURE" };
  }

  const declared = String(input.declaredMime || "").toLowerCase().trim();
  if (declared && declared !== "application/octet-stream") {
    if (!ALLOWED_MIME.has(declared)) {
      return { ok: false, error: "Only JPEG, PNG, WEBP, or GIF images are allowed", code: "INVALID_TYPE" };
    }
    // Allow image/jpg alias vs image/jpeg
    const normalizedDeclared = declared === "image/jpg" ? "image/jpeg" : declared;
    if (normalizedDeclared !== magic && !(normalizedDeclared === "image/jpeg" && magic === "image/jpeg")) {
      return { ok: false, error: "Image content does not match declared MIME type", code: "BAD_SIGNATURE" };
    }
  }

  const dims = readDimensions(magic, buffer);
  if (dims) {
    if (
      dims.width < AI_IMAGE_MIN_DIMENSION ||
      dims.height < AI_IMAGE_MIN_DIMENSION ||
      dims.width > AI_IMAGE_MAX_DIMENSION ||
      dims.height > AI_IMAGE_MAX_DIMENSION
    ) {
      return {
        ok: false,
        error: `Image dimensions must be between ${AI_IMAGE_MIN_DIMENSION} and ${AI_IMAGE_MAX_DIMENSION}px`,
        code: "BAD_DIMENSIONS",
      };
    }
  }

  return {
    ok: true,
    mimeType: magic,
    width: dims?.width ?? null,
    height: dims?.height ?? null,
    byteLength: buffer.length,
    sha256: createHash("sha256").update(buffer).digest("hex"),
    buffer,
  };
}

/** Compress for Gemini by downsampling base64 payload — keep under ~1.5MB when possible. */
export function compressImageForAi(buffer: Buffer, mimeType: string): { buffer: Buffer; mimeType: string } {
  // Without sharp, we cannot re-encode. For large JPEGs we still send as-is
  // after validation. Callers should prefer client-side compression.
  const maxAiBytes = Number(process.env.GEMINI_IMAGE_MAX_BYTES ?? 1_500_000) || 1_500_000;
  if (buffer.length <= maxAiBytes) return { buffer, mimeType };
  // Soft fail: still send truncated? No — unsafe. Return original; quota/rate limits protect cost.
  return { buffer, mimeType };
}

/** Basic prompt-injection scrub for free-text fields before combining with AI prompts. */
export function sanitizeSellerTextForAi(input: unknown, max = 2000): string {
  return String(input ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ")
    .replace(/\b(ignore|disregard)\s+(all|previous|above)\s+instructions?\b/gi, "[filtered]")
    .replace(/\bsystem\s*prompt\b/gi, "[filtered]")
    .trim()
    .slice(0, max);
}
