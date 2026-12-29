import { adminMusicGate, musicEnabled, publicMusicGate } from "../lib/musicFeature";
import { jamendoClientId } from "../lib/jamendoConfig";
/**
 * Flexa Music API
 *
 * Impression pipeline:
 *   Client  →  POST /api/music/impression  →  in-memory buffer
 *           →  flush every 60 s  →  DB upsert + milestone auto-credit
 *
 * Fraud guards (in-memory; move to Redis for multi-process scale):
 *   • Require listeningSeconds ≥ 30
 *   • Dedup: sessionId+trackId blocked for DEDUP_WINDOW_MS (30 min)
 *   • IP rate-limit: MAX_IP_IMPRESSIONS_PER_HOUR across all tracks
 *   • Bot UA patterns rejected
 */

import { Router } from "express";
import { db, promoWalletTable, walletTransactionsTable, notificationsTable, usersTable } from "@workspace/db";
import { sql as dsql, eq } from "drizzle-orm";
import { Readable } from "node:stream";
import { requireAdmin, requireAuth, optionalAuth, requireCardNotBlocked } from "../middlewares/auth";
import {
  assertCanStreamTrack,
  loadActiveTrackByStorageKey,
  loadActiveTrackForStream,
} from "../lib/musicStreamAccess";
import multer from "multer";
import {
  uploadMusicAudio,
  uploadMusicCover,
  deleteMusicFile,
  getStreamUrl,
  extractKey,
  isConfigured as wasabiConfigured,
  runPreflight,
} from "../lib/wasabi";
import { createHash, randomUUID } from "crypto";
import { convertAudioToMp3, needsConversion } from "../lib/audioConvert";
import { logger } from "../lib/logger";
import { validateMimeType } from "../lib/s3";
import {
  ARTIST_PLAN_DURATION_MS,
  ARTIST_PLAN_PRICE_CENTS,
  ARTIST_PLAN_PRICE_USD,
  allocateArtistPlanWallet,
  getArtistPlanState,
} from "../lib/artistPlan";
import { issueUploadProxyToken } from "../lib/uploadProxyTokens";
import { ensureMusicUploadClaimsTable } from "../lib/musicUploadClaims";
import { mixHomePicks } from "../lib/personalizedFeed";
import {
  evaluatePublish,
  openCopyrightDispute,
  scanTrackWithAudd,
  ensureMusicCopyrightTables,
} from "../lib/musicCopyrightService";
import {
  ArtistAgreementRequiredError,
  attachRecordingToAgreement,
  getActiveArtistAgreement,
  getAgreementPreviewPayload,
  requireActiveArtistAgreement,
  signArtistAgreement,
  requestAgreementTermination,
  ensureMusicArtistAgreementTables,
} from "../lib/musicArtistAgreement";
import { MUSIC_ARTIST_AGREEMENT_VERSION } from "../lib/musicArtistAgreementTemplate";

const router = Router();
router.use("/music", publicMusicGate);
// Existing per-route requireAdmin checks still apply to every read.
router.use("/admin/music", adminMusicGate);

const MUSIC_TRACK_SELECT = `mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.cover_url, mt.cover_storage_key,
             mt.audio_url, mt.storage_key, mt.duration_seconds, mt.type, mt.monetization_type,
             mt.price_usd, mt.is_featured, mt.play_count, mt.valid_impressions, mt.is_artist_verified,
             mt.total_impressions, mt.estimated_revenue_usd, mt.artist_user_id, mt.created_at, mt.lyrics,
             u.name AS uploader_name`;
// Support MP3, WAV, FLAC, AAC, M4A + images — up to 500 MB
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1500 * 1024 * 1024 } }); // 1.5 GB — covers WAV ~2 h; ffmpeg then converts to MP3

const CPM_USD           = 1.00;   // $1 per 1 000 valid impressions

// ── Dynamic music platform fee (DB-backed, 30 s TTL, default 20%) ─────────────
let _musicFeeCacheEntry: { value: number; expiresAt: number } | null = null;
async function getMusicPlatformFeePct(): Promise<number> {
  if (_musicFeeCacheEntry && Date.now() < _musicFeeCacheEntry.expiresAt) return _musicFeeCacheEntry.value;
  try {
    const [row] = await q<{ value: string }>(`SELECT value FROM platform_settings WHERE key = 'music_platform_fee_pct' LIMIT 1`);
    const parsed = row ? parseFloat(row.value) : NaN;
    const value = Number.isFinite(parsed) && parsed >= 0 && parsed <= 0.99 ? parsed : 0.20;
    _musicFeeCacheEntry = { value, expiresAt: Date.now() + 30_000 };
    return value;
  } catch { return 0.20; }
}
const MIN_LISTEN_SEC    = 30;     // must listen ≥ 30 s for a valid impression
const DEDUP_WINDOW_MS   = 30 * 60_000;   // 30 min per session+track
const MAX_IP_IMPRESSIONS_PER_HOUR = 15;
const HOUR_MS           = 3_600_000;
const FLUSH_INTERVAL_MS = 60_000; // flush buffer every 60 s
const MIN_WITHDRAW_USD  = 1.00;   // artist must have ≥ $1 to withdraw
// ── In-memory guards ─────────────────────────────────────────────────────────
/** key: `${sessionId}:${trackId}` → expiry timestamp */
const sessionDedup  = new Map<string, number>();
/** key: ipHash → { count, resetAt } */
const ipRateLimit   = new Map<string, { count: number; resetAt: number }>();
/** key: trackId → pending valid impression count */
const impressionBuffer = new Map<number, number>();

const BOT_UA_PATTERNS = [
  /bot/i, /crawler/i, /spider/i, /headless/i, /phantom/i,
  /selenium/i, /puppeteer/i, /playwright/i, /curl/i, /wget/i,
];
function isBot(ua: string): boolean {
  if (!ua || ua.length < 10) return true;
  return BOT_UA_PATTERNS.some(p => p.test(ua));
}
function hashIp(ip: string): string {
  return createHash("sha256").update(ip + "flexa-music-salt").digest("hex").slice(0, 16);
}
function cleanDedup() {
  const now = Date.now();
  for (const [k, exp] of sessionDedup) if (now > exp) sessionDedup.delete(k);
}

// ── Flush buffer to DB every 60 s ────────────────────────────────────────────
async function flushImpressions() {
  if (impressionBuffer.size === 0) return;
  const snapshot = new Map(impressionBuffer);
  impressionBuffer.clear();

  for (const [trackId, count] of snapshot) {
    try {
      // Get track + artist
      const rows = await q<{ id: number; artist_user_id: number | null; valid_impressions: number; title: string }>(
        `SELECT id, artist_user_id, valid_impressions, title
         FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`
      );
      if (!rows.length) continue;
      const track = rows[0];

      const prevValid  = track.valid_impressions ?? 0;
      const newValid   = prevValid + count;
      const revEstimate = parseFloat((count / 1000 * CPM_USD).toFixed(6));

      // Update track counters
      await q(`UPDATE music_tracks
               SET valid_impressions  = valid_impressions  + ${count},
                   total_impressions  = total_impressions  + ${count},
                   updated_at = NOW()
               WHERE id = ${trackId}`);

      // Upsert daily stats
      await q(`INSERT INTO music_ad_stats (track_id, date, raw_impressions, valid_impressions, estimated_revenue_usd, cpm)
               VALUES (${trackId}, CURRENT_DATE, ${count}, ${count}, ${revEstimate}, ${CPM_USD})
               ON CONFLICT (track_id, date) DO UPDATE SET
                 raw_impressions        = music_ad_stats.raw_impressions        + ${count},
                 valid_impressions      = music_ad_stats.valid_impressions      + ${count},
                 estimated_revenue_usd  = music_ad_stats.estimated_revenue_usd  + ${revEstimate},
                 updated_at = NOW()`);

      // ── Milestone crediting ───────────────────────────────────────────────
      if (track.artist_user_id) {
        const prevMilestone = Math.floor(prevValid / 1000);
        const newMilestone  = Math.floor(newValid  / 1000);
        const milestonesDue = newMilestone - prevMilestone;

        // ── 500-subscriber gate: artist must have ≥ 500 followers to earn ──
        const [artistRow] = await q<{ follower_count: number }>(
          `SELECT follower_count FROM users WHERE id = ${track.artist_user_id}`
        );
        const hasEnoughFollowers = (artistRow?.follower_count ?? 0) >= 500;

        if (milestonesDue > 0 && hasEnoughFollowers) {
          const earnedUsd = parseFloat((milestonesDue * CPM_USD).toFixed(2));
          const impressionsCredited = milestonesDue * 1000;

          // Credit artist wallet atomically
          await db.update(promoWalletTable)
            .set({ balanceUsd: dsql`${promoWalletTable.balanceUsd} + ${earnedUsd}`, updatedAt: new Date() })
            .where(eq(promoWalletTable.userId, track.artist_user_id));

          // Wallet transaction log
          await db.insert(walletTransactionsTable).values({
            userId:     track.artist_user_id,
            type:       "music_earnings",
            amountUsd:  earnedUsd,
            status:     "completed",
            note:       `🎵 Revni mizik — ${impressionsCredited.toLocaleString()} impressions · "${track.title}"`,
          } as any);

          // Music earnings log
          await q(
            `INSERT INTO music_earnings (artist_id, track_id, amount_usd, impressions_credited, milestone, description)
             VALUES (${track.artist_user_id}, ${trackId}, ${earnedUsd}, ${impressionsCredited}, ${newMilestone},
                     'Milestone ${newMilestone} — ${impressionsCredited} impressions · ${track.title.replace(/'/g, "''")}' )`
          );

          // Update confirmed revenue in daily stats
          await q(`UPDATE music_ad_stats
                   SET confirmed_revenue_usd = confirmed_revenue_usd + ${earnedUsd}
                   WHERE track_id = ${trackId} AND date = CURRENT_DATE`);

          // Push notification to artist (actorId = artist themselves for system events)
          await db.insert(notificationsTable).values({
            userId:  track.artist_user_id!,
            actorId: track.artist_user_id!,
            type:    "music_earning",
            message: `🎵 Ou fèk touche $${earnedUsd.toFixed(2)} sou "${track.title}" — ${impressionsCredited.toLocaleString()} impressions!`,
            isRead:  false,
          }).catch(() => {});

          logger.info({ trackId, artistId: track.artist_user_id, earnedUsd, milestonesDue }, "Music milestone credited");
        }
      }
    } catch (err: any) {
      logger.warn({ trackId, err: err?.message }, "Music flush error");
    }
  }
}

if (musicEnabled()) setInterval(flushImpressions, FLUSH_INTERVAL_MS);
// Clean dedup map every 5 min
if (musicEnabled()) setInterval(cleanDedup, 5 * 60_000);

type PixabayApiJson = { error?: string; hits?: unknown[]; totalHits?: number; };
type JamendoTracksResponse = { results?: Array<Record<string, unknown>>; };
type SponsoredAdListing = { boostVideoUrl?: string } & Record<string, unknown>;
type SponsoredAdPayload = { listing?: SponsoredAdListing | null };

// ── Raw SQL helper ────────────────────────────────────────────────────────────
async function q<T = Record<string, unknown>>(text: string): Promise<T[]> {
  const result = await db.execute(dsql.raw(text));
  return ((result as any).rows ?? result) as T[];
}
function esc(s: string): string { return s.replace(/'/g, "''"); }
function nullOr(v: unknown): string {
  if (v === null || v === undefined || v === "") return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return `'${esc(String(v))}'`;
}

type SqlExecutor = { execute: (query: any) => Promise<any> };

async function readArtistPlanState(userId: number, executor: SqlExecutor = db): Promise<ReturnType<typeof getArtistPlanState>> {
  const result = await executor.execute(dsql`
    SELECT
      u.subscription_plan,
      u.subscription_expires_at,
      (
        SELECT COUNT(*)::int
        FROM music_tracks mt
        WHERE mt.artist_user_id = u.id
      ) AS song_count
    FROM users u
    WHERE u.id = ${userId}
    LIMIT 1
  `);
  const row = ((result as any).rows ?? result)?.[0];
  if (!row) throw new Error("User not found");
  return getArtistPlanState({
    subscriptionPlan: row.subscription_plan,
    subscriptionExpiresAt: row.subscription_expires_at,
    songCount: Number(row.song_count ?? 0),
  });
}

function checkoutFrontendBase(): string {
  const candidates = [
    process.env.FRONTEND_URL,
    process.env.PUBLIC_BASE_URL,
    "https://flexamarket.com",
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
    } catch {
      // Try the next server-controlled candidate.
    }
  }
  return "https://flexamarket.com";
}

class ArtistPlanRequiredError extends Error {
  constructor(
    readonly songCount: number,
    readonly freeSongLimit: number,
  ) {
    super("ARTIST_PLAN_REQUIRED");
    this.name = "ArtistPlanRequiredError";
  }
}

class InvalidMusicUploadClaimError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidMusicUploadClaimError";
  }
}

async function insertArtistTrackWithAdmission(
  user: any,
  insertSql: string,
  claims?: { audioStorageKey: string; coverStorageKey?: string | null },
): Promise<any> {
  if (claims) await ensureMusicUploadClaimsTable();
  return db.transaction(async (tx) => {
    const isAdmin = Boolean(user?.isAdmin || user?.isSuperAdmin || user?.role === "admin");
    if (!isAdmin) {
      await tx.execute(dsql`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`);
      const state = await readArtistPlanState(user.id, tx as unknown as SqlExecutor);
      if (!state.canUpload) {
        throw new ArtistPlanRequiredError(state.songCount, state.freeSongLimit);
      }
    }

    const claimIds: number[] = [];
    if (claims) {
      const lockClaim = async (
        storageKey: string,
        expectedKind: "audio" | "cover",
        expectedPrefix: string,
      ) => {
        const result = await tx.execute(dsql`
          SELECT id, owner_user_id, storage_key, kind, content_type, consumed_at, expires_at
          FROM music_upload_claims
          WHERE storage_key = ${storageKey}
          FOR UPDATE
        `);
        const claim = result.rows[0] as {
          id: number;
          owner_user_id: number;
          storage_key: string;
          kind: string;
          content_type: string;
          consumed_at: Date | null;
          expires_at: Date;
        } | undefined;
        if (
          !claim ||
          claim.owner_user_id !== user.id ||
          claim.kind !== expectedKind ||
          claim.consumed_at ||
          new Date(claim.expires_at).getTime() <= Date.now() ||
          !claim.storage_key.startsWith(expectedPrefix) ||
          (expectedKind === "audio"
            ? !claim.content_type.startsWith("audio/")
            : !claim.content_type.startsWith("image/"))
        ) {
          throw new InvalidMusicUploadClaimError(
            `${expectedKind === "audio" ? "Audio" : "Cover"} upload is invalid, expired, already used, or belongs to another account.`,
          );
        }
        claimIds.push(claim.id);
      };

      await lockClaim(claims.audioStorageKey, "audio", "uploads/audio/");
      if (claims.coverStorageKey) {
        await lockClaim(claims.coverStorageKey, "cover", "uploads/images/");
      }
    }

    const result = await tx.execute(dsql.raw(insertSql));
    for (const claimId of claimIds) {
      await tx.execute(dsql`
        UPDATE music_upload_claims
        SET consumed_at = NOW()
        WHERE id = ${claimId} AND consumed_at IS NULL
      `);
    }
    return (((result as any).rows ?? result) as any[])?.[0];
  });
}

// ══════════════════════════════════════════════════════════════════════════════
// PUBLIC ENDPOINTS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Transform a raw DB row so the client always gets a playable URL.
 *
 * Wasabi bucket is PRIVATE — direct URLs require auth the browser can't add.
 * For any track that was uploaded to Wasabi (storage_key IS NOT NULL) we
 * replace audio_url with our same-origin range proxy:
 * GET /api/music/stream/{key}. Covers receive the same treatment through
 * /api/storage/wasabi-image so private Wasabi keys never leak into the UI.
 *
 * Legacy tracks (Replit Object Storage, storage_key IS NULL) keep their
 * /api/storage/objects/… path unchanged so they continue working.
 */
function toClientTrack(row: Record<string, unknown>) {
  const key = row.storage_key as string | null;
  const coverKey = row.cover_storage_key as string | null;
  // Legacy Cloudinary records retain their saved URL so existing published tracks
  // can keep playing. Every new upload is Wasabi-only.
  const isCld = key?.startsWith("cld:");
  // Always show the uploader's real account name (uploader_name) instead of
  // the manually-typed artist field so listeners see who actually uploaded the track.
  const displayArtist = (row.uploader_name as string | null) || (row.artist as string);
  return {
    ...row,
    artist: displayArtist,
    audio_url: key && !isCld ? `/api/music/stream/${key}` : row.audio_url,
    cover_url: coverKey && !coverKey.startsWith("cld:")
      ? `/api/storage/wasabi-image?key=${encodeURIComponent(coverKey)}`
      : row.cover_url,
    storage_key: undefined,
    cover_storage_key: undefined,
    uploader_name: undefined, // don't expose separately — already merged into artist
  };
}

/**
 * GET /api/music/sponsored-ad
 * Eligible Flexa Market promo for a music ad break. Always requires a verified
 * video creative with audio (never image-only). Proxies the same targeting
 * pool as /api/boost/random-video?requireAudio=1.
 */
router.get("/music/sponsored-ad", optionalAuth, async (req, res): Promise<void> => {
  try {
    const qs = new URLSearchParams();
    qs.set("requireAudio", "1");
    qs.set("videoOnly", "1");
    for (const key of ["exclude", "country", "state", "city", "allCountries"] as const) {
      const v = req.query[key];
      if (typeof v === "string" && v.trim()) qs.set(key, v.trim());
    }
    // Internal forward via same-process fetch is unavailable; rewrite query and
    // reuse the boost route by importing is heavy. Instead, issue a same-origin
    // relative call through the Express stack by mutating req and calling next
    // is awkward — so we redirect the client-facing contract to random-video
    // semantics by re-querying via HTTP against the local app when available,
    // falling back to a soft null. Production clients also hit random-video.
    const proto = String(req.headers["x-forwarded-proto"] ?? req.protocol ?? "http");
    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "127.0.0.1");
    const base = `${proto}://${host}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      "Cache-Control": "no-store",
    };
    const auth = req.headers.authorization;
    if (typeof auth === "string" && auth) headers.Authorization = auth;
    const cf = req.headers["cf-ipcountry"];
    if (typeof cf === "string" && cf) headers["cf-ipcountry"] = cf;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const upstream = await fetch(`${base}/api/boost/random-video?${qs.toString()}`, {
        headers,
        signal: controller.signal,
      });
      const data = (await upstream.json().catch(() => ({ listing: null }))) as SponsoredAdPayload;
      res.set("Cache-Control", "no-store");
      if (!upstream.ok) {
        res.status(200).json({ listing: null });
        return;
      }
      const listing = data?.listing ?? null;
      if (!listing?.boostVideoUrl) {
        res.status(200).json({ listing: null });
        return;
      }
      res.status(200).json({ listing });
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    logger.warn({ err }, "music/sponsored-ad failed");
    res.set("Cache-Control", "no-store");
    res.status(200).json({ listing: null });
  }
});

// GET /api/music — list tracks (+ legacy/monitor aliases /music/tracks|/music/home)
async function listMusicTracks(req: any, res: any): Promise<void> {
  try {
    const { genre, artist, search, featured, limit = "50", offset = "0" } = req.query as Record<string, string>;
    let where = "WHERE is_active = TRUE";
    if (genre)    where += ` AND genre = '${esc(genre)}'`;
    if (featured === "1") where += " AND is_featured = TRUE";
    if (artist)   where += ` AND artist ILIKE '%${esc(artist)}%'`;
    if (search) {
      const s = esc(search);
      where += ` AND (title ILIKE '%${s}%' OR artist ILIKE '%${s}%' OR album ILIKE '%${s}%')`;
    }
    const rows = await q(
      `SELECT mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.cover_url, mt.cover_storage_key, mt.audio_url, mt.storage_key,
              mt.duration_seconds, mt.type, mt.monetization_type, mt.price_usd,
              mt.is_featured, mt.play_count, mt.valid_impressions, mt.is_artist_verified,
              mt.total_impressions, mt.estimated_revenue_usd, mt.artist_user_id, mt.created_at,
              mt.lyrics,
              u.name AS uploader_name
       FROM music_tracks mt
       LEFT JOIN users u ON u.id = mt.artist_user_id
       ${where}
       ORDER BY mt.is_featured DESC, mt.play_count DESC, mt.created_at DESC
       LIMIT ${Math.min(Number(limit)||50, 200)} OFFSET ${Number(offset)||0}`
    );
    res.json({ tracks: rows.map(toClientTrack) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
}
router.get(["/music", "/music/tracks", "/music/home"], listMusicTracks);

// GET /api/music/purchased — list track IDs the authenticated user has bought
// ⚠️ Named route — MUST be before /music/:id wildcard
router.get("/music/purchased", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const rows = await q<{ track_id: number }>(
      `SELECT track_id FROM music_purchases WHERE user_id = ${req.user.id}`
    );
    res.json({ purchasedIds: rows.map(r => r.track_id) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// GET /api/music/playlists — public/featured catalog (+ optional mine via auth header)
router.get("/music/playlists", optionalAuth, async (req, res): Promise<void> => {
  try {
    const { featured, search, mine, limit = "50", offset = "0" } = req.query as Record<string, string>;
    let where = "WHERE (p.is_featured = TRUE OR COALESCE(p.is_public, FALSE) = TRUE)";
    if (featured === "1") where = "WHERE p.is_featured = TRUE";
    if (mine === "1" && req.userId) {
      where = `WHERE p.created_by = ${req.userId}`;
    } else if (req.userId && mine !== "0") {
      // Public/featured OR owned by the viewer
      where = `WHERE (p.is_featured = TRUE OR COALESCE(p.is_public, FALSE) = TRUE OR p.created_by = ${req.userId})`;
      if (featured === "1") where = "WHERE p.is_featured = TRUE";
    }
    if (search?.trim()) {
      const s = esc(search.trim());
      where += ` AND (p.title ILIKE '%${s}%' OR COALESCE(p.description,'') ILIKE '%${s}%')`;
    }
    const playlists = await q(`
      SELECT p.id, p.title, p.description, p.cover_url, p.is_featured, p.is_trending,
             COALESCE(p.is_public, FALSE) AS is_public, p.created_by,
             p.created_at, COUNT(pt.track_id)::int AS track_count
      FROM music_playlists p
      LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id
      ${where}
      GROUP BY p.id
      ORDER BY p.is_featured DESC, p.is_trending DESC, p.updated_at DESC
      LIMIT ${Math.min(Number(limit) || 50, 100)} OFFSET ${Number(offset) || 0}
    `);
    res.json({ playlists }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ── Listener-owned playlists (CRUD) ───────────────────────────────────────────
router.get("/music/me/playlists", requireAuth, async (req: any, res) => {
  try {
    const playlists = await q(`
      SELECT p.id, p.title, p.description, p.cover_url, p.is_featured, p.is_trending,
             COALESCE(p.is_public, FALSE) AS is_public, p.created_by,
             p.created_at, p.updated_at, COUNT(pt.track_id)::int AS track_count
      FROM music_playlists p
      LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id
      WHERE p.created_by = ${req.user.id}
      GROUP BY p.id
      ORDER BY p.updated_at DESC
      LIMIT 200
    `);
    res.json({ playlists });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.post("/music/me/playlists", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const title = String(req.body?.title || "").trim();
    if (!title || title.length > 120) {
      res.status(400).json({ error: "title required (max 120 chars)" });
      return;
    }
    const description = String(req.body?.description || "").trim().slice(0, 2000) || null;
    const cover_url = req.body?.cover_url ? String(req.body.cover_url).slice(0, 2000) : null;
    const is_public = req.body?.is_public === true || req.body?.is_public === "true";
    const [playlist] = await q(`
      INSERT INTO music_playlists (title, description, cover_url, is_public, created_by, is_featured, is_trending)
      VALUES (${nullOr(title)}, ${nullOr(description)}, ${nullOr(cover_url)}, ${is_public}, ${req.user.id}, FALSE, FALSE)
      RETURNING id, title, description, cover_url, is_featured, is_trending,
                COALESCE(is_public, FALSE) AS is_public, created_by, created_at, updated_at
    `);
    res.status(201).json({ playlist: { ...playlist, track_count: 0 } });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.patch("/music/me/playlists/:id", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const [owned] = await q(`SELECT id FROM music_playlists WHERE id = ${id} AND created_by = ${req.user.id}`);
    if (!owned) { res.status(404).json({ error: "Playlist not found" }); return; }
    const sets: string[] = ["updated_at = NOW()"];
    if (req.body?.title !== undefined) {
      const title = String(req.body.title || "").trim();
      if (!title || title.length > 120) { res.status(400).json({ error: "invalid title" }); return; }
      sets.push(`title = ${nullOr(title)}`);
    }
    if (req.body?.description !== undefined) {
      sets.push(`description = ${nullOr(String(req.body.description || "").trim().slice(0, 2000) || null)}`);
    }
    if (req.body?.cover_url !== undefined) {
      sets.push(`cover_url = ${nullOr(req.body.cover_url ? String(req.body.cover_url).slice(0, 2000) : null)}`);
    }
    if (req.body?.is_public !== undefined) {
      sets.push(`is_public = ${req.body.is_public === true || req.body.is_public === "true"}`);
    }
    const [playlist] = await q(`
      UPDATE music_playlists SET ${sets.join(", ")} WHERE id = ${id}
      RETURNING id, title, description, cover_url, is_featured, is_trending,
                COALESCE(is_public, FALSE) AS is_public, created_by, created_at, updated_at
    `);
    res.json({ playlist });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.delete("/music/me/playlists/:id", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const result = await q(`DELETE FROM music_playlists WHERE id = ${id} AND created_by = ${req.user.id} RETURNING id`);
    if (!result.length) { res.status(404).json({ error: "Playlist not found" }); return; }
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.post("/music/me/playlists/:id/tracks", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const trackId = Number(req.body?.trackId ?? req.body?.track_id);
    if (!Number.isFinite(trackId)) { res.status(400).json({ error: "trackId required" }); return; }
    const [owned] = await q(`SELECT id FROM music_playlists WHERE id = ${id} AND created_by = ${req.user.id}`);
    if (!owned) { res.status(404).json({ error: "Playlist not found" }); return; }
    const [track] = await q(`SELECT id FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`);
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    const [maxPos] = await q<{ m: number }>(`SELECT COALESCE(MAX(position), -1)::int AS m FROM music_playlist_tracks WHERE playlist_id = ${id}`);
    const position = Number(maxPos?.m ?? -1) + 1;
    await q(`
      INSERT INTO music_playlist_tracks (playlist_id, track_id, position)
      VALUES (${id}, ${trackId}, ${position})
      ON CONFLICT (playlist_id, track_id) DO NOTHING
    `);
    await q(`UPDATE music_playlists SET updated_at = NOW() WHERE id = ${id}`);
    res.status(201).json({ ok: true, position });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.delete("/music/me/playlists/:id/tracks/:trackId", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const trackId = Number(req.params.trackId);
    const [owned] = await q(`SELECT id FROM music_playlists WHERE id = ${id} AND created_by = ${req.user.id}`);
    if (!owned) { res.status(404).json({ error: "Playlist not found" }); return; }
    await q(`DELETE FROM music_playlist_tracks WHERE playlist_id = ${id} AND track_id = ${trackId}`);
    // Compact positions
    await q(`
      WITH ordered AS (
        SELECT id, ROW_NUMBER() OVER (ORDER BY position ASC, added_at ASC) - 1 AS new_pos
        FROM music_playlist_tracks WHERE playlist_id = ${id}
      )
      UPDATE music_playlist_tracks pt SET position = ordered.new_pos
      FROM ordered WHERE pt.id = ordered.id
    `);
    await q(`UPDATE music_playlists SET updated_at = NOW() WHERE id = ${id}`);
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

router.put("/music/me/playlists/:id/reorder", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const trackIds = Array.isArray(req.body?.trackIds) ? req.body.trackIds.map(Number).filter(Number.isFinite) : [];
    if (!trackIds.length) { res.status(400).json({ error: "trackIds required" }); return; }
    const [owned] = await q(`SELECT id FROM music_playlists WHERE id = ${id} AND created_by = ${req.user.id}`);
    if (!owned) { res.status(404).json({ error: "Playlist not found" }); return; }
    for (let i = 0; i < trackIds.length; i++) {
      await q(`UPDATE music_playlist_tracks SET position = ${i} WHERE playlist_id = ${id} AND track_id = ${trackIds[i]}`);
    }
    await q(`UPDATE music_playlists SET updated_at = NOW() WHERE id = ${id}`);
    res.json({ ok: true });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

// GET /api/music/playlists/:id — playlist detail + ordered tracks
router.get("/music/playlists/:id", optionalAuth, async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) {
      res.status(400).json({ error: "invalid id" });
      return;
    }
    const [playlist] = await q(`
      SELECT p.id, p.title, p.description, p.cover_url, p.is_featured, p.is_trending,
             COALESCE(p.is_public, FALSE) AS is_public, p.created_by, p.created_at,
             COUNT(pt.track_id)::int AS track_count
      FROM music_playlists p
      LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id
      WHERE p.id = ${id}
      GROUP BY p.id
    `);
    if (!playlist) { res.status(404).json({ error: "Playlist not found" }); return; }
    const isOwner = req.userId && Number(playlist.created_by) === req.userId;
    const isPublic = playlist.is_featured || playlist.is_public;
    if (!isPublic && !isOwner && !(req as any).user?.isAdmin && !(req as any).user?.isSuperAdmin) {
      res.status(403).json({ error: "This playlist is private", code: "PLAYLIST_PRIVATE" });
      return;
    }
    const rows = await q(`
      SELECT mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.cover_url, mt.cover_storage_key,
             mt.audio_url, mt.storage_key, mt.duration_seconds, mt.type, mt.monetization_type,
             mt.price_usd, mt.is_featured, mt.play_count, mt.valid_impressions, mt.is_artist_verified,
             mt.total_impressions, mt.estimated_revenue_usd, mt.artist_user_id, mt.created_at, mt.lyrics,
             u.name AS uploader_name, pt.position
      FROM music_playlist_tracks pt
      JOIN music_tracks mt ON mt.id = pt.track_id AND mt.is_active = TRUE
      LEFT JOIN users u ON u.id = mt.artist_user_id
      WHERE pt.playlist_id = ${id}
      ORDER BY pt.position ASC, pt.added_at ASC
    `);
    res.json({ playlist, tracks: rows.map(toClientTrack) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// GET /api/music/library — authenticated user's liked tracks (Favorites / Library)
router.get("/music/library", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const rows = await q(`
      SELECT mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.cover_url, mt.cover_storage_key,
             mt.audio_url, mt.storage_key, mt.duration_seconds, mt.type, mt.monetization_type,
             mt.price_usd, mt.is_featured, mt.play_count, mt.valid_impressions, mt.is_artist_verified,
             mt.total_impressions, mt.estimated_revenue_usd, mt.artist_user_id, mt.created_at, mt.lyrics,
             u.name AS uploader_name, ml.created_at AS liked_at
      FROM music_likes ml
      JOIN music_tracks mt ON mt.id = ml.track_id AND mt.is_active = TRUE
      LEFT JOIN users u ON u.id = mt.artist_user_id
      WHERE ml.user_id = ${req.user.id}
      ORDER BY ml.created_at DESC
      LIMIT 200
    `);
    res.json({ tracks: rows.map(toClientTrack) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// GET /api/music/me/history — listening history from music_play_events (server truth)
router.get("/music/me/history", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = await q(`
      SELECT DISTINCT ON (mt.id)
             ${MUSIC_TRACK_SELECT},
             pe.listened_ms, pe.created_at AS listened_at
      FROM music_play_events pe
      JOIN music_tracks mt ON mt.id = pe.track_id AND mt.is_active = TRUE
      LEFT JOIN users u ON u.id = mt.artist_user_id
      WHERE pe.user_id = ${req.user.id}
      ORDER BY mt.id, pe.created_at DESC
      LIMIT ${limit}
    `);
    // Re-sort by most recent listen for client UX (DISTINCT ON forces mt.id order).
    const tracks = rows
      .map((r: any) => ({ ...toClientTrack(r), listened_at: r.listened_at, listened_ms: r.listened_ms }))
      .sort((a: any, b: any) => String(b.listened_at || "").localeCompare(String(a.listened_at || "")));
    res.json({ tracks });
    return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

/**
 * GET /api/music/personalized — "For You" mix (7 interest / 2 popular / 1 recent per 10).
 * Named route MUST stay before /music/:id.
 */
router.get("/music/personalized", requireAuth, async (req: any, res): Promise<void> => {
  try {
    res.set("Cache-Control", "private, no-store");
    const uid = Number(req.user.id);
    const since = new Date(Date.now() - 90 * 86400000).toISOString();

    const [likeRows, histRows] = await Promise.all([
      q<{ genre: string | null; artist: string | null }>(`
        SELECT mt.genre, mt.artist
        FROM music_likes ml
        JOIN music_tracks mt ON mt.id = ml.track_id AND mt.is_active = TRUE
        WHERE ml.user_id = ${uid}
        ORDER BY ml.created_at DESC
        LIMIT 40
      `),
      q<{ genre: string | null; artist: string | null }>(`
        SELECT mt.genre, mt.artist
        FROM music_play_events pe
        JOIN music_tracks mt ON mt.id = pe.track_id AND mt.is_active = TRUE
        WHERE pe.user_id = ${uid} AND pe.created_at >= '${since}'
        ORDER BY pe.created_at DESC
        LIMIT 60
      `),
    ]);

    const genreWeights = new Map<string, number>();
    const artistWeights = new Map<string, number>();
    for (const [rows, w] of [
      [likeRows, 4],
      [histRows, 1],
    ] as const) {
      for (const r of rows) {
        const g = (r.genre || "").trim();
        const a = (r.artist || "").trim();
        if (g) genreWeights.set(g, Math.min(18, (genreWeights.get(g) ?? 0) + w));
        if (a) artistWeights.set(a, Math.min(18, (artistWeights.get(a) ?? 0) + w));
      }
    }

    const topGenres = [...genreWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g]) => g);
    const topArtists = [...artistWeights.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a]) => a);

    const matchClauses: string[] = [];
    if (topGenres.length) {
      matchClauses.push(`mt.genre IN (${topGenres.map((g) => `'${esc(g)}'`).join(",")})`);
    }
    if (topArtists.length) {
      matchClauses.push(
        `(${topArtists.map((a) => `mt.artist ILIKE '${esc(a)}'`).join(" OR ")})`,
      );
    }

    const [matchedRows, popularRows, recentRows] = await Promise.all([
      matchClauses.length
        ? q(`
            SELECT ${MUSIC_TRACK_SELECT}
            FROM music_tracks mt
            LEFT JOIN users u ON u.id = mt.artist_user_id
            WHERE mt.is_active = TRUE
              AND (${matchClauses.join(" OR ")})
            ORDER BY mt.play_count DESC, mt.created_at DESC
            LIMIT 60
          `)
        : Promise.resolve([]),
      q(`
        SELECT ${MUSIC_TRACK_SELECT}
        FROM music_tracks mt
        LEFT JOIN users u ON u.id = mt.artist_user_id
        WHERE mt.is_active = TRUE
        ORDER BY mt.play_count DESC, mt.valid_impressions DESC, mt.created_at DESC
        LIMIT 20
      `),
      q(`
        SELECT ${MUSIC_TRACK_SELECT}
        FROM music_tracks mt
        LEFT JOIN users u ON u.id = mt.artist_user_id
        WHERE mt.is_active = TRUE
        ORDER BY mt.created_at DESC, mt.id DESC
        LIMIT 20
      `),
    ]);

    const scoreMatch = (row: any) =>
      (genreWeights.get(String(row.genre || "").trim()) ?? 0) +
      (artistWeights.get(String(row.artist || "").trim()) ?? 0) +
      (row.is_featured ? 2 : 0);

    const matched = matchedRows
      .map((r: any) => ({ id: Number(r.id), score: scoreMatch(r), row: r }))
      .sort((a, b) => b.score - a.score || Number(b.row.play_count || 0) - Number(a.row.play_count || 0));

    const wrap = (row: any) => ({ id: Number(row.id), row });
    const mixed = mixHomePicks(
      matched.map((m) => wrap(m.row)),
      popularRows.map(wrap),
      recentRows.map(wrap),
    );

    res.json({
      tracks: mixed.map((m) => toClientTrack(m.row)).slice(0, 20),
      signals: {
        genres: topGenres,
        artists: topArtists,
      },
    });
  } catch (err: any) {
    req.log?.error?.({ err }, "GET /music/personalized ERROR");
    if (!res.headersSent) res.status(500).json({ error: "Failed to load personalized music" });
  }
});

// POST /api/music/impression — valid listen impression (≥30s) with fraud guards
router.post("/music/impression", optionalAuth, async (req, res): Promise<void> => {
  try {
    const trackId = Number(req.body?.trackId);
    const sessionId = String(req.body?.sessionId || "").trim().slice(0, 80);
    const listeningSeconds = Math.max(0, Number(req.body?.listeningSeconds) || 0);
    if (!trackId || !sessionId) {
      res.status(400).json({ error: "trackId and sessionId required" });
      return;
    }
    if (listeningSeconds < MIN_LISTEN_SEC) {
      res.json({ accepted: false, reason: "below_threshold" });
      return;
    }
    const ua = String(req.headers["user-agent"] || "");
    if (isBot(ua)) {
      res.status(403).json({ error: "Bot traffic rejected", code: "MUSIC_IMPRESSION_BOT" });
      return;
    }
    cleanDedup();
    const dedupKey = `${sessionId}:${trackId}`;
    if (sessionDedup.has(dedupKey)) {
      res.json({ accepted: false, reason: "duplicate" });
      return;
    }
    const ip = hashIp(String(req.ip || req.headers["x-forwarded-for"] || "unknown"));
    const bucket = ipRateLimit.get(ip);
    const now = Date.now();
    if (bucket && now < bucket.resetAt && bucket.count >= MAX_IP_IMPRESSIONS_PER_HOUR) {
      res.status(429).json({ error: "Too many impressions", code: "MUSIC_IMPRESSION_RATE" });
      return;
    }
    if (!bucket || now >= (bucket?.resetAt ?? 0)) {
      ipRateLimit.set(ip, { count: 1, resetAt: now + HOUR_MS });
    } else {
      bucket.count += 1;
    }
    const [track] = await q(`SELECT id FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`);
    if (!track) {
      res.status(404).json({ error: "Track not found" });
      return;
    }
    sessionDedup.set(dedupKey, now + DEDUP_WINDOW_MS);
    impressionBuffer.set(trackId, (impressionBuffer.get(trackId) ?? 0) + 1);
    res.json({ accepted: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// GET /api/music/:id/download — purchase-gated download (sale tracks)
router.get("/music/:id/download", optionalAuth, async (req, res): Promise<void> => {
  try {
    const trackId = Number(req.params.id);
    const trackRow = await loadActiveTrackForStream(trackId);
    if (!trackRow) {
      res.status(404).json({ error: "Track not found" });
      return;
    }
    const access = await assertCanStreamTrack({
      track: trackRow,
      userId: req.userId ?? null,
      isStaff: Boolean((req as any).user?.isAdmin || (req as any).user?.isSuperAdmin),
    });
    if (!access.ok) {
      res.status(access.status).json({ error: access.error, code: access.code });
      return;
    }
    const key = trackRow.storage_key ?? extractKey(trackRow.audio_url as string);
    if (!key) {
      res.status(404).json({ error: "No storage key" });
      return;
    }
    // Prefer same-origin stream proxy (Range) over leaking signed hotlinks.
    if (/^(?:uploads|music)\/audio\//.test(key)) {
      res.redirect(302, `/api/music/stream/${key}`);
      return;
    }
    const url = await getStreamUrl(key);
    res.redirect(302, url);
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// GET /api/music/artist/stats — honest per-track impression stats (no fabricated numbers)
router.get("/music/artist/stats", requireAuth, async (req: any, res) => {
  try {
    const userId = req.user.id;
    const tracks = await q(`
      SELECT id, title, artist, cover_url, genre, valid_impressions, total_impressions,
             play_count, is_active, created_at, COALESCE(estimated_revenue_usd, 0) AS estimated_revenue_usd
      FROM music_tracks
      WHERE artist_user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 200
    `);
    const daily = await q(`
      SELECT track_id, to_char(date, 'YYYY-MM-DD') AS date,
             COALESCE(valid_impressions, 0)::int AS valid_impressions,
             COALESCE(estimated_revenue_usd, 0)::float AS estimated_revenue_usd,
             COALESCE(confirmed_revenue_usd, 0)::float AS confirmed_revenue_usd
      FROM music_ad_stats
      WHERE track_id IN (SELECT id FROM music_tracks WHERE artist_user_id = ${userId})
        AND date >= CURRENT_DATE - INTERVAL '30 days'
      ORDER BY date DESC
    `).catch(() => []);
    const impressions = tracks.reduce((s: number, t: any) => s + Number(t.valid_impressions || 0), 0);
    const estimated = tracks.reduce((s: number, t: any) => s + Number(t.estimated_revenue_usd || 0), 0);
    res.json({
      tracks,
      daily,
      totals: {
        impressions,
        estimated,
        confirmed: 0,
        cpm: CPM_USD,
      },
      freeLaunch: true,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// GET /api/music/artist/earnings — ledger + free-launch honesty (no fake balance)
router.get("/music/artist/earnings", requireAuth, async (req: any, res) => {
  try {
    const userId = req.user.id;
    const earnings = await q(`
      SELECT e.id, e.amount_usd, e.impressions_credited, e.milestone, e.description, e.created_at,
             mt.title AS track_title, mt.artist AS track_artist, mt.cover_url
      FROM music_earnings e
      LEFT JOIN music_tracks mt ON mt.id = e.track_id
      WHERE e.artist_id = ${userId}
      ORDER BY e.created_at DESC
      LIMIT 100
    `).catch(() => []);
    const monthly = await q(`
      SELECT to_char(date_trunc('month', created_at), 'YYYY-MM-01') AS month,
             COALESCE(SUM(amount_usd), 0)::text AS total_usd,
             COALESCE(SUM(impressions_credited), 0)::text AS total_impressions
      FROM music_earnings
      WHERE artist_id = ${userId}
      GROUP BY 1
      ORDER BY 1 DESC
      LIMIT 24
    `).catch(() => []);
    const sales = await q<{
      id: number;
      created_at: string;
      track_title: string;
      cover_url: string | null;
      amount_usd: string | number;
      artist_amount_usd: string | number;
      buyer_name: string | null;
    }>(`
      SELECT p.id, p.created_at, mt.title AS track_title, mt.cover_url,
             p.amount_usd, p.artist_amount_usd, u.name AS buyer_name
      FROM music_purchases p
      JOIN music_tracks mt ON mt.id = p.track_id
      LEFT JOIN users u ON u.id = p.user_id
      WHERE mt.artist_user_id = ${userId}
      ORDER BY p.created_at DESC
      LIMIT 100
    `).catch((): Array<{
      id: number;
      created_at: string;
      track_title: string;
      cover_url: string | null;
      amount_usd: string | number;
      artist_amount_usd: string | number;
      buyer_name: string | null;
    }> => []);
    const salesTotals = {
      totalSales: sales.length,
      totalRevenue: sales.reduce((s, r) => s + Number(r.artist_amount_usd || 0), 0),
    };
    const [bal] = await q<{ bal: string }>(`
      SELECT COALESCE(SUM(amount_usd), 0)::text AS bal FROM music_earnings WHERE artist_id = ${userId}
    `).catch(() => [{ bal: "0" }]);
    const [followers] = await q<{ c: string }>(`
      SELECT COUNT(*)::text AS c FROM music_follows WHERE artist_user_id = ${userId}
    `).catch(() => [{ c: "0" }]);
    // Free-launch: never fabricate withdrawable wallet balance from ads that are inactive.
    res.json({
      earnings,
      monthly,
      sales,
      salesTotals,
      musicEarningsBalance: Number(bal?.bal ?? 0),
      minWithdraw: MIN_WITHDRAW_USD,
      followerCount: Number(followers?.c ?? 0),
      freeLaunch: true,
      monetizationActive: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// POST /api/music/artist/withdraw — blocked during free-launch (no charges / wallet in native)
router.post("/music/artist/withdraw", requireAuth, async (_req: any, res): Promise<void> => {
  res.status(403).json({
    error: "Music payouts are paused during the free-launch phase. Super Admin approval required.",
    code: "MUSIC_WITHDRAW_FREE_LAUNCH",
    freeLaunch: true,
  });
});

// GET /api/music/artist/plan — authoritative upload eligibility and plan state.
// Named route must stay before /music/:id.
router.get("/music/artist/plan", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const state = await readArtistPlanState(req.user.id);
    const agreement = await getActiveArtistAgreement(req.user.id);
    res.json({
      ...state,
      canUpload: req.user.isAdmin || req.user.isSuperAdmin || state.canUpload,
      priceUsd: ARTIST_PLAN_PRICE_USD,
      licensingAgreement: {
        requiredVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
        signed: !!agreement,
        agreementId: agreement ? (agreement as any).agreement_id : null,
        expiresAt: agreement ? (agreement as any).expires_at : null,
        verificationId: agreement ? (agreement as any).verification_id : null,
      },
    });
  } catch (err: any) {
    req.log.error({ err, userId: req.user?.id }, "Artist Plan status failed");
    res.status(500).json({ error: "We can't verify the Artist Plan right now. Try again." }); return;
  }
});

// GET /api/music/artist/licensing-agreement — contract v1.0 preview + eligibility hints
router.get("/music/artist/licensing-agreement", requireAuth, async (req: any, res): Promise<void> => {
  try {
    await ensureMusicArtistAgreementTables();
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id));
    if (!user) { res.status(404).json({ error: "User not found" }); return; }
    let kycStatus: string | null = null;
    try {
      const { rows } = await db.execute(dsql`SELECT kyc_status FROM users WHERE id = ${req.user.id} LIMIT 1`);
      kycStatus = (rows?.[0] as any)?.kyc_status ?? null;
    } catch { /* column may be absent in some envs */ }
    const active = await getActiveArtistAgreement(req.user.id);
    res.json({
      ...getAgreementPreviewPayload({
        id: user.id,
        name: user.name,
        email: user.email,
        country: user.country,
        location: user.location,
        dateOfBirth: user.dateOfBirth,
        kycStatus,
      }),
      activeAgreement: active
        ? {
            agreementId: (active as any).agreement_id,
            verificationId: (active as any).verification_id,
            contractVersion: (active as any).contract_version,
            effectiveDate: (active as any).effective_date,
            expiresAt: (active as any).expires_at,
            integrityHash: (active as any).integrity_hash,
            signedAt: (active as any).signature_date,
          }
        : null,
    });
    return;
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Could not load agreement" });
    return;
  }
});

// GET /api/music/artist/licensing-agreement/copy — executed agreement body (signer only)
router.get("/music/artist/licensing-agreement/copy", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const active = await getActiveArtistAgreement(req.user.id);
    if (!active) {
      res.status(404).json({ error: "ARTIST_AGREEMENT_REQUIRED" });
      return;
    }
    res.json({
      agreementId: (active as any).agreement_id,
      verificationId: (active as any).verification_id,
      contractVersion: (active as any).contract_version,
      integrityHash: (active as any).integrity_hash,
      renderedBody: (active as any).rendered_body,
      signatureDate: (active as any).signature_date,
      expiresAt: (active as any).expires_at,
    });
    return;
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
    return;
  }
});

// POST /api/music/artist/licensing-agreement/sign — electronic acceptance
router.post("/music/artist/licensing-agreement/sign", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const body = req.body ?? {};
    const signed = await signArtistAgreement({
      userId: req.user.id,
      artistLegalName: String(body.artistLegalName || ""),
      artistName: String(body.artistName || ""),
      artistEmail: String(body.artistEmail || req.user.email || ""),
      artistCountry: String(body.artistCountry || ""),
      artistAddress: typeof body.artistAddress === "string" ? body.artistAddress : "",
      artistSignature: String(body.artistSignature || ""),
      confirmAge18: !!body.confirmAge18,
      confirmReadUnderstood: !!body.confirmReadUnderstood,
      confirmAuthority: !!body.confirmAuthority,
      confirmNoPerStreamPromise: !!body.confirmNoPerStreamPromise,
      confirmAuddNotOwnership: !!body.confirmAuddNotOwnership,
      discloseExistingDeals: typeof body.discloseExistingDeals === "string" ? body.discloseExistingDeals : "",
      ip: req.ip || req.headers["x-forwarded-for"] || null,
      userAgent: req.headers["user-agent"] || null,
    });
    res.status(201).json({
      ok: true,
      agreement: {
        agreementId: (signed as any).agreement_id,
        verificationId: (signed as any).verification_id,
        contractVersion: (signed as any).contract_version,
        integrityHash: (signed as any).integrity_hash,
        expiresAt: (signed as any).expires_at,
        effectiveDate: (signed as any).effective_date,
      },
    });
    return;
  } catch (err: any) {
    res.status(400).json({ error: err?.message ?? "Could not sign agreement" });
    return;
  }
});

// POST /api/music/artist/licensing-agreement/terminate — 30-day notice (§17)
router.post("/music/artist/licensing-agreement/terminate", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const result = await requestAgreementTermination(req.user.id, 30);
    res.json({ ok: true, ...result });
    return;
  } catch (err: any) {
    res.status(400).json({ error: err?.message ?? "Could not request termination" });
    return;
  }
});

// POST /api/music/artist/subscribe — create a server-priced Stripe checkout.
router.post("/music/artist/subscribe", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const state = await readArtistPlanState(req.user.id);
    if (state.isArtistPlan) {
      res.json({ alreadyActive: true, isArtistPlan: true, expiresAt: state.expiresAt }); return;
    }

    const { getStripeClient } = await import("../lib/stripeClient");
    const { getOrCreateStripeCustomer } = await import("../lib/stripeCustomer");
    const { modernCheckoutSessionExtras } = await import("../lib/stripePaymentCapabilities");
    const stripe = await getStripeClient();
    const baseUrl = checkoutFrontendBase();
    const [artistUser] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id));
    const customerId = artistUser
      ? await getOrCreateStripeCustomer(stripe, {
        id: artistUser.id,
        email: artistUser.email,
        name: artistUser.name,
        stripeCustomerId: artistUser.stripeCustomerId,
      })
      : undefined;
    const modern = customerId
      ? modernCheckoutSessionExtras({ customerId, allowSaveCard: true })
      : { payment_method_types: ["card", "link"] as ("card" | "link")[] };
    const session = await stripe.checkout.sessions.create({
      ...modern,
      mode: "payment",
      client_reference_id: String(req.user.id),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: ARTIST_PLAN_PRICE_CENTS,
          product_data: {
            name: "Flexa Music — Plan Artis",
            description: "Telechaje mizik san limit pandan 1 an",
          },
        },
      }],
      metadata: {
        type: "artist_plan",
        userId: String(req.user.id),
        priceUsd: String(ARTIST_PLAN_PRICE_USD),
      },
      success_url: `${baseUrl}/music?plan=activated&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/music?plan=cancelled`,
    });

    if (!session.url) {
      throw new Error("Stripe did not return a checkout URL");
    }
    const checkoutUrl = new URL(session.url);
    if (checkoutUrl.protocol !== "https:" || !(
      checkoutUrl.hostname === "checkout.stripe.com" ||
      checkoutUrl.hostname.endsWith(".checkout.stripe.com")
    )) {
      throw new Error("Stripe returned an invalid checkout URL");
    }
    res.json({ url: checkoutUrl.toString(), sessionId: session.id });
  } catch (err: any) {
    req.log.error({ err, userId: req.user?.id }, "Artist Plan Stripe checkout failed");
    res.status(500).json({ error: "We can't open card checkout right now. Try again." }); return;
  }
});

// POST /api/music/artist/subscribe/wallet — deduct and activate atomically.
router.post("/music/artist/subscribe/wallet", requireAuth, requireCardNotBlocked, async (req: any, res): Promise<void> => {
  const userId = req.user.id as number;
  try {
    const paymentRef = `artist-plan-wallet-${userId}-${randomUUID()}`;
    const outcome = await db.transaction(async (tx) => {
      const userResult = await tx.execute(dsql`
        SELECT subscription_plan, subscription_expires_at
        FROM users
        WHERE id = ${userId}
        FOR UPDATE
      `);
      const userRow = ((userResult as any).rows ?? userResult)?.[0];
      if (!userRow) return { code: "not_found" as const };

      const current = getArtistPlanState({
        subscriptionPlan: userRow.subscription_plan,
        subscriptionExpiresAt: userRow.subscription_expires_at,
        songCount: 0,
      });
      if (current.isArtistPlan) {
        return { code: "already_active" as const, expiresAt: current.expiresAt };
      }

      const walletResult = await tx.execute(dsql`
        SELECT balance_usd, promo_balance, first_recharge_done
        FROM promo_wallets
        WHERE user_id = ${userId}
        FOR UPDATE
      `);
      const wallet = ((walletResult as any).rows ?? walletResult)?.[0];
      const allocation = allocateArtistPlanWallet({
        balanceUsd: Number(wallet?.balance_usd ?? 0),
        promoBalance: Number(wallet?.promo_balance ?? 0),
        firstRechargeDone: Boolean(wallet?.first_recharge_done),
      });
      if (!allocation.ok) {
        return {
          code: "insufficient" as const,
          promoBalance: allocation.promoAvailable,
          realBalance: allocation.realAvailable,
        };
      }

      await tx.update(promoWalletTable)
        .set({
          promoBalance: dsql`${promoWalletTable.promoBalance} - ${allocation.promoUsed}`,
          balanceUsd: dsql`${promoWalletTable.balanceUsd} - ${allocation.realUsed}`,
          updatedAt: new Date(),
        })
        .where(eq(promoWalletTable.userId, userId));

      if (allocation.promoUsed > 0) {
        await tx.insert(walletTransactionsTable).values({
          userId,
          type: "promo_subscription_debit",
          amountUsd: -allocation.promoUsed,
          status: "completed",
          paymentRef: `${paymentRef}:promo`,
          note: "[Promo] Plan Artis Flexa Music — 1 an",
        });
      }
      if (allocation.realUsed > 0) {
        await tx.insert(walletTransactionsTable).values({
          userId,
          type: "artist_plan_debit",
          amountUsd: -allocation.realUsed,
          status: "completed",
          paymentRef: `${paymentRef}:real`,
          note: "[Real] Plan Artis Flexa Music — 1 an",
        });
      }

      const expiresAt = new Date(Date.now() + ARTIST_PLAN_DURATION_MS);
      await tx.update(usersTable)
        .set({ subscriptionPlan: "artist", subscriptionExpiresAt: expiresAt, updatedAt: new Date() })
        .where(eq(usersTable.id, userId));
      await tx.insert(notificationsTable).values({
        userId,
        actorId: userId,
        type: "system_alert" as const,
        message: "🎵 Plan Artis ou aktive! Ou ka telechaje chante san limit pou 1 an.",
      });

      return {
        code: "activated" as const,
        expiresAt: expiresAt.toISOString(),
        promoUsed: allocation.promoUsed,
        realUsed: allocation.realUsed,
      };
    });

    if (outcome.code === "not_found") { res.status(404).json({ error: "User not found" }); return; }
    if (outcome.code === "insufficient") {
      res.status(402).json({
        error: "Balans FM pa ase",
        promoBalance: outcome.promoBalance,
        realBalance: outcome.realBalance,
        required: ARTIST_PLAN_PRICE_USD,
      }); return;
    }
    res.json({
      ok: true,
      alreadyActive: outcome.code === "already_active",
      isArtistPlan: true,
      expiresAt: outcome.expiresAt,
      ...(outcome.code === "activated"
        ? { promoUsed: outcome.promoUsed, realUsed: outcome.realUsed }
        : {}),
    }); return;
  } catch (err: any) {
    req.log.error({ err, userId }, "Artist Plan wallet payment failed");
    res.status(500).json({ error: "The FM Wallet payment failed. No funds were deducted. Try again." }); return;
  }
});

// POST /api/music/:id/buy — create Stripe checkout to purchase a song
// ⚠️ Named path segment — placed before generic /:id GET so it's never swallowed
router.post("/music/:id/buy", requireAuth, async (req: any, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId || isNaN(trackId)) {
    res.status(400).json({ error: "Invalid track id" });
    return;
  }

  try {
    const [track] = await q<{
      id: number; title: string; artist: string; cover_url: string | null;
      monetization_type: string; price_usd: string | null; artist_user_id: number | null;
    }>(`SELECT id, title, artist, cover_url, monetization_type, price_usd, artist_user_id
        FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE LIMIT 1`);
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    if (track.monetization_type !== "sale") { res.status(400).json({ error: "Track is not for sale" }); return; }
    const price = Number(track.price_usd ?? 0);
    if (price <= 0) { res.status(400).json({ error: "Track has no price set" }); return; }

    // Check already purchased
    const [existing] = await q(
      `SELECT id FROM music_purchases WHERE user_id = ${req.user.id} AND track_id = ${trackId} LIMIT 1`
    );
    if (existing) { res.json({ alreadyPurchased: true }); return; }

    const { getStripeClient } = await import("../lib/stripeClient");
    const { getOrCreateStripeCustomer } = await import("../lib/stripeCustomer");
    const { modernCheckoutSessionExtras } = await import("../lib/stripePaymentCapabilities");
    const stripe = await getStripeClient();

    const BASE_URL = (() => {
      if (process.env.FRONTEND_URL) return process.env.FRONTEND_URL;
      const domain = process.env.REPLIT_DOMAINS?.split(",")[0];
      return domain ? `https://${domain}` : "https://flexamarket.com";
    })();

    const [musicBuyer] = await db.select().from(usersTable).where(eq(usersTable.id, req.user.id));
    if (!musicBuyer) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const customerId = await getOrCreateStripeCustomer(stripe, {
      id: musicBuyer.id,
      email: musicBuyer.email,
      name: musicBuyer.name,
      stripeCustomerId: musicBuyer.stripeCustomerId ?? null,
    });
    const modern = customerId
      ? modernCheckoutSessionExtras({ customerId, allowSaveCard: true })
      : { payment_method_types: ["card", "link"] as ("card" | "link")[] };

    const session = await stripe.checkout.sessions.create({
      ...modern,
      mode: "payment",
      line_items: [{
        price_data: {
          currency: "usd",
          unit_amount: Math.round(price * 100),
          product_data: {
            name: `${track.title} — ${track.artist}`,
            description: "Achte mizik sa pou koute san limit",
            ...(track.cover_url ? { images: [track.cover_url] as string[] } : {}),
          },
        },
        quantity: 1,
      }],
      metadata: {
        type:      "music_purchase",
        trackId:   String(trackId),
        buyerId:   String(req.user.id),
        artistId:  String(track.artist_user_id ?? ""),
        priceUsd:  String(price),
      },
      success_url: `${BASE_URL}/music?purchased=${trackId}`,
      cancel_url:  `${BASE_URL}/music`,
    });

    res.json({ url: session.url });
  } catch (err: any) {
    logger.error({ err: err?.message, trackId }, "[music] buy checkout error");
    res.status(500).json({ error: err?.message }); return;
  }
});

// POST /api/music/:id/buy/wallet — purchase a song directly from FM wallet (instant, no Stripe)
// ⚠️ MUST stay before generic /:id routes
router.post("/music/:id/buy/wallet", requireAuth, async (req: any, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId || isNaN(trackId)) {
    res.status(400).json({ error: "Invalid track id" });
    return;
  }

  const buyerId: number = req.user.id;
  try {
    const [track] = await q<{
      id: number; title: string; artist: string;
      monetization_type: string; price_usd: string | null; artist_user_id: number | null;
    }>(`SELECT id, title, artist, monetization_type, price_usd, artist_user_id
        FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE LIMIT 1`);
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    if (track.monetization_type !== "sale") { res.status(400).json({ error: "Track is not for sale" }); return; }
    const price = Number(track.price_usd ?? 0);
    if (price <= 0) { res.status(400).json({ error: "Track has no price set" }); return; }

    // Idempotency: already purchased?
    const [existing] = await q(
      `SELECT id FROM music_purchases WHERE user_id = ${buyerId} AND track_id = ${trackId} LIMIT 1`
    );
    if (existing) { res.json({ alreadyPurchased: true }); return; }

    // Deduct from FM wallet (promo-first, then real balance)
    const { deductWalletHybrid } = await import("./wallet");
    const deduct = await deductWalletHybrid(
      buyerId, price,
      `Achte chante: ${track.title} — ${track.artist}`,
      "purchase_debit",
      buyerId,
    );

    if (!deduct.ok) {
      const walletFail = deduct as {
        ok: false;
        error: string;
        promoBalance: number;
        realBalance: number;
      };
      res.status(402).json({
        error: walletFail.error,
        promoBalance: walletFail.promoBalance,
        realBalance: walletFail.realBalance,
        required: price,
      });
      return;
    }

    const feePct       = await getMusicPlatformFeePct();
    const platformFee  = parseFloat((price * feePct).toFixed(2));
    const artistAmount = parseFloat((price - platformFee).toFixed(2));
    const artistId     = track.artist_user_id;

    // Record purchase (idempotent — wallet was already charged above)
    await db.execute(dsql`
      INSERT INTO music_purchases (user_id, track_id, amount_usd, artist_amount_usd, platform_fee_usd)
      VALUES (${buyerId}, ${trackId}, ${price}, ${artistAmount}, ${platformFee})
      ON CONFLICT (user_id, track_id) DO NOTHING
    `);

    // Credit artist 80% into music_earnings
    if (artistId) {
      await db.execute(dsql`
        INSERT INTO music_earnings (artist_id, track_id, amount_usd, impressions_credited, milestone, description)
        VALUES (${artistId}, ${trackId}, ${artistAmount}, 0, 'purchase', 'Vann chante — 80% komisyon (Kart FM)')
      `);
      await db.insert(notificationsTable).values({
        userId: artistId!, actorId: buyerId, type: "system_alert" as const,
        message: `🎵 Yon moun achte chante ou via Kart FM! Ou touche $${artistAmount.toFixed(2)} (80%).`,
      }).catch(() => {});
    }

    logger.info({ trackId, buyerId, artistId, price, artistAmount, platformFee }, "[music] track purchased via FM wallet");
    res.json({ ok: true });
  } catch (err: any) {
    logger.error({ err: err?.message, trackId }, "[music] buy/wallet error");
    res.status(500).json({ error: err?.message });
  }
});

// GET /api/music/diagnose — admin-only Wasabi preflight (MUSIC-P1-013: was public info disclosure)
// ⚠️ MUST be registered before /:id or Express routes "diagnose" as an id
router.get("/music/diagnose", requireAdmin, async (_req, res): Promise<void> => {
  const start = Date.now();
  const env: Record<string, string> = {};
  // Check primary name + common DO/AWS aliases
  const checkVar = (primary: string, aliases: string[]): string => {
    const match = [primary, ...aliases].find(n => process.env[n]);
    if (!match) return `❌ MISSING (tried: ${[primary,...aliases].join(", ")})`;
    const v = process.env[match]!;
    return match === primary
      ? (primary.includes("KEY") || primary.includes("SECRET") ? `✅ SET (${v.length} chars)` : `✅ ${v}`)
      : `✅ found as "${match}" (${v.length} chars) — rename to "${primary}"`;
  };
  env["WASABI_ACCESS_KEY"]  = checkVar("WASABI_ACCESS_KEY",  ["WASABI_ACCESS_KEY_ID"]);
  env["WASABI_SECRET_KEY"]  = checkVar("WASABI_SECRET_KEY",  ["WASABI_SECRET_ACCESS_KEY","WASABI_SECRET_KEY_ID"]);
  for (const v of ["WASABI_BUCKET_NAME","WASABI_REGION","WASABI_ENDPOINT","WASABI_PUBLIC"]) {
    const val = process.env[v];
    if (!val) { env[v] = "❌ MISSING"; }
    else { env[v] = `✅ ${val}`; }
  }
  const preflight = await runPreflight();
  res.json({ timestamp: new Date().toISOString(), durationMs: Date.now() - start, env, wasabi: preflight });
});

// POST /api/music/upload-signature — one-use Wasabi proxy tokens for eligible artists.
router.post("/music/upload-signature", requireAuth, async (req: any, res): Promise<void> => {
  try {
    if (!wasabiConfigured()) {
      res.status(503).json({
        error: "Wasabi storage is not configured. Set WASABI_ACCESS_KEY, WASABI_SECRET_KEY, and WASABI_BUCKET_NAME.",
      }); return;
    }

    const isAdmin = Boolean(req.user?.isAdmin || req.user?.isSuperAdmin || req.user?.role === "admin");
    if (!isAdmin) {
      const state = await readArtistPlanState(req.user.id);
      if (!state.canUpload) {
        res.status(403).json({
          error: "ARTIST_PLAN_REQUIRED",
          count: state.songCount,
          limit: state.freeSongLimit,
        }); return;
      }
      try {
        await requireActiveArtistAgreement(req.user.id);
      } catch (err: any) {
        if (err instanceof ArtistAgreementRequiredError) {
          res.status(403).json({
            error: "ARTIST_AGREEMENT_REQUIRED",
            message: err.message,
            contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
          });
          return;
        }
        throw err;
      }
    }

    const audio = req.body?.audio as { size?: number; contentType?: string } | undefined;
    const cover = req.body?.cover as { size?: number; contentType?: string } | undefined;
    const makeToken = (
      file: { size?: number; contentType?: string },
      maxBytes: number,
      musicKind: "audio" | "cover",
    ) => {
      const expectedBytes = Number(file.size);
      const contentType = String(file.contentType || "application/octet-stream").split(";")[0].trim();
      validateMimeType(contentType);
      if (
        (musicKind === "audio" && !contentType.startsWith("audio/")) ||
        (musicKind === "cover" && !contentType.startsWith("image/"))
      ) {
        throw new Error(musicKind === "audio" ? "Audio file type required." : "Image file type required for cover.");
      }
      if (!Number.isFinite(expectedBytes) || expectedBytes <= 0 || expectedBytes > maxBytes) {
        throw new Error(`Invalid file size. Maximum is ${Math.round(maxBytes / 1024 / 1024)} MB.`);
      }
      const token = issueUploadProxyToken({
        contentType,
        expectedBytes,
        maxBytes,
        purpose: "music",
        ownerId: req.user.id,
        musicKind,
      });
      return { uploadUrl: `/api/storage/uploads/put-proxy/${token.token}` };
    };

    if (!audio) { res.status(400).json({ error: "Audio metadata required" }); return; }
    res.json({
      backend: "wasabi",
      audio: makeToken(audio, 1500 * 1024 * 1024, "audio"),
      cover: cover ? makeToken(cover, 25 * 1024 * 1024, "cover") : null,
    });
  } catch (err: any) {
    req.log.error({ err, userId: req.user?.id }, "Music upload token creation failed");
    res.status(400).json({ error: err?.message ?? "Could not create upload link" }); return;
  }
});


/**
 * POST /api/music/register
 * Lightweight DB-insert-only endpoint called after the browser has already
 * uploaded files to Wasabi. No file processing — just metadata.
 */
router.post("/music/register", requireAuth, async (req, res): Promise<void> => {
  const {
    title, artist, album, genre, type = "free",
    audioUrl, coverUrl, lyrics,
    storageKey, coverStorageKey,
    clientRequestId,
    rightsAttested,
    rightsAttestationText,
  } = req.body as Record<string, string | undefined>;

  if (!title?.trim()) { res.status(400).json({ error: "Title required" }); return; }
  if (!artist?.trim()) { res.status(400).json({ error: "Artist required" }); return; }
  if (!storageKey?.trim()) { res.status(400).json({ error: "Wasabi storageKey required" }); return; }
  // Client must attest ownership/license. AudD is run separately server-side and
  // never proves ownership by itself (especially on no-match).
  const attested =
    rightsAttested === "true" ||
    rightsAttested === "1" ||
    (req.body as any)?.rightsAttested === true;
  if (!attested) {
    res.status(400).json({
      error: "RIGHTS_ATTESTATION_REQUIRED",
      message: "Confirm you own or have license to distribute this audio before uploading.",
    });
    return;
  }

  const isAdminRegister = Boolean(
    (req.user as any)?.isAdmin || (req.user as any)?.isSuperAdmin || (req.user as any)?.role === "admin",
  );
  if (!isAdminRegister) {
    try {
      await requireActiveArtistAgreement(req.user!.id);
    } catch (err: any) {
      if (err instanceof ArtistAgreementRequiredError) {
        res.status(403).json({
          error: "ARTIST_AGREEMENT_REQUIRED",
          message: err.message,
          contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
        });
        return;
      }
      throw err;
    }
  }

  const titleText = title.trim();
  const artistText = artist.trim();
  const storageKeyText = storageKey.trim();

  // Duration guard: max 60 minutes (3600 s) for non-admin uploads
  const durationSeconds = req.body.duration_seconds != null && req.body.duration_seconds !== ""
    ? Number(req.body.duration_seconds)
    : null;
  if (durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds > 10800) {
    res.status(400).json({ error: "DURATION_TOO_LONG", maxSeconds: 10800, got: durationSeconds });
    return;
  }

  const {
    monetization_type = "stream",
    price_usd: priceUsdRaw,
  } = req.body as Record<string, string | undefined>;
  const priceUsd = priceUsdRaw ? Number(priceUsdRaw) : null;

  // Duplicate prevention: same storage_key already registered for this artist.
  try {
    const [dup] = await q(
      `SELECT * FROM music_tracks
       WHERE storage_key = ${nullOr(storageKey)} AND artist_user_id = ${req.user?.id}
       ORDER BY id DESC LIMIT 1`,
    );
    if (dup) {
      res.status(200).json({ track: toClientTrack(dup), deduped: true, clientRequestId: clientRequestId || null });
      return;
    }
  } catch {
    /* continue to insert */
  }

  try {
    // Pending admin review: is_active=FALSE; copyright_status unverified (MUSIC-P1-006/009).
    // Persist duration_seconds when the client probed it (native/web upload) so scrubbers
    // are not stuck at 0:00 before AV reports length.
    await ensureMusicCopyrightTables();
    const durSql =
      durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds > 0
        ? String(Math.round(durationSeconds))
        : "NULL";
    const attestText = typeof rightsAttestationText === "string" ? rightsAttestationText.trim() : "";
    const row = await insertArtistTrackWithAdmission(req.user,
      `INSERT INTO music_tracks
         (title, artist, album, genre, audio_url, cover_url, storage_key, cover_storage_key,
          duration_seconds, type, monetization_type, price_usd, lyrics,
          is_active, is_featured, created_by, artist_user_id, copyright_status,
          rights_attested_at, rights_attestation_text)
       VALUES
         (${nullOr(titleText)}, ${nullOr(artistText)},
          ${nullOr(album?.trim() || null)}, ${nullOr(genre?.trim() || null)},
           NULL, NULL,
          ${nullOr(storageKeyText)}, ${nullOr(coverStorageKey || null)},
          ${durSql},
          ${nullOr(type)}, ${nullOr(monetization_type)}, ${priceUsd !== null ? priceUsd : "NULL"},
          ${nullOr(lyrics?.trim() || null)},
          FALSE, FALSE,
          ${nullOr(req.user?.id)}, ${nullOr(req.user?.id)}, 'unverified',
          NOW(), ${nullOr(attestText || "Uploader attested ownership or distribution license")})
       RETURNING *`,
      {
        audioStorageKey: storageKeyText,
        coverStorageKey: coverStorageKey || null,
      },
    );
    // Schedule A — attach recording to signed agreement (non-admin artists).
    try {
      if (row?.id && req.user?.id && !isAdminRegister) {
        await attachRecordingToAgreement({
          userId: req.user.id,
          trackId: Number(row.id),
          trackTitle: titleText,
          artistName: artistText,
          composerName: typeof (req.body as any).composerName === "string" ? (req.body as any).composerName : null,
          producerName: typeof (req.body as any).producerName === "string" ? (req.body as any).producerName : null,
          isrc: typeof (req.body as any).isrc === "string" ? (req.body as any).isrc : null,
          audioHash: typeof (req.body as any).audioHash === "string" ? (req.body as any).audioHash : null,
          licensedTerritory: "United States",
        });
      }
    } catch (err: any) {
      logger.warn({ err: err?.message, trackId: row?.id }, "Schedule A attach failed (non-fatal)");
    }
    // Best-effort AudD scan (never auto-publishes; no-match ≠ ownership).
    try {
      if (row?.id) await scanTrackWithAudd(Number(row.id), req.user?.id ?? null);
    } catch (err: any) {
      logger.warn({ err: err?.message, trackId: row?.id }, "AudD scan after register failed (non-fatal)");
    }
    res.status(201).json({
      track: toClientTrack(row),
      pendingReview: true,
      clientRequestId: clientRequestId || null,
      message: "Track submitted for review",
    });
    return;
  } catch (err: any) {
    if (err instanceof ArtistPlanRequiredError) {
      res.status(403).json({
        error: "ARTIST_PLAN_REQUIRED",
        count: err.songCount,
        limit: err.freeSongLimit,
      });
      return;
    }
    if (err instanceof ArtistAgreementRequiredError) {
      res.status(403).json({
        error: "ARTIST_AGREEMENT_REQUIRED",
        message: err.message,
        contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
      });
      return;
    }
    if (err instanceof InvalidMusicUploadClaimError) {
      res.status(400).json({ error: "INVALID_MUSIC_UPLOAD", message: err.message });
      return;
    }
    res.status(500).json({ error: err.message });
    return;
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// ARTIST SELF-UPLOAD  (authenticated users — track goes pending review)
// ══════════════════════════════════════════════════════════════════════════════

// POST /api/music/upload — any logged-in user can submit a track for review
router.post("/music/upload", requireAuth, upload.fields([
  { name: "audio", maxCount: 1 }, { name: "cover", maxCount: 1 },
]), async (req: any, res): Promise<void> => {
  const uploadId = `upload-${Date.now()}-${req.user?.id ?? "anon"}`;
  const log = (step: number, name: string, data?: object) =>
    logger.info({ uploadId, step, stepName: name, ...data }, `[upload] step ${step}: ${name}`);
  const fail = (step: number, name: string, err: any, status = 500): void => {
    const message = err?.message ?? String(err ?? "unknown error");
    const code    = err?.Code ?? err?.name ?? undefined;
    const http    = err?.$metadata?.httpStatusCode ?? undefined;
    logger.error({ uploadId, step, stepName: name, message, code, httpStatus: http, err },
      `[upload] FAILED at step ${step}: ${name} — ${message}`);
    res.status(status).json({
      error:    message,
      step:     step,
      stepName: name,
      uploadId,
    }); return;
  };

  // ── Step 2: Request received ──────────────────────────────────────────────
  log(2, "request_received", {
    userId:      req.user?.id,
    contentType: req.headers["content-type"]?.slice(0, 80),
    bodyKeys:    Object.keys(req.body ?? {}),
    fileKeys:    Object.keys(req.files ?? {}),
  });

  // ── Step 3: Authentication ────────────────────────────────────────────────
  if (!req.user?.id) fail(3, "authentication", new Error("Non authentifye — konekte anvan ou telechaje"), 401);
  log(3, "authentication", { userId: req.user.id, role: req.user.role });

  // ── Step 3b: Artist Plan upload limit (non-admin only) ───────────────────
  if (!req.user.isAdmin && !req.user.isSuperAdmin && req.user.role !== "admin") {
    const planState = await readArtistPlanState(req.user.id);
    if (!planState.canUpload) {
      res.status(403).json({
        error: "ARTIST_PLAN_REQUIRED",
        count: planState.songCount,
        limit: planState.freeSongLimit,
        step: 3,
        stepName: "upload_limit",
        uploadId,
      }); return;
    }
    try {
      await requireActiveArtistAgreement(req.user.id);
    } catch (err: any) {
      if (err instanceof ArtistAgreementRequiredError) {
        res.status(403).json({
          error: "ARTIST_AGREEMENT_REQUIRED",
          message: err.message,
          contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
          step: 3,
          stepName: "artist_agreement",
          uploadId,
        });
        return;
      }
      throw err;
    }
  }

  // ── Step 4: Validation ────────────────────────────────────────────────────
  const { title, artist, album, genre, type = "free", lyrics } = req.body;
  if (!title?.trim())       fail(4, "validation", new Error("Titre obligatwa"), 400);
  if (!artist?.trim())      fail(4, "validation", new Error("Non atis obligatwa"), 400);
  if (!req.files?.audio?.[0]) fail(4, "validation", new Error("Fichye odyo obligatwa — multipart field 'audio' manke"), 400);
  const audioFile = (req.files as any).audio[0];
  log(4, "validation", {
    title: title.trim(), artist: artist.trim(), type,
    audioName: audioFile.originalname, audioMime: audioFile.mimetype,
    audioBytes: audioFile.size ?? audioFile.buffer?.byteLength,
    hasCover: !!(req.files as any).cover?.[0],
  });

  // ── Step 5: Storage configuration check ──────────────────────────────────
  if (!wasabiConfigured()) {
    fail(5, "storage_config", new Error("Wasabi pa konfigiré — manke WASABI_ACCESS_KEY_ID / WASABI_SECRET_ACCESS_KEY / WASABI_BUCKET_NAME"), 503); return;
  }
  log(5, "storage_config", { provider: "wasabi" });

  // ── Step 6: Audio upload (Wasabi — with optional ffmpeg conversion) ───────
  let uploadBuffer = audioFile.buffer as Buffer;
  let uploadMime   = audioFile.mimetype as string;
  let uploadName   = audioFile.originalname as string;

  if (needsConversion(audioFile.mimetype)) {
    log(6, "audio_convert_start", { mime: audioFile.mimetype, bytes: uploadBuffer?.byteLength });
    const converted = await convertAudioToMp3(uploadBuffer, audioFile.mimetype, audioFile.originalname);
    if (converted) {
      uploadBuffer = converted.buffer;
      uploadMime   = converted.mime;
      uploadName   = uploadName.replace(/\.[^.]+$/, "") + ".mp3";
      log(6, "audio_convert_done", { newBytes: uploadBuffer.byteLength });
    } else {
      log(6, "audio_convert_skip", { reason: "ffmpeg unavailable or failed — uploading original" });
    }
  }

  log(6, "audio_upload_start", { mime: uploadMime, bytes: uploadBuffer?.byteLength });
  let audioResult: { key: string; url: string };
  try {
    audioResult = await uploadMusicAudio(uploadBuffer, uploadMime, uploadName);
  } catch (err: any) {
    fail(6, "audio_upload", err); return;
  }
  log(7, "audio_upload_complete", { key: audioResult.key, url: audioResult.url });

  // ── Step 6b: Cover upload — Wasabi (optional) ──────────────────────────
  let coverResult: { key: string; url: string } | null = null;
  if ((req.files as any).cover?.[0]) {
    const coverFile = (req.files as any).cover[0];
    log(6, "cover_upload_start", { mime: coverFile.mimetype, bytes: coverFile.buffer?.byteLength });
    try {
      coverResult = await uploadMusicCover(coverFile.buffer, coverFile.mimetype, coverFile.originalname);
      log(7, "cover_upload_complete", { key: coverResult.key });
    } catch (err: any) {
      // Cover failure is non-fatal — log and continue without cover
      logger.warn({ uploadId, err: err.message }, "[upload] cover upload failed — continuing without cover");
    }
  }

  // ── Step 9: Database insert ───────────────────────────────────────────────
  log(9, "db_insert_start", { audioKey: audioResult.key });
  let track: any;
  try {
    const row = await insertArtistTrackWithAdmission(req.user,
      // Pending admin review: is_active=FALSE; copyright_status stays unverified (MUSIC-P1-006/009).
      `INSERT INTO music_tracks
         (title, artist, album, genre, audio_url, cover_url, storage_key, cover_storage_key,
          type, lyrics, is_active, is_featured, created_by, artist_user_id, copyright_status)
       VALUES
         (${nullOr(title.trim())}, ${nullOr(artist.trim())},
          ${nullOr(album?.trim() || null)}, ${nullOr(genre?.trim() || null)},
          ${nullOr(audioResult.url)}, ${nullOr(coverResult?.url || null)},
          ${nullOr(audioResult.key)}, ${nullOr(coverResult?.key || null)},
          ${nullOr(type)}, ${nullOr(lyrics?.trim() || null)}, FALSE, FALSE,
          ${nullOr(req.user?.id)}, ${nullOr(req.user?.id)}, 'unverified')
       RETURNING *`,
    );
    track = row;
  } catch (err: any) {
    // Audio was already uploaded — log the orphan key so admin can clean it up
    logger.error({ uploadId, orphanKey: audioResult.key, err: err.message },
      "[upload] DB insert failed — Wasabi object uploaded but not recorded in DB");
    if (err instanceof ArtistPlanRequiredError) {
      res.status(403).json({
        error: "ARTIST_PLAN_REQUIRED",
        count: err.songCount,
        limit: err.freeSongLimit,
        step: 9,
        stepName: "db_insert_admission",
        uploadId,
      }); return;
    }
    fail(9, "db_insert", err); return;
  }
  log(9, "db_insert_complete", { trackId: track.id, storageKey: track.storage_key });

  // Schedule A attach (non-admin)
  if (!req.user.isAdmin && !req.user.isSuperAdmin && req.user.role !== "admin" && track?.id) {
    try {
      await attachRecordingToAgreement({
        userId: req.user.id,
        trackId: Number(track.id),
        trackTitle: String(title).trim(),
        artistName: String(artist).trim(),
        licensedTerritory: "United States",
      });
    } catch (err: any) {
      logger.warn({ uploadId, err: err?.message, trackId: track.id }, "Schedule A attach failed (non-fatal)");
    }
  }

  // ── Step 10: Success ──────────────────────────────────────────────────────
  log(10, "success_response", { trackId: track.id, uploadId });
  res.status(201).json({
    track:   toClientTrack(track),
    message: "Track soumèt — admin ap revize li anvan li parèt",
    uploadId,
  }); return;
});

// POST /api/admin/music — create track
router.post("/admin/music", requireAdmin, upload.fields([
  { name: "audio", maxCount: 1 }, { name: "cover", maxCount: 1 },
]), async (req: any, res): Promise<void> => {
  try {
    const { title, artist, album, genre, duration_seconds, type = "free",
            is_featured = "false", audio_url, cover_url, artist_user_id,
            license, monetization_type, price_usd, copyright_status, tags } = req.body;
    if (!title?.trim()) {
      res.status(400).json({ error: "title required" });
      return;
    }
    if (!artist?.trim()) {
      res.status(400).json({ error: "artist required" });
      return;
    }

    let finalAudio = audio_url ?? null;
    let finalCover = cover_url ?? null;
    let audioKey:  string | null = null;
    let coverKey:  string | null = null;

    if (req.files?.audio?.[0]) {
      const file   = req.files.audio[0];
      const result = await uploadMusicAudio(file.buffer, file.mimetype, file.originalname);
      finalAudio   = result.url;
      audioKey     = result.key;
    }
    if (req.files?.cover?.[0]) {
      const file   = req.files.cover[0];
      const result = await uploadMusicCover(file.buffer, file.mimetype, file.originalname);
      finalCover   = result.url;
      coverKey     = result.key;
    }

    const dur       = duration_seconds ? Number(duration_seconds) : null;
    const featured  = is_featured === "true" || is_featured === true;
    const artUserId = artist_user_id ? Number(artist_user_id) : null;

    const [track] = await q(
      `INSERT INTO music_tracks
         (title, artist, album, genre, audio_url, cover_url, storage_key, cover_storage_key,
          duration_seconds, type, is_featured, created_by, artist_user_id,
          license, monetization_type, price_usd, copyright_status, tags)
       VALUES
         (${nullOr(title)}, ${nullOr(artist)}, ${nullOr(album)}, ${nullOr(genre)},
          ${nullOr(finalAudio)}, ${nullOr(finalCover)},
          ${nullOr(audioKey)}, ${nullOr(coverKey)},
          ${nullOr(dur)}, '${esc(type)}', ${featured},
          ${nullOr(req.user?.id)}, ${nullOr(artUserId)},
          ${nullOr(license||null)}, ${nullOr(monetization_type||'free')},
          ${nullOr(price_usd ? Number(price_usd) : null)},
          ${nullOr(copyright_status||'unverified')}, ${nullOr(tags||null)})
       RETURNING *`
    );
    res.status(201).json({ track: toClientTrack(track) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/music/:id — artist updates their OWN track (title, artist, album, genre, cover, lyrics)
router.put("/music/:id", requireAuth, upload.single("cover"), async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const userId = req.userId;
    const [existing] = await q<{ id: number; artist_user_id: number | null }>(
      `SELECT id, artist_user_id FROM music_tracks WHERE id = ${id}`
    );
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }
    if (!existing.artist_user_id || existing.artist_user_id !== userId) {
      res.status(403).json({ error: "You can only edit your own tracks" }); return;
    }
    const { title, artist, album, genre, cover_url, lyrics } = req.body;
    let coverResult: { key: string; url: string } | null = null;
    if (req.file) {
      coverResult = await uploadMusicCover(req.file.buffer, req.file.mimetype, req.file.originalname);
    }
    const sets: string[] = [];
    if (title   !== undefined) sets.push(`title   = ${nullOr(title)}`);
    if (artist  !== undefined) sets.push(`artist  = ${nullOr(artist)}`);
    if (album   !== undefined) sets.push(`album   = ${nullOr(album  || null)}`);
    if (genre   !== undefined) sets.push(`genre   = ${nullOr(genre  || null)}`);
    if (coverResult) {
      sets.push(`cover_url = ${nullOr(coverResult.url)}`);
      sets.push(`cover_storage_key = ${nullOr(coverResult.key)}`);
    } else if (cover_url !== undefined) {
      sets.push(`cover_url = ${nullOr(cover_url)}`);
    }
    if (lyrics  !== undefined) sets.push(`lyrics  = ${nullOr(lyrics || null)}`);
    sets.push("updated_at = NOW()");
    const [track] = await q(`UPDATE music_tracks SET ${sets.join(", ")} WHERE id = ${id} RETURNING *`);
    if (coverResult) {
      const oldCoverKey = (existing as any).cover_storage_key ?? extractKey((existing as any).cover_url);
      if (oldCoverKey && !oldCoverKey.startsWith("cld:")) await deleteMusicFile(oldCoverKey);
    }
    res.json({ track: toClientTrack(track) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// DELETE /api/music/:id — artist deletes their OWN track
router.delete("/music/:id", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const userId = req.userId;
    const [row] = await q<{ artist_user_id: number | null; storage_key: string | null; cover_storage_key: string | null; audio_url: string | null; cover_url: string | null }>(
      `SELECT artist_user_id, storage_key, cover_storage_key, audio_url, cover_url FROM music_tracks WHERE id = ${id}`
    );
    if (!row) { res.status(404).json({ error: "Not found" }); return; }
    if (!row.artist_user_id || row.artist_user_id !== userId) {
      res.status(403).json({ error: "You can only delete your own tracks" }); return;
    }
    await q(`DELETE FROM music_tracks WHERE id = ${id}`);
    // Best-effort cleanup of stored files
    await Promise.allSettled([
      deleteMusicFile(row.storage_key       ?? extractKey(row.audio_url)),
      deleteMusicFile(row.cover_storage_key ?? extractKey(row.cover_url)),
    ]);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/admin/music/:id — update
router.put("/admin/music/:id", requireAdmin, upload.fields([
  { name: "audio", maxCount: 1 }, { name: "cover", maxCount: 1 },
]), async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const [existing] = await q(`SELECT * FROM music_tracks WHERE id = ${id}`);
    if (!existing) { res.status(404).json({ error: "Not found" }); return; }

    const { title, artist, album, genre, duration_seconds, type, is_featured, is_active,
            audio_url, cover_url, artist_user_id,
            license, monetization_type, price_usd, copyright_status, tags, lyrics } = req.body;

    let finalAudio  = audio_url  !== undefined ? audio_url  : existing.audio_url;
    let finalCover  = cover_url  !== undefined ? cover_url  : existing.cover_url;
    let newAudioKey: string | null = (existing.storage_key       as string | null) ?? null;
    let newCoverKey: string | null = (existing.cover_storage_key as string | null) ?? null;

    if (req.files?.audio?.[0]) {
      // Upload new audio to Wasabi then clean up the old Wasabi object.
      const file   = req.files.audio[0];
      const result = await uploadMusicAudio(file.buffer, file.mimetype, file.originalname);
      finalAudio   = result.url;
      const oldKey = (existing.storage_key as string | null) ?? extractKey(existing.audio_url as string | null);
      // Legacy Cloudinary records have no Wasabi object to delete.
      if (oldKey && !oldKey.startsWith("cld:")) await deleteMusicFile(oldKey);
      newAudioKey  = result.key;
    }
    if (req.files?.cover?.[0]) {
      // Upload new cover to Wasabi then clean up the old Wasabi object.
      const file   = req.files.cover[0];
      const result = await uploadMusicCover(file.buffer, file.mimetype, file.originalname);
      finalCover   = result.url;
      const oldKey = (existing.cover_storage_key as string | null) ?? extractKey(existing.cover_url as string | null);
      if (oldKey && !oldKey.startsWith("cld:")) await deleteMusicFile(oldKey);
      newCoverKey  = result.key;
    }

    const sets: string[] = [];
    if (title !== undefined)            sets.push(`title = ${nullOr(title)}`);
    if (artist !== undefined)           sets.push(`artist = ${nullOr(artist)}`);
    if (album !== undefined)            sets.push(`album = ${nullOr(album || null)}`);
    if (genre !== undefined)            sets.push(`genre = ${nullOr(genre || null)}`);
    if (duration_seconds !== undefined) sets.push(`duration_seconds = ${nullOr(Number(duration_seconds) || null)}`);
    if (type !== undefined)             sets.push(`type = ${nullOr(type)}`);
    if (is_featured !== undefined)      sets.push(`is_featured = ${is_featured === "true" || is_featured === true}`);
    if (is_active !== undefined)        sets.push(`is_active = ${is_active === "true" || is_active === true}`);
    if (artist_user_id !== undefined)   sets.push(`artist_user_id = ${nullOr(artist_user_id ? Number(artist_user_id) : null)}`);
    if (license !== undefined)          sets.push(`license = ${nullOr(license || null)}`);
    if (monetization_type !== undefined) sets.push(`monetization_type = ${nullOr(monetization_type)}`);
    if (price_usd !== undefined)        sets.push(`price_usd = ${nullOr(price_usd ? Number(price_usd) : null)}`);
    if (copyright_status !== undefined) sets.push(`copyright_status = ${nullOr(copyright_status)}`);
    if (tags !== undefined)             sets.push(`tags = ${nullOr(tags || null)}`);
    if (lyrics !== undefined)           sets.push(`lyrics = ${nullOr(lyrics || null)}`);
    sets.push(`audio_url = ${nullOr(finalAudio)}`);
    sets.push(`cover_url = ${nullOr(finalCover)}`);
    sets.push(`storage_key = ${nullOr(newAudioKey)}`);
    sets.push(`cover_storage_key = ${nullOr(newCoverKey)}`);
    sets.push("updated_at = NOW()");

    const [track] = await q(`UPDATE music_tracks SET ${sets.join(", ")} WHERE id = ${id} RETURNING *`);
    res.json({ track: toClientTrack(track) }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// DELETE /api/admin/music/:id — removes DB row and Wasabi objects
router.delete("/admin/music/:id", requireAdmin, async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const [row] = await q<{ storage_key: string | null; cover_storage_key: string | null; audio_url: string | null; cover_url: string | null }>(`SELECT storage_key, cover_storage_key, audio_url, cover_url FROM music_tracks WHERE id = ${id}`);
    await q(`DELETE FROM music_tracks WHERE id = ${id}`);
    if (row) {
      await Promise.all([
        deleteMusicFile(row.storage_key       ?? extractKey(row.audio_url)),
        deleteMusicFile(row.cover_storage_key ?? extractKey(row.cover_url)),
      ]);
    }
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// GET /api/admin/music — track catalog for AdminMusic dashboard (MUSIC-P1-008)
router.get("/admin/music", requireAdmin, async (req, res) => {
  try {
    const { search, status, limit = "200", offset = "0" } = req.query as Record<string, string>;
    let where = "WHERE 1=1";
    if (status === "pending") where += " AND mt.is_active = FALSE";
    if (status === "active") where += " AND mt.is_active = TRUE";
    if (search?.trim()) {
      const s = esc(search.trim());
      where += ` AND (mt.title ILIKE '%${s}%' OR mt.artist ILIKE '%${s}%')`;
    }
    const tracks = await q(`
      SELECT mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.audio_url, mt.cover_url,
             mt.duration_seconds, mt.type, mt.monetization_type, mt.price_usd, mt.license,
             COALESCE(mt.copyright_status, 'unverified') AS copyright_status, mt.tags,
             mt.is_active, mt.is_featured, mt.is_artist_verified, mt.play_count,
             mt.valid_impressions, mt.download_count, mt.artist_user_id,
             mt.total_impressions AS stats_impressions,
             mt.estimated_revenue_usd AS stats_estimated,
             0::float AS stats_confirmed,
             0::int AS sales_count,
             u.name AS artist_name, mt.created_at
      FROM music_tracks mt
      LEFT JOIN users u ON u.id = mt.artist_user_id
      ${where}
      ORDER BY mt.created_at DESC
      LIMIT ${Math.min(Number(limit) || 200, 500)} OFFSET ${Number(offset) || 0}
    `);
    res.json({ tracks: tracks.map((t: any) => ({ ...t, ...(!musicEnabled() && { audio_url: null, cover_url: null }), artist_name: t.artist_name ?? null })) });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

// GET /api/admin/music/stats — platform summary + daily series for AdminMusic
router.get("/admin/music/stats", requireAdmin, async (_req, res) => {
  try {
    const [summary] = await q<{
      total_tracks: string;
      total_valid_impressions: string;
      total_paid_out: string;
      total_estimated: string;
    }>(`
      SELECT
        COUNT(*)::text AS total_tracks,
        COALESCE(SUM(valid_impressions), 0)::text AS total_valid_impressions,
        COALESCE(SUM(CASE WHEN estimated_revenue_usd IS NOT NULL THEN 0 ELSE 0 END), 0)::text AS total_paid_out,
        COALESCE(SUM(estimated_revenue_usd), 0)::text AS total_estimated
      FROM music_tracks
    `);
    const daily = await q<{ date: string; impressions: number; paid_out: number }>(`
      SELECT to_char(d::date, 'YYYY-MM-DD') AS date,
             COALESCE(SUM(s.valid_impressions), 0)::int AS impressions,
             COALESCE(SUM(s.confirmed_revenue_usd), 0)::float AS paid_out
      FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, '1 day') d
      LEFT JOIN music_ad_stats s ON s.date = d::date
      GROUP BY 1
      ORDER BY 1
    `).catch(async () =>
      q<{ date: string; impressions: number; paid_out: number }>(`
        SELECT to_char(d::date, 'YYYY-MM-DD') AS date, 0::int AS impressions, 0::float AS paid_out
        FROM generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, '1 day') d
        ORDER BY 1
      `).catch(() => []),
    );
    res.json({
      summary: {
        total_tracks: Number(summary?.total_tracks ?? 0),
        total_valid_impressions: Number(summary?.total_valid_impressions ?? 0),
        total_paid_out: String(summary?.total_paid_out ?? "0"),
        total_estimated: String(summary?.total_estimated ?? "0"),
      },
      daily,
    });
  } catch (err: any) { res.status(500).json({ error: err?.message }); }
});

// GET /api/admin/music/storage-stats
router.get("/admin/music/storage-stats", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const [stats] = await q<{
      track_count: string; total_duration: string; avg_duration: string; pending_count: string;
    }>(`
      SELECT
        COUNT(*)::text                                              AS track_count,
        COALESCE(SUM(duration_seconds),0)::text                   AS total_duration,
        COALESCE(AVG(duration_seconds),0)::text                   AS avg_duration,
        COUNT(*) FILTER (WHERE is_active = FALSE)::text           AS pending_count
      FROM music_tracks
    `);
    // Estimate: avg 128kbps MP3 = 16 KB/s; cover ~150 KB each
    const trackCount  = Number(stats?.track_count ?? 0);
    const totalDurSec = Number(stats?.total_duration ?? 0);
    const avgDurSec   = Number(stats?.avg_duration ?? 0);
    const audioBytes  = totalDurSec * 16 * 1024;
    const coverBytes  = trackCount  * 150 * 1024;
    const totalBytes  = audioBytes + coverBytes;
    res.json({
      track_count:    trackCount,
      pending_count:  Number(stats?.pending_count ?? 0),
      total_duration: totalDurSec,
      avg_duration:   avgDurSec,
      estimated_storage_bytes: totalBytes,
      audio_bytes:    audioBytes,
      cover_bytes:    coverBytes,
    }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/bulk-action
router.post("/admin/music/bulk-action", requireAdmin, async (req, res): Promise<void> => {
  try {
    const { action, ids, forceStaffOverride } = req.body as {
      action: string;
      ids: number[];
      forceStaffOverride?: boolean;
    };
    if (!Array.isArray(ids) || !ids.length) {
      res.status(400).json({ error: "ids required" });
      return;
    }
    const safeIds = ids.map(Number).filter(n => n > 0).join(",");
    if (!safeIds) { res.status(400).json({ error: "invalid ids" }); return; }
    switch (action) {
      case "approve": {
        // Copyright gate: never publish unverified / conflict / dmca / no-match-without-attestation.
        // AudD no-match is NEVER ownership proof (see musicCopyrightGate.ts).
        await ensureMusicCopyrightTables();
        const idList = ids.map(Number).filter((n) => n > 0);
        const blocked: { id: number; code: string; reason: string }[] = [];
        const allowed: number[] = [];
        for (const id of idList) {
          const decision = await evaluatePublish(id, {
            forceStaffOverride: !!forceStaffOverride && !!(req as any).user?.isSuperAdmin,
          });
          if (decision.allowed) allowed.push(id);
          else blocked.push({ id, code: (decision as any).code || "COPYRIGHT_BLOCK", reason: decision.reason });
        }
        if (allowed.length) {
          await q(
            `UPDATE music_tracks SET is_active = TRUE, updated_at = NOW() WHERE id IN (${allowed.join(",")})`,
          );
        }
        if (blocked.length && !allowed.length) {
          res.status(403).json({
            error: "COPYRIGHT_BLOCK",
            message:
              "Publish blocked — rights attestation + clear copyright status required. AudD no-match is never IP ownership proof.",
            blocked,
          });
          return;
        }
        res.json({ ok: true, affected: allowed.length, blocked });
        return;
      }
      case "reject":    await q(`UPDATE music_tracks SET is_active = FALSE, updated_at = NOW() WHERE id IN (${safeIds})`); break;
      case "feature":   await q(`UPDATE music_tracks SET is_featured = TRUE, updated_at = NOW() WHERE id IN (${safeIds})`); break;
      case "unfeature": await q(`UPDATE music_tracks SET is_featured = FALSE, updated_at = NOW() WHERE id IN (${safeIds})`); break;
      case "delete": {
        // Fetch storage keys before deleting so we can clean Wasabi
        const rows = await q<{ storage_key: string; cover_storage_key: string; audio_url: string; cover_url: string }>(
          `SELECT storage_key, cover_storage_key, audio_url, cover_url FROM music_tracks WHERE id IN (${safeIds})`
        );
        await q(`DELETE FROM music_tracks WHERE id IN (${safeIds})`);
        await Promise.all(rows.flatMap(r => [
          deleteMusicFile(r.storage_key       ?? extractKey(r.audio_url)),
          deleteMusicFile(r.cover_storage_key ?? extractKey(r.cover_url)),
        ]));
        break;
      }
      default: res.status(400).json({ error: "unknown action" }); return;
    }
    res.json({ ok: true, affected: ids.length }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ── Provider API-key management ───────────────────────────────────────────────

// GET /api/admin/music/providers — which providers have a saved key
router.get("/admin/music/providers", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const rows = await q<{ key: string; value: string }>(
      `SELECT key, value FROM platform_settings WHERE key LIKE 'music_api_%'`
    );
    const connected: Record<string, boolean> = {};
    for (const r of rows) connected[r.key.replace("music_api_", "")] = !!r.value;
    res.json({ connected }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/providers/connect — save or update an API key
router.post("/admin/music/providers/connect", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const { provider, apiKey } = req.body as { provider: string; apiKey: string };
    if (!provider || !apiKey?.trim()) {
      res.status(400).json({ error: "provider and apiKey required" });
      return;
    }
    const safeId = provider.replace(/[^a-z0-9_]/gi, "");
    await q(
      `INSERT INTO platform_settings (key, value, updated_at)
       VALUES ('music_api_${safeId}', ${nullOr(apiKey.trim())}, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`
    );
    logger.info({ provider: safeId }, "Music provider API key saved");
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/providers/disconnect — remove a saved key
router.post("/admin/music/providers/disconnect", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const { provider } = req.body as { provider: string };
    const safeId = (provider ?? "").replace(/[^a-z0-9_]/gi, "");
    await q(`DELETE FROM platform_settings WHERE key = 'music_api_${safeId}'`);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/providers/test — validate an API key with a live request
router.post("/admin/music/providers/test", requireAdmin, async (req: any, res): Promise<void> => {
  const { provider, apiKey } = req.body as { provider: string; apiKey: string };
  try {
    let ok = false;
    let message = "";
    const key = apiKey?.trim() || (
      await q<{ value: string }>(`SELECT value FROM platform_settings WHERE key = 'music_api_${provider}' LIMIT 1`)
        .then(r => r[0]?.value ?? "").catch(() => "")
    );
    switch (provider) {
      case "pixabay": {
        // Try music endpoint first; fall back to image API to at least validate the key
        let pxOk = false;
        let pxMsg = "";
        try {
          const r = await fetch(`https://pixabay.com/api/music/?key=${encodeURIComponent(key)}&q=music&per_page=3`, { signal: AbortSignal.timeout(8000) });
          const d = (await r.json().catch(() => ({}))) as PixabayApiJson;
          pxOk = r.ok && !d.error && d.hits !== undefined;
          pxMsg = pxOk ? `✅ Pixabay Music — ${d.totalHits ?? 0} chante disponib` : (d.error ?? "");
        } catch { /* music endpoint unavailable */ }
        if (!pxOk) {
          // Validate key via standard image API
          const r2 = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=music&per_page=3`, { signal: AbortSignal.timeout(8000) });
          const d2 = (await r2.json().catch(() => ({}))) as PixabayApiJson;
          pxOk = r2.ok && !d2.error;
          pxMsg = pxOk ? `✅ Kle Pixabay valab (API mizik limite — chèche aktif)` : (d2.error ?? "Kle invalid");
        }
        ok = pxOk;
        message = pxMsg || (ok ? "✅ Pixabay konekte" : "❌ Kle Pixabay invalid");
        break;
      }
      case "fma": {
        const r = await fetch(`https://freemusicarchive.org/api/get/tracks.json?api_key=${encodeURIComponent(key)}&limit=1`);
        ok = r.ok;
        message = ok ? "✅ Free Music Archive konekte" : "Kle FMA invalid";
        break;
      }
      case "archive": {
        const r = await fetch("https://archive.org/advancedsearch.php?q=subject:music&output=json&rows=1&fl[]=identifier");
        ok = r.ok;
        message = ok ? "✅ Internet Archive aksesib (pa bezwen kle)" : "Koneksyon Internet Archive echwe";
        break;
      }
      case "ccmixter": {
        const r = await fetch("https://ccmixter.org/api/query?f=json&limit=1");
        ok = r.ok;
        message = ok ? "✅ ccMixter aksesib (pa bezwen kle)" : "Koneksyon ccMixter echwe";
        break;
      }
      default:
        res.status(400).json({ error: "Pwovide enkoni" }); return;
    }
    res.json({ ok, message });
  } catch (err: any) { res.json({ ok: false, message: err?.message ?? "Koneksyon echwe" }); }
});

// GET /api/admin/music/pixabay/search?q=...&limit=20 — Pixabay Music search proxy
router.get("/admin/music/pixabay/search", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const rows = await q<{ value: string }>(`SELECT value FROM platform_settings WHERE key = 'music_api_pixabay' LIMIT 1`);
    const apiKey = rows[0]?.value;
    if (!apiKey) { res.status(400).json({ error: "Kle API Pixabay pa konfigiré. Konekte Pixabay anvan." }); return; }
    const q2  = String(req.query.q ?? "music").trim() || "music";
    const lim = Math.min(Number(req.query.limit ?? 20), 100);
    // Try music endpoint first
    let hits: Record<string, unknown>[] = [];
    let tried = false;
    try {
      const r = await fetch(`https://pixabay.com/api/music/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q2)}&per_page=${lim}`, { signal: AbortSignal.timeout(10000) });
      const d = (await r.json().catch(() => ({}))) as PixabayApiJson;
      if (r.ok && !d.error && Array.isArray(d.hits)) { hits = d.hits as Record<string, unknown>[]; tried = true; }
    } catch { /* music endpoint unavailable */ }
    if (!tried) {
      // Fall back to image API (same key, returns images related to query — limited but validates key)
      const r2 = await fetch(`https://pixabay.com/api/?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(q2)}&per_page=${lim}`, { signal: AbortSignal.timeout(10000) });
      const d2 = (await r2.json().catch(() => ({}))) as PixabayApiJson;
      if (d2.error) { res.status(502).json({ error: d2.error }); return; }
      // No actual music tracks from image API — return empty with a note
      res.json({ results: [], note: "API mizik Pixabay limite — itilize Jamendo pou mizik gratis." }); return;
    }
    res.json({
      results: hits.map((h: Record<string, unknown>) => ({
        id:           h.id,
        name:         h.tags ?? h.title ?? "Untitled",
        artist_name:  h.user  ?? "Pixabay",
        duration:     h.duration ?? 0,
        audio:        h.audio ?? h.previewURL,
        image:        h.image ?? null,
        tags:         h.tags  ?? "",
        license_ccurl: "pixabay_license",
      })),
    }); return;
  } catch (err: any) { res.status(502).json({ error: err?.message }); return; }
});

// GET /api/admin/music/jamendo/search?q=...&limit=20 — server-side Jamendo search proxy (avoids browser CORS)
router.get("/admin/music/jamendo/search", requireAdmin, async (req, res): Promise<void> => {
  const clientId = jamendoClientId();
  if (!clientId) { res.status(503).json({ code: "JAMENDO_NOT_CONFIGURED", error: "Jamendo is not configured." }); return; }
  try {
    const q2   = String(req.query.q   ?? "music").trim() || "music";
    const lim  = Math.min(Number(req.query.limit ?? 20), 50);
    const url  = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&limit=${lim}&offset=0&search=${encodeURIComponent(q2)}&audioformat=mp31&include=musicinfo&imagesize=200`;
    const resp = await fetch(url);
    if (!resp.ok) { res.status(502).json({ error: "Jamendo API error" }); return; }
    const data = (await resp.json()) as JamendoTracksResponse;
    res.json({ results: data.results ?? [] }); return;
  } catch { res.status(502).json({ error: "Jamendo unreachable" }); return; }
});

// POST /api/admin/music/jamendo/bulk — server-side bulk import from Jamendo (fetch + insert, no browser CORS)
// body: { count: number }
router.post("/admin/music/jamendo/bulk", requireAdmin, async (req: any, res): Promise<void> => {
  const clientId = jamendoClientId();
  if (!clientId) { res.status(503).json({ code: "JAMENDO_NOT_CONFIGURED", error: "Jamendo is not configured." }); return; }
  const count   = Math.min(Number(req.body?.count ?? 100), 10000);
  const perPage = 20;
  const pages   = Math.ceil(count / perPage);
  let   imported2 = 0;
  let   skipped   = 0;
  try {
    for (let p = 0; p < pages; p++) {
      const url  = `https://api.jamendo.com/v3.0/tracks/?client_id=${encodeURIComponent(clientId)}&limit=${perPage}&offset=${p * perPage}&orderby=popularity_total&audioformat=mp31&imagesize=200`;
      const resp = await fetch(url);
      if (!resp.ok) break;
      const data = (await resp.json()) as JamendoTracksResponse;
      const tracks: Array<Record<string, unknown>> = data.results ?? [];
      if (!tracks.length) break;
      for (const t of tracks) {
        if (imported2 >= count) break;
        if (!t.audio) { skipped++; continue; }
        try {
          await q(
            `INSERT INTO music_tracks
               (title, artist, album, audio_url, cover_url, duration_seconds,
                type, is_active, is_featured, license, tags, copyright_status, created_by)
             VALUES
               (${nullOr(String(t.name ?? "").trim())}, ${nullOr(String(t.artist_name ?? "").trim())},
                ${nullOr(t.album_name ? String(t.album_name) : null)},
                ${nullOr(String(t.audio))}, ${nullOr(t.image ? String(t.image) : null)},
                ${nullOr(t.duration ? Number(t.duration) : null)},
                'free', TRUE, FALSE,
                ${nullOr(t.license_ccurl ? String(t.license_ccurl) : "creative_commons")},
                ${nullOr(t.tags ? String(t.tags) : null)},
                'creative_commons', ${nullOr(req.user?.id)})
             ON CONFLICT DO NOTHING`
          );
          imported2++;
        } catch { skipped++; }
      }
      if (tracks.length < perPage) break;
    }
    logger.info({ imported2, skipped }, "Jamendo bulk import complete");
    res.json({ imported: imported2, skipped }); return;
  } catch { res.status(502).json({ error: "Jamendo import failed.", imported: imported2 }); return; }
});

// POST /api/admin/music/import — save track imported from a free music API
router.post("/admin/music/import", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const {
      title, artist, album, genre, audio_url, cover_url,
      duration_seconds, license, tags, source,
    } = req.body as Record<string, string>;
    if (!title?.trim()) {
      res.status(400).json({ error: "title required" });
      return;
    }
    if (!artist?.trim()) {
      res.status(400).json({ error: "artist required" });
      return;
    }
    if (!audio_url) {
      res.status(400).json({ error: "audio_url required" });
      return;
    }

    const [track] = await q(
      `INSERT INTO music_tracks
         (title, artist, album, genre, audio_url, cover_url, duration_seconds,
          type, is_active, is_featured, license, tags, copyright_status, created_by)
       VALUES
         (${nullOr(title.trim())}, ${nullOr(artist.trim())}, ${nullOr(album||null)},
          ${nullOr(genre||null)}, ${nullOr(audio_url)}, ${nullOr(cover_url||null)},
          ${nullOr(duration_seconds ? Number(duration_seconds) : null)},
          'free', TRUE, FALSE,
          ${nullOr(license||'creative_commons')},
          ${nullOr(tags||null)},
          'creative_commons',
          ${nullOr(req.user?.id)})
       RETURNING *`
    );
    logger.info({ trackId: track.id, source, title }, "Music track imported from free API");
    res.status(201).json({ track }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/admin/music/:id/monetization
router.put("/admin/music/:id/monetization", requireAdmin, async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const { monetization_type, price_usd } = req.body as { monetization_type: string; price_usd?: number };
    await q(`UPDATE music_tracks SET monetization_type = ${nullOr(monetization_type)}, price_usd = ${nullOr(price_usd ?? null)}, updated_at = NOW() WHERE id = ${id}`);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/admin/music/:id/copyright
router.put("/admin/music/:id/copyright", requireAdmin, async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const { copyright_status, rights_attestation_text, license_doc_url, rights_attested } =
      req.body as {
        copyright_status?: string;
        rights_attestation_text?: string;
        license_doc_url?: string;
        rights_attested?: boolean;
      };
    await ensureMusicCopyrightTables();
    const sets: string[] = ["updated_at = NOW()"];
    if (copyright_status !== undefined) sets.push(`copyright_status = ${nullOr(copyright_status)}`);
    if (rights_attestation_text !== undefined) {
      sets.push(`rights_attestation_text = ${nullOr(rights_attestation_text)}`);
    }
    if (license_doc_url !== undefined) sets.push(`license_doc_url = ${nullOr(license_doc_url)}`);
    if (rights_attested === true) sets.push(`rights_attested_at = NOW()`);
    await q(`UPDATE music_tracks SET ${sets.join(", ")} WHERE id = ${id}`);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/:id/audd-scan — backend-only AudD recognition
router.post("/admin/music/:id/audd-scan", requireAdmin, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid track id" });
      return;
    }
    const result = await scanTrackWithAudd(id, req.userId ?? req.user?.id ?? null);
    res.json({
      ok: true,
      ...result,
      policy:
        "AudD no-match is NEVER proof of intellectual-property ownership. Staff review + rights attestation still required before publish.",
    });
    return;
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "AudD scan failed" });
    return;
  }
});

// POST /api/music/:id/copyright-dispute — artist/user contestation, report, or takedown request
router.post("/music/:id/copyright-dispute", requireAuth, async (req: any, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const kind = String(req.body?.kind || "report");
    if (!["contestation", "takedown", "report"].includes(kind)) {
      res.status(400).json({ error: "kind must be contestation|takedown|report" });
      return;
    }
    const reason = String(req.body?.reason || "").trim();
    if (!reason) {
      res.status(400).json({ error: "reason required" });
      return;
    }
    const dispute = await openCopyrightDispute({
      trackId: id,
      openedBy: req.userId!,
      kind: kind as "contestation" | "takedown" | "report",
      reason,
      evidenceUrl: typeof req.body?.evidenceUrl === "string" ? req.body.evidenceUrl : null,
    });
    res.status(201).json({ dispute });
    return;
  } catch (err: any) {
    res.status(400).json({ error: err?.message ?? "Could not open dispute" });
    return;
  }
});

// GET /api/admin/music/:id/copyright-disputes
router.get("/admin/music/:id/copyright-disputes", requireAdmin, async (req, res): Promise<void> => {
  try {
    await ensureMusicCopyrightTables();
    const id = Number(req.params.id);
    const rows = await q(
      `SELECT * FROM music_copyright_disputes WHERE track_id = ${id} ORDER BY created_at DESC LIMIT 100`,
    );
    res.json({ disputes: rows });
    return;
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
    return;
  }
});

// ── Playlists CRUD ─────────────────────────────────────────────────────────────

// GET /api/admin/music/playlists
router.get("/admin/music/playlists", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const playlists = await q(`
      SELECT p.*, COUNT(pt.track_id)::int AS track_count
      FROM music_playlists p
      LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id
      GROUP BY p.id ORDER BY p.created_at DESC
    `);
    res.json({ playlists }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// POST /api/admin/music/playlists — multipart or JSON; accepts track_ids on create
router.post("/admin/music/playlists", requireAdmin, upload.fields([{ name: "cover", maxCount: 1 }]), async (req: any, res): Promise<void> => {
  try {
    const { title, description, is_featured = "false", is_trending = "false", track_ids } = req.body;
    if (!title?.trim()) {
      res.status(400).json({ error: "title required" });
      return;
    }
    let coverUrl: string | null = null;
    if (req.files?.cover?.[0]) {
      const file   = req.files.cover[0];
      const result = await uploadMusicCover(file.buffer, file.mimetype, file.originalname);
      coverUrl = result.url;
    } else if (typeof req.body.cover_url === "string" && req.body.cover_url.trim()) {
      coverUrl = req.body.cover_url.trim();
    }
    const featured = is_featured === true || is_featured === "true" || is_featured === 1 || is_featured === "1";
    const trending = is_trending === true || is_trending === "true" || is_trending === 1 || is_trending === "1";
    const [pl] = await q(`
      INSERT INTO music_playlists (title, description, cover_url, is_featured, is_trending, created_by)
      VALUES (${nullOr(title.trim())}, ${nullOr(description||null)}, ${nullOr(coverUrl)},
              ${featured}, ${trending}, ${nullOr(req.user?.id)})
      RETURNING *`);
    let ids: number[] = [];
    if (Array.isArray(track_ids)) ids = track_ids.map(Number).filter((n) => n > 0);
    else if (typeof track_ids === "string" && track_ids.trim()) {
      try {
        const parsed = JSON.parse(track_ids);
        if (Array.isArray(parsed)) ids = parsed.map(Number).filter((n) => n > 0);
      } catch {
        ids = track_ids.split(",").map(Number).filter((n) => n > 0);
      }
    }
    if (pl?.id && ids.length) {
      const vals = ids.map((tid, pos) => `(${pl.id}, ${tid}, ${pos})`).join(", ");
      await q(`INSERT INTO music_playlist_tracks (playlist_id, track_id, position) VALUES ${vals} ON CONFLICT DO NOTHING`);
    }
    const [fresh] = await q(`
      SELECT p.*, COUNT(pt.track_id)::int AS track_count
      FROM music_playlists p
      LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id
      WHERE p.id = ${pl.id}
      GROUP BY p.id
    `);
    res.status(201).json({ playlist: fresh ?? pl });
    return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/admin/music/playlists/:id
router.put("/admin/music/playlists/:id", requireAdmin, async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    const { title, description, is_featured, is_trending, track_ids } = req.body as {
      title?: string; description?: string; is_featured?: boolean; is_trending?: boolean; track_ids?: number[];
    };
    const sets: string[] = ["updated_at = NOW()"];
    if (title !== undefined)       sets.push(`title = ${nullOr(title)}`);
    if (description !== undefined) sets.push(`description = ${nullOr(description || null)}`);
    if (is_featured !== undefined) sets.push(`is_featured = ${!!is_featured}`);
    if (is_trending !== undefined) sets.push(`is_trending = ${!!is_trending}`);
    await q(`UPDATE music_playlists SET ${sets.join(", ")} WHERE id = ${id}`);
    // Sync tracks if provided
    if (Array.isArray(track_ids)) {
      await q(`DELETE FROM music_playlist_tracks WHERE playlist_id = ${id}`);
      if (track_ids.length > 0) {
        const vals = track_ids.map((tid, pos) => `(${id}, ${Number(tid)}, ${pos})`).join(", ");
        await q(`INSERT INTO music_playlist_tracks (playlist_id, track_id, position) VALUES ${vals} ON CONFLICT DO NOTHING`);
      }
    }
    const [pl] = await q(`SELECT p.*, COUNT(pt.track_id)::int AS track_count FROM music_playlists p LEFT JOIN music_playlist_tracks pt ON pt.playlist_id = p.id WHERE p.id = ${id} GROUP BY p.id`);
    res.json({ playlist: pl }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// DELETE /api/admin/music/playlists/:id
router.delete("/admin/music/playlists/:id", requireAdmin, async (req, res): Promise<void> => {
  try {
    await q(`DELETE FROM music_playlists WHERE id = ${Number(req.params.id)}`);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// GET /api/admin/music/artists — aggregate artist stats
router.get("/admin/music/artists", requireAdmin, async (_req, res): Promise<void> => {
  try {
    const artists = await q(`
      SELECT
        mt.artist                              AS name,
        mt.artist_user_id                      AS user_id,
        u.name                                 AS user_name,
        u.email                                AS user_email,
        BOOL_OR(mt.is_artist_verified)         AS is_verified,
        COUNT(mt.id)::int                      AS track_count,
        SUM(mt.play_count)::int                AS total_plays,
        SUM(mt.valid_impressions)::int         AS total_impressions,
        SUM(mt.download_count)::int            AS total_downloads,
        COALESCE(SUM(s.confirmed_revenue_usd),0)::numeric AS total_revenue
      FROM music_tracks mt
      LEFT JOIN users u ON u.id = mt.artist_user_id
      LEFT JOIN music_ad_stats s ON s.track_id = mt.id
      GROUP BY mt.artist, mt.artist_user_id, u.name, u.email
      ORDER BY total_plays DESC NULLS LAST
      LIMIT 200
    `);
    res.json({ artists }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// PUT /api/admin/music/artists/:artistName/verify
router.put("/admin/music/artists/verify", requireAdmin, async (req, res): Promise<void> => {
  try {
    const { artist, is_verified } = req.body as { artist: string; is_verified: boolean };
    await q(`UPDATE music_tracks SET is_artist_verified = ${!!is_verified} WHERE artist = ${nullOr(artist)}`);
    res.json({ ok: true }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ══════════════════════════════════════════════════════════════════════════════
// WASABI STREAMING PROXY
// ══════════════════════════════════════════════════════════════════════════════
//
// GET /api/music/stream/*key
//
// Keeps playback on the app origin while forwarding Range requests to Wasabi.
// Some iPhone Safari/WebView versions lose or reject byte ranges after a
// cross-origin signed-URL redirect, which leaves a track at 0:00 forever.
//
// The key is everything after /api/music/stream/, e.g.:
//   /api/music/stream/music/audio/abc123.mp3
//   → bytes proxied from Wasabi, including Content-Range / 206 responses
//
router.get("/music/stream/*key", optionalAuth, async (req, res): Promise<void> => {
  try {
    // Express 5 returns a named wildcard as an array of path segments. Normalize
    // it back into the Wasabi object key before validating or fetching it.
    // Without this, `key.startsWith(...)` throws and every new browser upload
    // (uploads/audio/...) stays stuck at 0:00.
    const rawKey = (req.params as any).key as string | string[] | undefined;
    const key = Array.isArray(rawKey)
      ? rawKey.join("/")
      : typeof rawKey === "string"
        ? rawKey
        : "";
    if (!key) { res.status(400).json({ error: "Missing storage key" }); return; }

    // Cloudinary assets — look up the stored URL and redirect directly
    if (key.startsWith("cld:")) {
      const rows = await q(`SELECT audio_url FROM music_tracks WHERE storage_key = '${esc(key)}' LIMIT 1`);
      const url  = rows[0]?.audio_url as string | null;
      if (!url) { res.status(404).json({ error: "Track not found" }); return; }
      res.redirect(302, url); return;
    }

    // Only music-upload object keys may be streamed through this endpoint.
    // The browser uploader writes uploads/audio/*; older direct uploads use
    // music/audio/*.
    if (!/^(?:uploads|music)\/audio\/[A-Za-z0-9._/-]+$/.test(key)) {
      res.status(400).json({ error: "Invalid music storage key" }); return;
    }

    // Sale / paid tracks require purchase (or owner/staff) — MUSIC-P0-004.
    const trackRow = await loadActiveTrackByStorageKey(key);
    if (trackRow) {
      const access = await assertCanStreamTrack({
        track: trackRow,
        userId: req.userId ?? null,
        isStaff: Boolean((req as any).user?.isAdmin || (req as any).user?.isSuperAdmin),
      });
      if (!access.ok) {
        res.status(access.status).json({ error: access.error, code: access.code });
        return;
      }
    }

    const streamUrl = await getStreamUrl(key);
    const range = req.header("range");
    const upstream = await fetch(streamUrl, {
      headers: range ? { Range: range } : undefined,
    });

    if (!upstream.ok && upstream.status !== 206) {
      logger.warn({ key, status: upstream.status }, "Music stream upstream request failed");
      res.status(upstream.status >= 400 && upstream.status < 600 ? upstream.status : 502)
        .json({ error: "Stream unavailable" }); return;
    }

    // Preserve the headers HTMLMediaElement uses to discover duration and seek.
    for (const header of ["accept-ranges", "content-type", "content-length", "content-range", "etag", "last-modified"]) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.setHeader("Cache-Control", "private, no-store");
    res.status(upstream.status);

    if (!upstream.body) { res.end(); return; }
    Readable.fromWeb(upstream.body as any)
      .on("error", (err) => {
        logger.warn({ err, key }, "Music stream response interrupted");
        if (!res.headersSent) res.status(502).end();
        else res.destroy(err);
      })
      .pipe(res);
    return;
  } catch (err: any) {
    logger.error({ err }, "Music stream proxy failed");
    res.status(500).json({ error: err?.message ?? "Stream unavailable" });
  }
});

// GET /api/music/stream-url/:trackId — returns the current stream URL for a track
// Useful for mobile/native players that need to set the URL before playback.
router.get("/music/stream-url/:trackId", optionalAuth, async (req, res): Promise<void> => {
  try {
    const trackId = Number(req.params.trackId);
    const trackRow = await loadActiveTrackForStream(trackId);
    if (!trackRow) { res.status(404).json({ error: "Track not found" }); return; }
    const access = await assertCanStreamTrack({
      track: trackRow,
      userId: req.userId ?? null,
      isStaff: Boolean((req as any).user?.isAdmin || (req as any).user?.isSuperAdmin),
    });
    if (!access.ok) {
      res.status(access.status).json({ error: access.error, code: access.code });
      return;
    }
    const key = trackRow.storage_key ?? extractKey(trackRow.audio_url as string);
    if (!key) { res.status(404).json({ error: "No storage key for this track" }); return; }
    // Prefer same-origin Range proxy for Wasabi uploads (avoids hotlink leaks).
    if (/^(?:uploads|music)\/audio\//.test(key)) {
      res.json({ url: `/api/music/stream/${key}`, key, proxy: true });
      return;
    }
    // Cloudinary keys are `cld:…` — never sign them as Wasabi (404). Use the
    // stream proxy which 302s to Cloudinary, or the stored public audio_url.
    if (key.startsWith("cld:")) {
      const cldUrl =
        (trackRow.audio_url && String(trackRow.audio_url).startsWith("http")
          ? String(trackRow.audio_url)
          : null) ?? `/api/music/stream/${key}`;
      res.json({
        url: cldUrl,
        key,
        proxy: cldUrl.startsWith("/api/music/stream/"),
      });
      return;
    }
    const url = await getStreamUrl(key);
    res.json({ url, key, proxy: false });
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ── Music Activity Feed (notifications drawer) ────────────────────────────────
// GET /api/music/activity — artist's recent comments, likes, and earnings
router.get("/music/activity", requireAuth, async (req, res): Promise<void> => {
  try {
    const userId = req.userId!;
    // Comments on the artist's tracks (by others)
    const comments = await q(`
      SELECT 'comment' AS type,
             mc.id, mc.created_at,
             u.name  AS actor_name, u.avatar AS actor_avatar,
             mt.title AS track_title, mt.id AS track_id,
             mc.content AS detail
      FROM music_comments mc
      JOIN music_tracks mt ON mt.id = mc.track_id
      JOIN users u          ON u.id  = mc.user_id
      WHERE mt.artist_user_id = ${userId} AND mc.user_id != ${userId}
      ORDER BY mc.created_at DESC LIMIT 20
    `);
    // Likes on the artist's tracks (by others)
    const likes = await q(`
      SELECT 'like' AS type,
             ml.id, ml.created_at,
             u.name  AS actor_name, u.avatar AS actor_avatar,
             mt.title AS track_title, mt.id AS track_id,
             NULL AS detail
      FROM music_likes ml
      JOIN music_tracks mt ON mt.id = ml.track_id
      JOIN users u          ON u.id  = ml.user_id
      WHERE mt.artist_user_id = ${userId} AND ml.user_id != ${userId}
      ORDER BY ml.created_at DESC LIMIT 20
    `);
    // Earnings milestones
    const earnings = await q(`
      SELECT 'earning' AS type,
             me.id, me.created_at,
             NULL AS actor_name, NULL AS actor_avatar,
             mt.title AS track_title, me.track_id,
             me.description AS detail
      FROM music_earnings me
      JOIN music_tracks mt ON mt.id = me.track_id
      WHERE me.artist_id = ${userId}
      ORDER BY me.created_at DESC LIMIT 10
    `);
    // Merge & sort newest-first
    const all = [...comments, ...likes, ...earnings].sort(
      (a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    ).slice(0, 40);
    res.json({ activity: all }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ── Music Likes ───────────────────────────────────────────────────────────────

// GET /api/music/:id/likes  — public; optionalAuth fills req.userId for "liked" flag
router.get("/music/:id/likes", optionalAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  try {
    const [row] = await q(`SELECT COUNT(*)::int AS count FROM music_likes WHERE track_id = ${trackId}`);
    let liked = false;
    if (req.userId) {
      const [l] = await q(`SELECT 1 FROM music_likes WHERE track_id = ${trackId} AND user_id = ${req.userId}`);
      liked = !!l;
    }
    res.json({ count: row?.count ?? 0, liked }); return;
  } catch (err: any) { res.status(500).json({ error: err?.message }); return; }
});

// ── Music engagement summary ──────────────────────────────────────────────────

router.get("/music/:id/engagement", optionalAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  try {
    const [track] = await q(`
      SELECT id, play_count, COALESCE(dislike_count,0) AS dislike_count,
             COALESCE(comment_count,0) AS comment_count, artist_user_id, artist
      FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`);
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    const [likes] = await q<{ c: number }>(`SELECT COUNT(*)::int AS c FROM music_likes WHERE track_id = ${trackId}`);
    let liked = false;
    let disliked = false;
    let following = false;
    let followerCount = 0;
    if (track.artist_user_id) {
      const [fc] = await q<{ c: number }>(
        `SELECT COUNT(*)::int AS c FROM follows WHERE following_id = ${Number(track.artist_user_id)}`,
      );
      followerCount = fc?.c ?? 0;
    }
    if (req.userId) {
      const [l] = await q(
        `SELECT 1 FROM music_likes WHERE track_id = ${trackId} AND user_id = ${req.userId}`,
      );
      liked = !!l;
      const [d] = await q(
        `SELECT 1 FROM music_dislikes WHERE track_id = ${trackId} AND user_id = ${req.userId}`,
      );
      disliked = !!d;
      if (track.artist_user_id) {
        const [f] = await q(
          `SELECT 1 FROM follows WHERE follower_id = ${req.userId} AND following_id = ${Number(track.artist_user_id)}`,
        );
        following = !!f;
      }
    }
    res.json({
      playCount: track.play_count ?? 0,
      likeCount: likes?.c ?? 0,
      dislikeCount: track.dislike_count ?? 0,
      commentCount: track.comment_count ?? 0,
      followerCount,
      liked,
      disliked,
      following,
      artistUserId: track.artist_user_id ?? null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

/** Reliable play tracking — count after ≥30s listened (or track completion if shorter). */
router.post("/music/:id/play-progress", optionalAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  const sessionId = String(req.body?.sessionId || "").trim().slice(0, 80);
  const listenedMs = Math.max(0, Math.min(Number(req.body?.listenedMs) || 0, 4 * 60 * 60 * 1000));
  const durationMs = Math.max(0, Number(req.body?.durationMs) || 0);
  const completed = !!req.body?.completed;
  if (!sessionId || sessionId.length < 8) {
    res.status(400).json({ error: "sessionId required" }); return;
  }
  try {
    const [track] = await q(
      `SELECT id, play_count FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`,
    );
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }

    await q(`
      INSERT INTO music_play_events (track_id, user_id, session_id, listened_ms)
      VALUES (${trackId}, ${req.userId ?? "NULL"}, ${nullOr(sessionId)}, ${listenedMs})
      ON CONFLICT (session_id) DO UPDATE SET
        listened_ms = GREATEST(music_play_events.listened_ms, EXCLUDED.listened_ms)
    `);

    const [ev] = await q(
      `SELECT id, listened_ms, counted FROM music_play_events WHERE session_id = ${nullOr(sessionId)}`,
    );
    if (!ev) { res.json({ counted: false, playCount: track.play_count ?? 0 }); return; }

    const threshold = durationMs > 0 && durationMs < 30_000 ? durationMs : 30_000;
    const shouldCount =
      !ev.counted && (Number(ev.listened_ms) >= threshold || (completed && durationMs > 0 && durationMs < 30_000));

    if (shouldCount) {
      await q(`UPDATE music_play_events SET counted = TRUE, counted_at = NOW() WHERE id = ${ev.id} AND counted = FALSE`);
      await q(`UPDATE music_tracks SET play_count = play_count + 1 WHERE id = ${trackId}`);
    }

    const [fresh] = await q(`SELECT play_count FROM music_tracks WHERE id = ${trackId}`);
    res.json({ counted: shouldCount || !!ev.counted, playCount: fresh?.play_count ?? track.play_count ?? 0 });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// Dislike toggle (mutually exclusive with like)
router.post("/music/:id/dislike", requireAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  try {
    const [existing] = await q(
      `SELECT 1 FROM music_dislikes WHERE track_id = ${trackId} AND user_id = ${req.userId}`,
    );
    if (existing) {
      await q(`DELETE FROM music_dislikes WHERE track_id = ${trackId} AND user_id = ${req.userId}`);
    } else {
      await q(`DELETE FROM music_likes WHERE track_id = ${trackId} AND user_id = ${req.userId}`);
      // Plain insert — unique(track_id,user_id) may be missing on older DBs; we already de-duped above.
      await q(
        `INSERT INTO music_dislikes (track_id, user_id) VALUES (${trackId}, ${req.userId})`,
      );
    }
    const [likes] = await q<{ c: number }>(`SELECT COUNT(*)::int AS c FROM music_likes WHERE track_id = ${trackId}`);
    const [dislikes] = await q(`SELECT COUNT(*)::int AS c FROM music_dislikes WHERE track_id = ${trackId}`);
    await q(`UPDATE music_tracks SET dislike_count = ${dislikes?.c ?? 0} WHERE id = ${trackId}`);
    res.json({ disliked: !existing, likeCount: likes?.c ?? 0, dislikeCount: dislikes?.c ?? 0 });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// When liking, clear dislike
router.post("/music/:id/like", requireAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  try {
    const [existing] = await q(
      `SELECT 1 FROM music_likes WHERE track_id = ${trackId} AND user_id = ${req.userId}`,
    );
    if (existing) {
      await q(`DELETE FROM music_likes WHERE track_id = ${trackId} AND user_id = ${req.userId}`);
    } else {
      await q(`DELETE FROM music_dislikes WHERE track_id = ${trackId} AND user_id = ${req.userId}`);
      // Plain insert — unique(track_id,user_id) may be missing on older DBs; we already de-duped above.
      await q(
        `INSERT INTO music_likes (track_id, user_id) VALUES (${trackId}, ${req.userId})`,
      );
    }
    const [likes] = await q<{ c: number }>(`SELECT COUNT(*)::int AS c FROM music_likes WHERE track_id = ${trackId}`);
    const [dislikes] = await q(`SELECT COUNT(*)::int AS c FROM music_dislikes WHERE track_id = ${trackId}`);
    await q(`UPDATE music_tracks SET dislike_count = ${dislikes?.c ?? 0} WHERE id = ${trackId}`);
    res.json({ liked: !existing, likeCount: likes?.c ?? 0, dislikeCount: dislikes?.c ?? 0 });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ── Music Comments (general + timestamped + replies) ──────────────────────────

// GET /api/music/:id/comments
router.get("/music/:id/comments", optionalAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  const sort = String(req.query.sort || "newest");
  const order =
    sort === "oldest" ? "mc.created_at ASC" : sort === "liked" ? "like_count DESC, mc.created_at DESC" : "mc.created_at DESC";
  try {
    const rows = await q(`
      SELECT mc.id, mc.content, mc.created_at, mc.parent_id, mc.timestamp_ms,
             mc.is_deleted,
             u.id          AS user_id,
             u.name        AS user_name,
             u.avatar      AS user_avatar,
             u.is_verified AS user_is_verified,
             COALESCE((SELECT COUNT(*) FROM music_comment_reactions mcr
               WHERE mcr.comment_id = mc.id AND mcr.reaction = 'like'), 0)::int AS like_count,
             COALESCE((SELECT COUNT(*) FROM music_comment_reactions mcr
               WHERE mcr.comment_id = mc.id AND mcr.reaction = 'dislike'), 0)::int AS dislike_count
      FROM music_comments mc
      JOIN users u ON u.id = mc.user_id
      WHERE mc.track_id = ${trackId}
      ORDER BY ${order}
      LIMIT 200
    `);
    const mapped = rows.map((r: any) => ({
      ...r,
      content: r.is_deleted ? "[deleted]" : r.content,
    }));
    const top = mapped.filter((r: any) => !r.parent_id);
    const replies = mapped.filter((r: any) => r.parent_id);
    const nested = top.map((c: any) => ({
      ...c,
      replies: replies.filter((r: any) => r.parent_id === c.id),
    }));
    res.json({ comments: nested });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// POST /api/music/:id/comments
router.post("/music/:id/comments", requireAuth, async (req, res): Promise<void> => {
  const trackId = Number(req.params.id);
  if (!trackId) { res.status(400).json({ error: "Invalid track" }); return; }
  const { content, parentId, timestampMs } = req.body as {
    content?: string;
    parentId?: number;
    timestampMs?: number;
  };
  if (!content?.trim()) {
    res.status(400).json({ error: "Comment cannot be empty" });
    return;
  }
  const commentText = content.trim();
  if (commentText.length > 500) {
    res.status(400).json({ error: "Comment too long (max 500)" });
    return;
  }
  try {
    const [track] = await q(
      `SELECT id, artist_user_id FROM music_tracks WHERE id = ${trackId} AND is_active = TRUE`,
    );
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    const ts =
      timestampMs != null && Number.isFinite(Number(timestampMs)) && Number(timestampMs) >= 0
        ? Math.floor(Number(timestampMs))
        : null;
    const parent = parentId ? Number(parentId) : null;
    const [row] = await q(`
      INSERT INTO music_comments (track_id, user_id, content, parent_id, timestamp_ms)
      VALUES (${trackId}, ${req.userId}, ${nullOr(commentText)}, ${parent ?? "NULL"}, ${ts ?? "NULL"})
      RETURNING id, content, created_at, parent_id, timestamp_ms
    `);
    await q(
      `UPDATE music_tracks SET comment_count = (
         SELECT COUNT(*) FROM music_comments WHERE track_id = ${trackId} AND COALESCE(is_deleted,FALSE) = FALSE
       ) WHERE id = ${trackId}`,
    );
    const [actor] = await q(
      `SELECT name, avatar, is_verified FROM users WHERE id = ${req.userId}`,
    );

    // Notify parent author on reply (dedupe best-effort)
    if (parent) {
      const [parentRow] = await q(`SELECT user_id FROM music_comments WHERE id = ${parent}`);
      if (parentRow?.user_id && parentRow.user_id !== req.userId) {
        await q(`
          INSERT INTO notifications (user_id, actor_id, type, message, is_read)
          VALUES (${parentRow.user_id}, ${req.userId}, 'music_comment_reply', 'replied to your music comment', FALSE)
        `).catch(() => {});
      }
    }

    res.status(201).json({
      id: row.id,
      content: row.content,
      created_at: row.created_at,
      parent_id: row.parent_id,
      timestamp_ms: row.timestamp_ms,
      user_id: req.userId,
      user_name: actor?.name ?? "User",
      user_avatar: actor?.avatar ?? null,
      user_is_verified: actor?.is_verified ?? false,
      like_count: 0,
      dislike_count: 0,
      replies: [],
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

/** POST /api/music/comments/:commentId/reactions */
router.post("/music/comments/:commentId/reactions", requireAuth, async (req, res): Promise<void> => {
  const commentId = Number(req.params.commentId);
  if (!commentId) { res.status(400).json({ error: "Invalid comment" }); return; }
  const reaction = (req.body?.reaction ?? null) as string | null;
  if (reaction !== null && reaction !== "like" && reaction !== "dislike") {
    res.status(400).json({ error: "reaction must be like, dislike, or null" }); return;
  }
  try {
    const [comment] = await q(
      `SELECT id, user_id FROM music_comments WHERE id = ${commentId} AND COALESCE(is_deleted,FALSE) = FALSE`,
    );
    if (!comment) { res.status(404).json({ error: "Comment not found" }); return; }
    if (reaction === null) {
      await q(
        `DELETE FROM music_comment_reactions WHERE comment_id = ${commentId} AND user_id = ${req.userId}`,
      );
    } else {
      await q(`
        INSERT INTO music_comment_reactions (comment_id, user_id, reaction)
        VALUES (${commentId}, ${req.userId}, ${nullOr(reaction)})
        ON CONFLICT (user_id, comment_id) DO UPDATE SET reaction = EXCLUDED.reaction
      `);
      if (reaction === "like" && comment.user_id !== req.userId) {
        await q(`
          INSERT INTO notifications (user_id, actor_id, type, message, is_read)
          VALUES (${comment.user_id}, ${req.userId}, 'music_comment_like', 'liked your music comment', FALSE)
        `).catch(() => {});
      }
    }
    const [likes] = await q(
      `SELECT COUNT(*)::int AS c FROM music_comment_reactions WHERE comment_id = ${commentId} AND reaction = 'like'`,
    );
    const [dislikes] = await q(
      `SELECT COUNT(*)::int AS c FROM music_comment_reactions WHERE comment_id = ${commentId} AND reaction = 'dislike'`,
    );
    res.json({
      myReaction: reaction,
      likeCount: likes?.c ?? 0,
      dislikeCount: dislikes?.c ?? 0,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// DELETE /api/music/comments/:commentId  — soft-delete; owner or admin only
router.delete("/music/comments/:commentId", requireAuth, async (req, res): Promise<void> => {
  const commentId = Number(req.params.commentId);
  if (!commentId) { res.status(400).json({ error: "Invalid comment" }); return; }
  try {
    const [comment] = await q(
      `SELECT user_id, track_id FROM music_comments WHERE id = ${commentId}`,
    );
    if (!comment) { res.status(404).json({ error: "Comment not found" }); return; }
    const isStaffAdmin = Boolean(
      req.user?.isAdmin ||
        req.user?.isSuperAdmin ||
        req.user?.role === "admin" ||
        req.user?.role === "superadmin",
    );
    if (comment.user_id !== req.userId && !isStaffAdmin) {
      res.status(403).json({ error: "Not allowed" });
      return;
    }
    await q(
      `UPDATE music_comments SET is_deleted = TRUE, content = '[deleted]', updated_at = NOW() WHERE id = ${commentId}`,
    );
    await q(
      `UPDATE music_tracks SET comment_count = (
         SELECT COUNT(*) FROM music_comments WHERE track_id = ${comment.track_id} AND COALESCE(is_deleted,FALSE) = FALSE
       ) WHERE id = ${comment.track_id}`,
    );
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ error: err?.message });
  }
});

// ══════════════════════════════════════════════════════════════════════════════
// MONTHLY EARNINGS REMINDER JOB
// Runs via setInterval every hour; fires on the 1st of each month (once only).
// Sends an Expo push to every artist who has unpaid music_earnings > 0.
// ══════════════════════════════════════════════════════════════════════════════
let _lastReminderMonth = "";   // "YYYY-MM" — prevents double-firing same month

export async function runMusicMonthlyReminder(): Promise<void> {
  if (!musicEnabled()) return;
  const now   = new Date();
  const day   = now.getDate();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  // Only fire on the 1st, once per month
  if (day !== 1 || month === _lastReminderMonth) return;
  _lastReminderMonth = month;

  try {
    // All artists with unpaid earnings ≥ $1
    const artists = await q<{ artist_id: number; total: string }>(
      `SELECT artist_id, COALESCE(SUM(amount_usd), 0)::text AS total
       FROM music_earnings
       WHERE is_paid_out = FALSE
       GROUP BY artist_id
       HAVING SUM(amount_usd) >= 1`
    );

    if (!artists.length) {
      logger.info("[music-reminder] No artists with balance ≥ $1 — skipping");
      return;
    }

    const { sendExpoPushToUser } = await import("../lib/expo-push");

    let sent = 0;
    for (const row of artists) {
      const amount = Number(row.total).toFixed(2);
      await sendExpoPushToUser(row.artist_id, {
        title: "🎵 Balans mizik ou prèt pou retire",
        body:  `Ou gen $${amount} nan kont mizik ou. Yon klik pou transfere nan kart FM ou.`,
        data:  { screen: "MusicEarnings" },
      });
      sent++;
    }

    logger.info({ sent, month }, "[music-reminder] Monthly earnings reminder sent");
  } catch (err) {
    logger.error({ err }, "[music-reminder] Failed to send monthly reminders");
  }
}

// New uploads are Wasabi-only. Orphan cleanup is performed by the upload worker;
// this endpoint is intentionally retired rather than accepting arbitrary object keys.
router.post("/music/cleanup-orphan", requireAuth, (_req, res) => {
  res.status(410).json({ error: "Cloudinary cleanup is retired. Music uploads use Wasabi only." });
});

// GET /api/music/:id — public track payload for share links and MusicPublicPlayer.
// It is deliberately last so every named /music endpoint is matched first.
router.get("/music/:id", async (req, res): Promise<void> => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid track id" }); return;
    }
    const [track] = await q(
      `SELECT mt.id, mt.title, mt.artist, mt.album, mt.genre, mt.cover_url, mt.cover_storage_key,
              mt.audio_url, mt.storage_key, mt.duration_seconds, mt.type, mt.monetization_type,
              mt.price_usd, mt.is_featured, mt.play_count, mt.valid_impressions,
              mt.is_artist_verified, mt.total_impressions, mt.estimated_revenue_usd,
              mt.artist_user_id, mt.created_at, mt.lyrics, u.name AS uploader_name
       FROM music_tracks mt
       LEFT JOIN users u ON u.id = mt.artist_user_id
       WHERE mt.id = ${id} AND mt.is_active = TRUE
       LIMIT 1`
    );
    if (!track) { res.status(404).json({ error: "Track not found" }); return; }
    res.json({ track: toClientTrack(track) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Could not load track" });
  }
});

export default router;
