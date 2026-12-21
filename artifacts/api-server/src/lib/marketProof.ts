import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { getClient } from "./wasabi";
import { check } from "./marketFulfillment";

function config() {
  const Bucket = process.env.WASABI_PROOF_BUCKET;
  const days = Number(process.env.PROOF_RETENTION_DAYS);
  check(
    Bucket &&
      Bucket !== process.env.WASABI_BUCKET_NAME &&
      Bucket !== "flexa-music" &&
      process.env.WASABI_PROOF_PRIVATE_VERIFIED === "true" &&
      Number.isInteger(days) &&
      days >= 1 &&
      days <= 3650,
    "PROOF_CONFIGURATION",
  );
  return { Bucket, days };
}
export function proofReady() {
  try {
    config();
    getClient();
    return true;
  } catch {
    return false;
  }
}
export async function compressPhoto(data: Buffer) {
  check(
    data.length <= 5 * 1024 * 1024 &&
      data[0] === 255 &&
      data[1] === 216 &&
      data[2] === 255 &&
      data.at(-2) === 255 &&
      data.at(-1) === 217,
    "JPEG_REQUIRED",
  );
  // Fixed decoder, pipe-only input and single-frame output strip metadata and GPS.
  return new Promise<Buffer>((resolve, reject) => {
    const proc = execFile(
      process.env.FFMPEG_PATH || "ffmpeg",
      [
        "-v",
        "error",
        "-xerror",
        "-max_alloc",
        "67108864",
        "-threads",
        "1",
        "-protocol_whitelist",
        "pipe",
        "-f",
        "mjpeg",
        "-i",
        "pipe:0",
        "-map_metadata",
        "-1",
        "-frames:v",
        "1",
        "-vf",
        "scale=w='min(iw,1600)':h='min(ih,1600)':force_original_aspect_ratio=decrease",
        "-threads",
        "1",
        "-q:v",
        "4",
        "-f",
        "mjpeg",
        "pipe:1",
      ],
      { encoding: "buffer", timeout: 8000, maxBuffer: 4 * 1024 * 1024 },
      (err, out) => {
        if (err || !out.length) reject(new Error("PHOTO_DECODE"));
        else resolve(out);
      },
    );
    proc.stdin?.on("error", () => {});
    proc.stdin?.end(data);
  });
}
export async function savePhoto(id: string, data: Buffer) {
  const { Bucket, days } = config(),
    Key = "delivery/" + id + "/" + randomUUID() + ".jpg";
  const Body = await compressPhoto(data);
  await getClient().send(
    new PutObjectCommand({
      Bucket,
      Key,
      Body,
      ContentType: "image/jpeg",
      ACL: "private",
      CacheControl: "private, no-store",
      IfNoneMatch: "*",
    }),
  );
  return { key: Key, expiry: new Date(Date.now() + days * 86400000) };
}
export async function readPhoto(Key: string, expiry: Date) {
  const { Bucket } = config();
  const expiresIn = Math.min(
    60,
    Math.floor((expiry.getTime() - Date.now()) / 1000),
  );
  check(expiresIn > 0 && Key.startsWith("delivery/"), "EVIDENCE_EXPIRED");
  return getSignedUrl(
    getClient(),
    new GetObjectCommand({
      Bucket,
      Key,
      ResponseCacheControl: "private, no-store",
    }),
    { expiresIn },
  );
}
