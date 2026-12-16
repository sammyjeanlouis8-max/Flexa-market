/**
 * Persist AudD scans + evaluate publish eligibility for Flexa Music.
 */
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { recognizeByUrl, isAuddConfigured } from "./auddClient";
import {
  assertCanPublishTrack,
  statusFromAuddResult,
  type CopyrightStatus,
} from "./musicCopyrightGate";
import { getStreamUrl } from "./wasabi";
import { logger } from "./logger";

export async function ensureMusicCopyrightTables(): Promise<void> {
  await db.execute(sql.raw(`
    ALTER TABLE music_tracks
      ADD COLUMN IF NOT EXISTS rights_attested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS rights_attestation_text TEXT,
      ADD COLUMN IF NOT EXISTS license_doc_url TEXT,
      ADD COLUMN IF NOT EXISTS audd_last_status TEXT,
      ADD COLUMN IF NOT EXISTS audd_last_scanned_at TIMESTAMPTZ;
    ALTER TABLE music_tracks
      ALTER COLUMN copyright_status SET DEFAULT 'unverified';
    CREATE TABLE IF NOT EXISTS music_copyright_scans (
      id SERIAL PRIMARY KEY,
      track_id INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'audd',
      result_status TEXT NOT NULL,
      matched_artist TEXT,
      matched_title TEXT,
      raw_json JSONB,
      note TEXT,
      scanned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS music_copyright_scans_track_idx
      ON music_copyright_scans(track_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS music_copyright_disputes (
      id SERIAL PRIMARY KEY,
      track_id INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      opened_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('contestation','takedown','report')),
      reason TEXT NOT NULL,
      evidence_url TEXT,
      status TEXT NOT NULL DEFAULT 'open',
      resolution_note TEXT,
      resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS music_copyright_disputes_track_idx
      ON music_copyright_disputes(track_id, status);
  `));
}

type TrackRow = {
  id: number;
  artist: string | null;
  copyright_status: string | null;
  storage_key: string | null;
  audio_url: string | null;
  rights_attested_at: Date | string | null;
  rights_attestation_text: string | null;
  license_doc_url: string | null;
};

async function loadTrack(trackId: number): Promise<TrackRow | null> {
  const { rows } = await db.execute(sql`
    SELECT id, artist, copyright_status, storage_key, audio_url,
           rights_attested_at, rights_attestation_text, license_doc_url
    FROM music_tracks WHERE id = ${trackId} LIMIT 1
  `);
  return rows?.[0] ? (rows[0] as TrackRow) : null;
}

export async function scanTrackWithAudd(trackId: number, scannedBy?: number | null) {
  await ensureMusicCopyrightTables();
  const track = await loadTrack(trackId);
  if (!track) throw new Error("Track not found");

  let audioUrl: string | null = null;
  if (track.storage_key) {
    try {
      audioUrl = await getStreamUrl(track.storage_key);
    } catch (err: any) {
      logger.warn({ err: err?.message, trackId }, "AudD: could not sign Wasabi URL");
    }
  }
  if (!audioUrl && track.audio_url && /^https?:\/\//i.test(track.audio_url)) {
    audioUrl = track.audio_url;
  }
  if (!audioUrl) {
    return {
      configured: isAuddConfigured(),
      status: "unverified" as CopyrightStatus,
      note: "No reachable audio URL for AudD scan",
      match: null,
    };
  }

  const audd = await recognizeByUrl(audioUrl);
  const mapped = statusFromAuddResult(audd, track.artist);

  const rawPayload = JSON.stringify(mapped.match?.raw ?? { provider: "audd", status: mapped.status });
  await db.execute(sql`
    INSERT INTO music_copyright_scans
      (track_id, provider, result_status, matched_artist, matched_title, raw_json, note, scanned_by)
    VALUES
      (
        ${trackId},
        'audd',
        ${mapped.status},
        ${mapped.match?.artist ?? null},
        ${mapped.match?.title ?? null},
        ${rawPayload}::jsonb,
        ${mapped.note},
        ${scannedBy ?? null}
      )
  `);

  await db.execute(sql`
    UPDATE music_tracks
    SET copyright_status = ${mapped.status},
        audd_last_status = ${mapped.status},
        audd_last_scanned_at = NOW(),
        updated_at = NOW()
    WHERE id = ${trackId}
  `);

  return {
    configured: isAuddConfigured(),
    status: mapped.status,
    note: mapped.note,
    match: mapped.match,
  };
}

export async function evaluatePublish(trackId: number, opts?: { forceStaffOverride?: boolean }) {
  await ensureMusicCopyrightTables();
  const track = await loadTrack(trackId);
  if (!track) return { allowed: false as const, reason: "Track not found", code: "NOT_FOUND" };
  return assertCanPublishTrack({
    copyrightStatus: track.copyright_status,
    rightsAttestedAt: track.rights_attested_at,
    rightsAttestationText: track.rights_attestation_text,
    licenseDocUrl: track.license_doc_url,
    forceStaffOverride: !!opts?.forceStaffOverride,
  });
}

export async function openCopyrightDispute(input: {
  trackId: number;
  openedBy: number;
  kind: "contestation" | "takedown" | "report";
  reason: string;
  evidenceUrl?: string | null;
}) {
  await ensureMusicCopyrightTables();
  const reason = input.reason.trim();
  if (!reason || reason.length > 4000) throw new Error("Invalid reason");
  if (input.kind === "takedown") {
    await db.execute(sql`
      UPDATE music_tracks
      SET is_active = FALSE, copyright_status = 'takedown', updated_at = NOW()
      WHERE id = ${input.trackId}
    `);
  }
  const { rows } = await db.execute(sql`
    INSERT INTO music_copyright_disputes
      (track_id, opened_by, kind, reason, evidence_url)
    VALUES
      (${input.trackId}, ${input.openedBy}, ${input.kind}, ${reason}, ${input.evidenceUrl ?? null})
    RETURNING *
  `);
  return rows?.[0] ?? null;
}
