/**
 * Server-side image validation for AI visual scan.
 * Checks size, magic-byte signatures, and header-derived dimensions.
 * Never trusts client-declared MIME alone.
 */

export const AI_SCAN_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
/** Reject absurd decoded dimensions (decompression / memory bombs). */
export const AI_SCAN_MAX_DIMENSION = 20_000;
export const AI_SCAN_MIN_DIMENSION = 1;

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

export type ImageValidationResult =
  | { ok: true; mime: AllowedImageMime; width?: number; height?: number }
  | { ok: false; mime?: AllowedImageMime; width?: number; height?: number; error: string };

function readUInt16BE(buf: Buffer, offset: number): number {
  return buf.readUInt16BE(offset);
}

function readUInt16LE(buf: Buffer, offset: number): number {
  return buf.readUInt16LE(offset);
}

function readUInt32BE(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset);
}

function readUInt32LE(buf: Buffer, offset: number): number {
  return buf.readUInt32LE(offset);
}

function detectMime(buf: Buffer): AllowedImageMime | null {
  if (buf.length < 3) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "image/png";
  }

  // GIF: GIF87a / GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return "image/gif";
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

function readPngDimensions(buf: Buffer): { width: number; height: number } | null {
  // IHDR starts at byte 16 after 8-byte signature + 8-byte chunk header
  if (buf.length < 24) return null;
  if (buf.toString("ascii", 12, 16) !== "IHDR") return null;
  const width = readUInt32BE(buf, 16);
  const height = readUInt32BE(buf, 20);
  return { width, height };
}

function readGifDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 10) return null;
  const width = readUInt16LE(buf, 6);
  const height = readUInt16LE(buf, 8);
  return { width, height };
}

function readJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  // Walk SOF markers (C0–C3, C5–C7, C9–CB, CD–CF); skip DHT/DQT/APP/etc.
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    // Skip fill bytes
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) break;
    const marker = buf[i++];
    // Standalone markers without length
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (i + 1 >= buf.length) break;
    const segLen = readUInt16BE(buf, i);
    if (segLen < 2 || i + segLen > buf.length) break;

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof && segLen >= 7) {
      const height = readUInt16BE(buf, i + 3);
      const width = readUInt16BE(buf, i + 5);
      return { width, height };
    }
    i += segLen;
  }
  return null;
}

function readWebpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30) return null;
  const chunk = buf.toString("ascii", 12, 16);

  // VP8X extended: bytes 24–29 hold (width-1)/(height-1) as 24-bit LE
  if (chunk === "VP8X" && buf.length >= 30) {
    const width = 1 + buf[24] + (buf[25] << 8) + (buf[26] << 16);
    const height = 1 + buf[27] + (buf[28] << 8) + (buf[29] << 16);
    return { width, height };
  }

  // VP8 lossy: starts with 0x9d 0x01 0x2a then 16-bit width/height
  if (chunk === "VP8 " && buf.length >= 30) {
    const start = 20; // after chunk size
    if (buf[start] === 0x9d && buf[start + 1] === 0x01 && buf[start + 2] === 0x2a) {
      const width = readUInt16LE(buf, start + 3) & 0x3fff;
      const height = readUInt16LE(buf, start + 5) & 0x3fff;
      return { width, height };
    }
  }

  // VP8L lossless: signature 0x2f, then 14-bit width/height packed
  if (chunk === "VP8L" && buf.length >= 25) {
    if (buf[20] !== 0x2f) return null;
    const bits = readUInt32LE(buf, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    return { width, height };
  }

  return null;
}

function readDimensions(
  buf: Buffer,
  mime: AllowedImageMime,
): { width: number; height: number } | null {
  switch (mime) {
    case "image/png":
      return readPngDimensions(buf);
    case "image/gif":
      return readGifDimensions(buf);
    case "image/jpeg":
      return readJpegDimensions(buf);
    case "image/webp":
      return readWebpDimensions(buf);
    default:
      return null;
  }
}

function dimensionsOk(width?: number, height?: number): boolean {
  if (width == null || height == null) return true; // unknown is allowed
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width < AI_SCAN_MIN_DIMENSION || height < AI_SCAN_MIN_DIMENSION) return false;
  if (width > AI_SCAN_MAX_DIMENSION || height > AI_SCAN_MAX_DIMENSION) return false;
  return true;
}

/**
 * Validate an uploaded image buffer for AI visual search / product suggest.
 */
export function validateImageBuffer(buffer: Buffer): ImageValidationResult {
  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "Empty image" };
  }
  if (buffer.length > AI_SCAN_MAX_BYTES) {
    return { ok: false, error: "Image exceeds 10MB limit" };
  }

  const mime = detectMime(buffer);
  if (!mime) {
    return { ok: false, error: "Unsupported or invalid image format (JPEG, PNG, GIF, WebP only)" };
  }

  const dims = readDimensions(buffer, mime);
  const width = dims?.width;
  const height = dims?.height;

  if (!dimensionsOk(width, height)) {
    return {
      ok: false,
      mime,
      width,
      height,
      error: `Image dimensions out of range (max ${AI_SCAN_MAX_DIMENSION}px)`,
    };
  }

  return { ok: true, mime, width, height };
}
