/**
 * Build / cache a JPEG still for Wasabi boost videos so home Video Promo
 * never lands without a thumbnailUrl.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  extractWasabiKey,
  getWasabiObject,
  getWasabiObjectSize,
  isWasabiConfigured,
  putWasabiObject,
} from "./s3";
import { logger } from "./logger";

const execFileAsync = promisify(execFile);

export function posterCacheKeyForVideo(videoKey: string): string {
  const hash = createHash("sha1").update(videoKey).digest("hex");
  return `uploads/video-posters/${hash}.jpg`;
}

/** Public API path for a Wasabi (or wasabi-proxy) boost video still. */
export function wasabiVideoPosterPath(boostVideoUrl: string | null | undefined): string | null {
  if (!boostVideoUrl) return null;
  let key = extractWasabiKey(boostVideoUrl);
  if (!key) {
    const trimmed = boostVideoUrl.trim();
    // Raw Wasabi object key (e.g. uploads/videos/….mp4)
    if (
      !trimmed.includes("://")
      && /^[a-zA-Z0-9_-]+\/[A-Za-z0-9._/-]+$/.test(trimmed)
    ) {
      key = trimmed;
    }
  }
  if (!key) return null;
  return `/api/storage/video-poster?key=${encodeURIComponent(key)}`;
}

/** Still image for any stored promo video, or null when none can be derived. */
export function videoThumbnailPath(videoUrl: string | null | undefined): string | null {
  if (!videoUrl) return null;
  if (videoUrl.includes("res.cloudinary.com") && videoUrl.includes("/video/upload/")) {
    return videoUrl
      .replace("/video/upload/", "/video/upload/so_0,w_360,h_640,c_fill,q_70/")
      .replace(/\.(mp4|webm|mov|avi|mkv)(\?.*)?$/i, ".jpg");
  }
  return wasabiVideoPosterPath(videoUrl);
}

async function streamToBuffer(
  body: AsyncIterable<Uint8Array> | NodeJS.ReadableStream,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    chunks.push(buf);
    total += buf.length;
    if (total >= maxBytes) break;
  }
  return Buffer.concat(chunks, Math.min(total, maxBytes)).subarray(0, maxBytes);
}

/**
 * Return JPEG bytes for a video key, generating + caching on Wasabi when missing.
 */
export async function getOrCreateVideoPosterJpeg(videoKey: string): Promise<Buffer | null> {
  if (!isWasabiConfigured()) return null;
  const cacheKey = posterCacheKeyForVideo(videoKey);

  try {
    const cached = await getWasabiObject(cacheKey);
    const body = cached.Body as AsyncIterable<Uint8Array> | undefined;
    if (body) {
      return await streamToBuffer(body, 2_000_000);
    }
  } catch {
    // cache miss — generate below
  }

  const dir = join(tmpdir(), `fm-poster-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const input = join(dir, "clip.bin");
  const output = join(dir, "poster.jpg");
  try {
    await fs.mkdir(dir, { recursive: true });
    // Pull the first ~4MB — enough for most MP4 headers + early frames.
    const size = await getWasabiObjectSize(videoKey).catch(() => undefined);
    const end = Math.min(4_000_000, Math.max(256_000, (size ?? 4_000_000) - 1));
    const object = await getWasabiObject(videoKey, `bytes=0-${end}`);
    const body = object.Body as AsyncIterable<Uint8Array> | undefined;
    if (!body) return null;
    const clip = await streamToBuffer(body, end + 1);
    await fs.writeFile(input, clip);

    const ffmpeg = process.env["FFMPEG_PATH"] ?? "ffmpeg";
    await execFileAsync(
      ffmpeg,
      [
        "-y",
        "-ss", "0.3",
        "-i", input,
        "-frames:v", "1",
        "-vf", "scale=360:-2",
        "-q:v", "5",
        output,
      ],
      { timeout: 20_000, maxBuffer: 4 * 1024 * 1024 },
    );

    const jpeg = await fs.readFile(output);
    if (!jpeg.length) return null;

    await putWasabiObject(cacheKey, jpeg, "image/jpeg", jpeg.length).catch((err) => {
      logger.warn({ err, cacheKey }, "video poster cache upload failed");
    });
    return jpeg;
  } catch (err) {
    logger.warn({ err, videoKey }, "video poster generation failed");
    return null;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
