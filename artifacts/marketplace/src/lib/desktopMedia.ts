/**
 * Desktop Web media policy helpers.
 * Ordinary photo uploads must open the OS file picker (Finder / File Explorer),
 * never activate the computer camera. Mobile web + native + selfie/liveness stay unchanged.
 */
import { isNativeMobileApp } from "@/lib/nativeMobileApp";

/** True when standard image uploads should use the desktop OS file picker. */
export function prefersDesktopFilePicker(): boolean {
  if (typeof window === "undefined") return true;
  if (isNativeMobileApp()) return false;

  const narrow = window.matchMedia("(max-width: 767px)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  // Phone / small-tablet browsers keep optional capture paths.
  if (narrow && coarse) return false;

  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua) && narrow) {
    return false;
  }

  return true;
}

export const DESKTOP_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
] as const;

export type DesktopImageMime = (typeof DESKTOP_IMAGE_MIME_TYPES)[number];

/** Magic-byte sniff for common image formats — never trust MIME alone. */
export async function sniffImageMime(file: File): Promise<string | null> {
  const buf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (buf.length < 3) return null;

  // JPEG
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  // PNG
  if (
    buf[0] === 0x89
    && buf[1] === 0x50
    && buf[2] === 0x4e
    && buf[3] === 0x47
  ) {
    return "image/png";
  }
  // GIF (rejected for product uploads by policy — still detect)
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return "image/gif";
  // WEBP: RIFF....WEBP
  if (
    buf[0] === 0x52
    && buf[1] === 0x49
    && buf[2] === 0x46
    && buf[3] === 0x46
    && buf[8] === 0x57
    && buf[9] === 0x45
    && buf[10] === 0x42
    && buf[11] === 0x50
  ) {
    return "image/webp";
  }
  // AVIF / HEIC-family: ....ftyp
  if (
    buf[4] === 0x66
    && buf[5] === 0x74
    && buf[6] === 0x79
    && buf[7] === 0x70
  ) {
    const brand = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]);
    if (brand.startsWith("avif") || brand.startsWith("avis")) return "image/avif";
  }

  return null;
}

export async function validateDesktopImageFile(
  file: File,
  opts: { maxSizeMB?: number; allowedMimeTypes?: readonly string[] } = {},
): Promise<{ ok: true } | { ok: false; code: string }> {
  const maxSizeMB = opts.maxSizeMB ?? 10;
  const allowed = opts.allowedMimeTypes ?? DESKTOP_IMAGE_MIME_TYPES;

  if (!file || file.size === 0) return { ok: false, code: "EMPTY_FILE" };
  if (file.size > maxSizeMB * 1024 * 1024) return { ok: false, code: "FILE_TOO_LARGE" };

  const sniffed = await sniffImageMime(file);
  if (!sniffed || !allowed.includes(sniffed)) {
    // Fall back to declared type only when sniff fails on exotic browsers — still must be allow-listed.
    if (!allowed.includes(file.type)) return { ok: false, code: "INVALID_FILE_TYPE" };
    if (sniffed && sniffed !== file.type && !allowed.includes(sniffed)) {
      return { ok: false, code: "INVALID_FILE_TYPE" };
    }
    if (!sniffed) return { ok: false, code: "INVALID_FILE_TYPE" };
  }

  return { ok: true };
}
