/**
 * Read a local video in fixed-size chunks WITHOUT loading the whole file in memory.
 *
 * Read one range at a time via expo-file-system. If the provider stops
 * supporting ranges, retry the current range with a single Blob reader.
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
    if (!info.exists || !Number.isSafeInteger(size) || size < 1) return null;
    const readRange = async (start: number, length: number): Promise<ArrayBuffer> => {
      const len = Math.min(length, size - start);
      const b64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
        position: start,
        length: len,
      });
      const buffer = base64ToArrayBuffer(b64);
      if (buffer.byteLength !== len) throw new Error("Incomplete video file read.");
      return buffer;
    };
    await readRange(0, 1024);
    let fallback: Promise<ChunkSource> | undefined;
    return {
      size,
      type: guessVideoMime(uri),
      async read(start, length) {
        if (!fallback) {
          try {
            return await readRange(start, length);
          } catch {
            // A successful probe does not guarantee later reads can seek.
            fallback = openBlobSource(uri, size);
          }
        }
        return (await fallback).read(start, length);
      },
    };
  } catch {
    return null;
  }
}

async function openBlobSource(uri: string, expectedSize?: number): Promise<ChunkSource> {
  const blob = await readLocalUriAsBlob(uri);
  if (expectedSize !== undefined && blob.size !== expectedSize) {
    throw new Error("Video size changed during upload.");
  }
  return {
    size: blob.size,
    type: blob.type || guessVideoMime(uri),
    async read(start, length) {
      const len = Math.min(length, blob.size - start);
      const buffer = await blobToArrayBuffer(blob.slice(start, start + len));
      if (buffer.byteLength !== len) throw new Error("Incomplete video Blob read.");
      return buffer;
    },
  };
}

export async function openChunkSource(uri: string): Promise<ChunkSource> {
  return (await openViaFileSystem(uri)) ?? openBlobSource(uri);
}
