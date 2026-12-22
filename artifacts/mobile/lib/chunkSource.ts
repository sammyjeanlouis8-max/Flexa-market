/**
 * Read a local video in fixed-size chunks WITHOUT loading the whole file in memory.
 *
 * Preferred path: expo-file-system (legacy API) positional reads, one chunk at a time
 * (peak memory ≈ one chunk, instead of the entire video as a Blob).
 * Fallback: the previous Blob-based reader, used only if positional reads are
 * unavailable on this device/URI, so behaviour never regresses.
 */
import * as FileSystem from "expo-file-system/legacy";

import { blobToArrayBuffer, readLocalUriAsBlob } from "./blobToArrayBuffer";

export type ChunkSource = {
  size: number;
  /** Best-effort MIME type ("" when unknown). */
  type: string;
  /** Read `length` bytes starting at `start` (the last chunk may be shorter). */
  read: (start: number, length: number) => Promise<ArrayBuffer>;
};

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function guessVideoMime(uri: string): string {
  const clean = uri.split("?")[0].toLowerCase();
  if (clean.endsWith(".mov")) return "video/quicktime";
  if (clean.endsWith(".mp4") || clean.endsWith(".m4v")) return "video/mp4";
  return "";
}

async function openViaFileSystem(uri: string): Promise<ChunkSource | null> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    const size = info.exists && "size" in info && typeof info.size === "number" ? info.size : 0;
    if (!info.exists || size < 1) return null;
    const read = async (start: number, length: number): Promise<ArrayBuffer> => {
      const len = Math.min(length, size - start);
      const b64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
        position: start,
        length: len,
      });
      return base64ToArrayBuffer(b64);
    };
    // Probe the first byte range once: if positional reads fail here, use the Blob path.
    const probe = await read(0, Math.min(size, 1024));
    if (probe.byteLength !== Math.min(size, 1024)) return null;
    return { size, type: guessVideoMime(uri), read };
  } catch {
    return null;
  }
}

export async function openChunkSource(uri: string): Promise<ChunkSource> {
  const viaFs = await openViaFileSystem(uri);
  if (viaFs) return viaFs;
  const blob = await readLocalUriAsBlob(uri);
  return {
    size: blob.size,
    type: blob.type || guessVideoMime(uri),
    read: (start, length) => blobToArrayBuffer(blob.slice(start, start + length)),
  };
}
