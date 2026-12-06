/**
 * Entitlement checks for Flexa Music streaming (sale tracks / ownership).
 * While MUSIC_COMMERCE_ENABLED is false, listening is free for everyone —
 * the UI already treats sale tracks as playable (musicListeningIsFree).
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { musicListeningIsFree } from "./musicCommerce";

export type MusicTrackAccessRow = {
  id: number;
  monetization_type: string | null;
  artist_user_id: number | null;
  storage_key: string | null;
  audio_url: string | null;
  is_active: boolean;
};

export async function loadActiveTrackForStream(trackId: number): Promise<MusicTrackAccessRow | null> {
  if (!Number.isFinite(trackId) || trackId <= 0) return null;
  const result = await db.execute(sql`
    SELECT id, monetization_type, artist_user_id, storage_key, audio_url, is_active
    FROM music_tracks
    WHERE id = ${trackId} AND is_active = TRUE
    LIMIT 1
  `);
  const row = (result as any)?.rows?.[0] ?? (Array.isArray(result) ? result[0] : null);
  if (!row) return null;
  return {
    id: Number(row.id),
    monetization_type: row.monetization_type ?? null,
    artist_user_id: row.artist_user_id != null ? Number(row.artist_user_id) : null,
    storage_key: row.storage_key ?? null,
    audio_url: row.audio_url ?? null,
    is_active: Boolean(row.is_active),
  };
}

export async function loadActiveTrackByStorageKey(key: string): Promise<MusicTrackAccessRow | null> {
  if (!key) return null;
  const result = await db.execute(sql`
    SELECT id, monetization_type, artist_user_id, storage_key, audio_url, is_active
    FROM music_tracks
    WHERE storage_key = ${key} AND is_active = TRUE
    LIMIT 1
  `);
  const row = (result as any)?.rows?.[0] ?? (Array.isArray(result) ? result[0] : null);
  if (!row) return null;
  return {
    id: Number(row.id),
    monetization_type: row.monetization_type ?? null,
    artist_user_id: row.artist_user_id != null ? Number(row.artist_user_id) : null,
    storage_key: row.storage_key ?? null,
    audio_url: row.audio_url ?? null,
    is_active: Boolean(row.is_active),
  };
}

export async function userOwnsMusicPurchase(userId: number, trackId: number): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT 1 AS ok FROM music_purchases
    WHERE user_id = ${userId} AND track_id = ${trackId}
    LIMIT 1
  `);
  const row = (result as any)?.rows?.[0] ?? (Array.isArray(result) ? result[0] : null);
  return Boolean(row);
}

/**
 * Sale tracks require the requester to be purchaser, artist owner, or staff
 * once commerce is enabled. Free / stream types stay publicly streamable.
 * Free-launch: all listening is open (matches client musicListeningIsFree).
 */
export async function assertCanStreamTrack(opts: {
  track: MusicTrackAccessRow;
  userId?: number | null;
  isStaff?: boolean;
}): Promise<{ ok: true } | { ok: false; status: number; error: string; code: string }> {
  if (musicListeningIsFree()) return { ok: true };

  const monetization = String(opts.track.monetization_type || "free").toLowerCase();
  const isSale = monetization === "sale" || monetization === "paid_download";
  if (!isSale) return { ok: true };

  if (opts.isStaff) return { ok: true };
  if (opts.userId && opts.track.artist_user_id && opts.userId === opts.track.artist_user_id) {
    return { ok: true };
  }
  if (!opts.userId) {
    return {
      ok: false,
      status: 401,
      error: "Sign in to play this purchased track",
      code: "MUSIC_STREAM_AUTH_REQUIRED",
    };
  }
  const purchased = await userOwnsMusicPurchase(opts.userId, opts.track.id);
  if (!purchased) {
    return {
      ok: false,
      status: 403,
      error: "Purchase required to stream this track",
      code: "MUSIC_STREAM_PURCHASE_REQUIRED",
    };
  }
  return { ok: true };
}
