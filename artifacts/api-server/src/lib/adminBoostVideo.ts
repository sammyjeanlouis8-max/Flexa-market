/**
 * Admin/Super Admin promotional video resolution.
 * Playback here must never increment impressions, videoViews, or seller budget.
 */
import { eq } from "drizzle-orm";
import { db, boostsTable, listingsTable, mediaReviewsTable } from "@workspace/db";
import { extractWasabiKey } from "./s3";
import { createVideoAssetProof } from "./boostVideoAsset";
import { desc } from "drizzle-orm";

export type AdminBoostVideoResult =
  | {
      ok: true;
      boostId: number;
      listingId: number;
      playUrl: string;
      posterUrl: string | null;
      storageKey: string;
      mediaReviewStatus: string | null;
      source: "boost" | "listing";
    }
  | {
      ok: false;
      code: "NOT_FOUND" | "VIDEO_UNAVAILABLE" | "FORBIDDEN";
      error: string;
    };

function toStreamUrl(key: string, assetProof?: string | null): string {
  const base = `/api/storage/video-stream?key=${encodeURIComponent(key)}`;
  return assetProof ? `${base}&asset=${encodeURIComponent(assetProof)}` : base;
}

export async function resolveAdminBoostVideo(opts: {
  boostId: number;
  adminUserId: number;
}): Promise<AdminBoostVideoResult> {
  const boostId = Number(opts.boostId);
  if (!Number.isFinite(boostId) || boostId <= 0) {
    return { ok: false, code: "NOT_FOUND", error: "Boost not found" };
  }

  const [row] = await db
    .select({
      boostId: boostsTable.id,
      listingId: boostsTable.listingId,
      boostVideoUrl: (boostsTable as any).videoUrl,
      listingBoostVideoUrl: listingsTable.boostVideoUrl,
      listingImage: listingsTable.images,
      listingTitle: listingsTable.title,
    })
    .from(boostsTable)
    .innerJoin(listingsTable, eq(boostsTable.listingId, listingsTable.id))
    .where(eq(boostsTable.id, boostId))
    .limit(1);

  if (!row) {
    return { ok: false, code: "NOT_FOUND", error: "Boost not found" };
  }

  const raw =
    (typeof row.boostVideoUrl === "string" && row.boostVideoUrl.trim()) ||
    (typeof row.listingBoostVideoUrl === "string" && row.listingBoostVideoUrl.trim()) ||
    null;
  const source: "boost" | "listing" =
    typeof row.boostVideoUrl === "string" && row.boostVideoUrl.trim() ? "boost" : "listing";

  if (!raw) {
    return { ok: false, code: "VIDEO_UNAVAILABLE", error: "Video unavailable" };
  }

  const key = extractWasabiKey(raw);
  if (!key) {
    return { ok: false, code: "VIDEO_UNAVAILABLE", error: "Video unavailable" };
  }

  // Fresh asset proof so clients can recover if a previous private token expired.
  let assetProof: string | null = null;
  try {
    assetProof = createVideoAssetProof(key, opts.adminUserId);
  } catch {
    assetProof = null;
  }

  let review: { status: string } | undefined;
  try {
    [review] = await db
      .select({ status: mediaReviewsTable.status })
      .from(mediaReviewsTable)
      .where(eq(mediaReviewsTable.assetUrl, raw))
      .orderBy(desc(mediaReviewsTable.id))
      .limit(1);
  } catch {
    review = undefined;
  }

  const images = Array.isArray(row.listingImage) ? (row.listingImage as string[]) : [];
  const posterUrl = images.find((u) => typeof u === "string" && /^https?:\/\//i.test(u)) ?? null;

  return {
    ok: true,
    boostId: row.boostId,
    listingId: row.listingId,
    playUrl: toStreamUrl(key, assetProof),
    posterUrl,
    storageKey: key,
    mediaReviewStatus: review?.status ?? null,
    source,
  };
}

/** Resolve a playable admin URL for list payloads (no impression side effects). */
export async function resolveAdminBoostVideoListFields(input: {
  boostId: number;
  boostVideoUrl?: string | null;
  listingBoostVideoUrl?: string | null;
  listingImage?: string[] | string | null;
  adminUserId: number;
}): Promise<{
  hasVideo: boolean;
  boostVideoUrl: string | null;
  posterUrl: string | null;
  videoSource: "boost" | "listing" | null;
}> {
  const raw =
    (typeof input.boostVideoUrl === "string" && input.boostVideoUrl.trim()) ||
    (typeof input.listingBoostVideoUrl === "string" && input.listingBoostVideoUrl.trim()) ||
    null;
  if (!raw) {
    return { hasVideo: false, boostVideoUrl: null, posterUrl: null, videoSource: null };
  }
  const key = extractWasabiKey(raw);
  if (!key) {
    return { hasVideo: false, boostVideoUrl: null, posterUrl: null, videoSource: null };
  }
  let assetProof: string | null = null;
  try {
    assetProof = createVideoAssetProof(key, input.adminUserId);
  } catch {
    assetProof = null;
  }
  const images = Array.isArray(input.listingImage)
    ? input.listingImage
    : typeof input.listingImage === "string"
      ? [input.listingImage]
      : [];
  const posterUrl = images.find((u) => typeof u === "string" && /^https?:\/\//i.test(u)) ?? null;
  const videoSource: "boost" | "listing" =
    typeof input.boostVideoUrl === "string" && input.boostVideoUrl.trim() ? "boost" : "listing";
  return {
    hasVideo: true,
    boostVideoUrl: toStreamUrl(key, assetProof),
    posterUrl,
    videoSource,
  };
}
