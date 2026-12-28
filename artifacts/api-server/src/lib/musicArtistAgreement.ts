/**
 * Flexa Music artist licensing agreement — sign, store, gate uploads.
 */
import { createHash, randomUUID } from "node:crypto";
import { db, usersTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import {
  MUSIC_ARTIST_AGREEMENT_TITLE,
  MUSIC_ARTIST_AGREEMENT_VERSION,
  renderAgreementTemplate,
} from "./musicArtistAgreementTemplate";

export class ArtistAgreementRequiredError extends Error {
  code = "ARTIST_AGREEMENT_REQUIRED";
  constructor(message = "Active Flexa Music artist licensing agreement required") {
    super(message);
    this.name = "ArtistAgreementRequiredError";
  }
}

export async function ensureMusicArtistAgreementTables(): Promise<void> {
  await db.execute(sql.raw(`
    CREATE TABLE IF NOT EXISTS music_artist_agreements (
      id SERIAL PRIMARY KEY,
      agreement_id TEXT NOT NULL UNIQUE,
      verification_id TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contract_version TEXT NOT NULL DEFAULT '1.0',
      effective_date DATE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      artist_legal_name TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      artist_email TEXT NOT NULL,
      artist_country TEXT NOT NULL,
      artist_address TEXT,
      artist_account_id INTEGER NOT NULL,
      artist_signature TEXT NOT NULL,
      signature_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      flexa_representative TEXT NOT NULL DEFAULT 'Flexa Technology LLC',
      flexa_signature TEXT NOT NULL,
      rendered_body TEXT NOT NULL,
      integrity_hash TEXT NOT NULL,
      consent_records JSONB NOT NULL DEFAULT '{}'::jsonb,
      status TEXT NOT NULL DEFAULT 'active',
      terminated_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS music_artist_agreements_user_idx
      ON music_artist_agreements(user_id, status, expires_at DESC);
    CREATE TABLE IF NOT EXISTS music_agreement_recordings (
      id SERIAL PRIMARY KEY,
      agreement_row_id INTEGER NOT NULL REFERENCES music_artist_agreements(id) ON DELETE CASCADE,
      track_id INTEGER REFERENCES music_tracks(id) ON DELETE SET NULL,
      track_title TEXT NOT NULL,
      artist_name TEXT NOT NULL,
      composer_name TEXT,
      producer_name TEXT,
      recording_owner TEXT,
      composition_owner TEXT,
      isrc TEXT,
      rights_document_ids TEXT,
      licensed_territory TEXT NOT NULL DEFAULT 'United States',
      audio_hash TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS music_agreement_recordings_agreement_idx
      ON music_agreement_recordings(agreement_row_id);
    CREATE INDEX IF NOT EXISTS music_agreement_recordings_track_idx
      ON music_agreement_recordings(track_id);
    ALTER TABLE music_tracks
      ADD COLUMN IF NOT EXISTS artist_agreement_id INTEGER REFERENCES music_artist_agreements(id) ON DELETE SET NULL;
  `));
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function isAtLeast18(dateOfBirth: string | Date | null | undefined): boolean | null {
  if (!dateOfBirth) return null;
  const dob = typeof dateOfBirth === "string" ? new Date(dateOfBirth) : dateOfBirth;
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age -= 1;
  return age >= 18;
}

export async function getActiveArtistAgreement(userId: number) {
  await ensureMusicArtistAgreementTables();
  const { rows } = await db.execute(sql`
    SELECT *
    FROM music_artist_agreements
    WHERE user_id = ${userId}
      AND status = 'active'
      AND expires_at > NOW()
      AND contract_version = ${MUSIC_ARTIST_AGREEMENT_VERSION}
    ORDER BY created_at DESC
    LIMIT 1
  `);
  return rows?.[0] ?? null;
}

export async function requireActiveArtistAgreement(userId: number) {
  const ag = await getActiveArtistAgreement(userId);
  if (!ag) throw new ArtistAgreementRequiredError();
  return ag;
}

export function getAgreementPreviewPayload(user: {
  id: number;
  name?: string | null;
  email?: string | null;
  country?: string | null;
  location?: string | null;
  dateOfBirth?: string | Date | null;
  kycStatus?: string | null;
}) {
  return {
    title: MUSIC_ARTIST_AGREEMENT_TITLE,
    contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
    bodyTemplate: renderAgreementTemplate({
      effective_date: "{{effective_date}}",
      agreement_id: "{{agreement_id}}",
      artist_legal_name: "{{artist_legal_name}}",
      artist_name: "{{artist_name}}",
      artist_email: "{{artist_email}}",
      artist_country: "{{artist_country}}",
      artist_address: "{{artist_address}}",
      artist_account_id: String(user.id),
      artist_signature: "{{artist_signature}}",
      signature_date: "{{signature_date}}",
      flexa_representative: "Flexa Technology LLC",
      flexa_signature: "{{flexa_signature}}",
      verification_id: "{{verification_id}}",
      licensed_territory: "United States",
    }),
    defaults: {
      artist_legal_name: user.name || "",
      artist_name: user.name || "",
      artist_email: user.email || "",
      artist_country: user.country || "United States",
      artist_address: user.location || "",
      artist_account_id: user.id,
    },
    eligibility: {
      ageKnown: user.dateOfBirth != null,
      isAtLeast18: isAtLeast18(user.dateOfBirth ?? null),
      kycStatus: user.kycStatus || "not_submitted",
      identityVerified: String(user.kycStatus || "").toLowerCase() === "approved",
    },
    notes: [
      "AudD match or no-match does not prove copyright ownership (§10).",
      "Initial territory is the United States (§5).",
      "No contractual per-stream payment is promised under the initial model (§13).",
      "Subscription payment does not guarantee publication (§12, §14).",
    ],
  };
}

export type SignAgreementInput = {
  userId: number;
  artistLegalName: string;
  artistName: string;
  artistEmail: string;
  artistCountry: string;
  artistAddress?: string;
  artistSignature: string;
  confirmAge18: boolean;
  confirmReadUnderstood: boolean;
  confirmAuthority: boolean;
  confirmNoPerStreamPromise: boolean;
  confirmAuddNotOwnership: boolean;
  discloseExistingDeals?: string;
  ip?: string | null;
  userAgent?: string | null;
};

export async function signArtistAgreement(input: SignAgreementInput) {
  await ensureMusicArtistAgreementTables();
  if (!input.confirmAge18 || !input.confirmReadUnderstood || !input.confirmAuthority) {
    throw new Error("Required consents missing");
  }
  if (!input.confirmNoPerStreamPromise || !input.confirmAuddNotOwnership) {
    throw new Error("Required acknowledgements missing (§10 / §13)");
  }
  const legal = input.artistLegalName.trim();
  const name = input.artistName.trim();
  const email = input.artistEmail.trim();
  const country = input.artistCountry.trim() || "United States";
  const signature = input.artistSignature.trim();
  if (legal.length < 2 || name.length < 1 || !email.includes("@") || signature.length < 2) {
    throw new Error("Invalid artist identity or signature");
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, input.userId));
  if (!user) throw new Error("User not found");
  const ageOk = isAtLeast18((user as any).dateOfBirth);
  if (ageOk === false) throw new Error("Artist must be at least 18 years old");

  // One active agreement per version — supersede prior active rows for this version.
  await db.execute(sql`
    UPDATE music_artist_agreements
    SET status = 'superseded', terminated_at = NOW()
    WHERE user_id = ${input.userId}
      AND status = 'active'
      AND contract_version = ${MUSIC_ARTIST_AGREEMENT_VERSION}
  `);

  const agreementId = randomUUID();
  const verificationId = `FM-LIC-${MUSIC_ARTIST_AGREEMENT_VERSION}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const now = new Date();
  const effectiveDate = now.toISOString().slice(0, 10);
  const expiresAt = new Date(now.getTime());
  expiresAt.setFullYear(expiresAt.getFullYear() + 1);
  const flexaRep = "Flexa Technology LLC";
  const flexaSig = `Flexa e-sign system · ${verificationId}`;

  const rendered = renderAgreementTemplate({
    effective_date: effectiveDate,
    agreement_id: agreementId,
    artist_legal_name: legal,
    artist_name: name,
    artist_email: email,
    artist_country: country,
    artist_address: (input.artistAddress || "").trim(),
    artist_account_id: String(input.userId),
    artist_signature: signature,
    signature_date: now.toISOString(),
    flexa_representative: flexaRep,
    flexa_signature: flexaSig,
    verification_id: verificationId,
    licensed_territory: "United States",
    recording_owner: legal,
    composition_owner: legal,
  });
  const integrityHash = sha256(rendered);
  const consent = {
    confirmAge18: true,
    confirmReadUnderstood: true,
    confirmAuthority: true,
    confirmNoPerStreamPromise: true,
    confirmAuddNotOwnership: true,
    discloseExistingDeals: (input.discloseExistingDeals || "").trim() || null,
    ip: input.ip || null,
    userAgent: input.userAgent || null,
    signedAt: now.toISOString(),
    contractVersion: MUSIC_ARTIST_AGREEMENT_VERSION,
  };

  const { rows } = await db.execute(sql`
    INSERT INTO music_artist_agreements (
      agreement_id, verification_id, user_id, contract_version,
      effective_date, expires_at,
      artist_legal_name, artist_name, artist_email, artist_country, artist_address, artist_account_id,
      artist_signature, signature_date, flexa_representative, flexa_signature,
      rendered_body, integrity_hash, consent_records, status
    ) VALUES (
      ${agreementId}, ${verificationId}, ${input.userId}, ${MUSIC_ARTIST_AGREEMENT_VERSION},
      ${effectiveDate}::date, ${expiresAt.toISOString()}::timestamptz,
      ${legal}, ${name}, ${email}, ${country}, ${(input.artistAddress || "").trim() || null}, ${input.userId},
      ${signature}, ${now.toISOString()}::timestamptz, ${flexaRep}, ${flexaSig},
      ${rendered}, ${integrityHash}, ${JSON.stringify(consent)}::jsonb, 'active'
    )
    RETURNING *
  `);
  return rows?.[0] ?? null;
}

export async function attachRecordingToAgreement(input: {
  userId: number;
  trackId: number;
  trackTitle: string;
  artistName: string;
  composerName?: string | null;
  producerName?: string | null;
  recordingOwner?: string | null;
  compositionOwner?: string | null;
  isrc?: string | null;
  rightsDocumentIds?: string | null;
  audioHash?: string | null;
  licensedTerritory?: string | null;
}) {
  const ag = await requireActiveArtistAgreement(input.userId);
  const rowId = Number((ag as any).id);
  await db.execute(sql`
    INSERT INTO music_agreement_recordings (
      agreement_row_id, track_id, track_title, artist_name,
      composer_name, producer_name, recording_owner, composition_owner,
      isrc, rights_document_ids, licensed_territory, audio_hash
    ) VALUES (
      ${rowId}, ${input.trackId}, ${input.trackTitle}, ${input.artistName},
      ${input.composerName ?? null}, ${input.producerName ?? null},
      ${input.recordingOwner ?? (ag as any).artist_legal_name},
      ${input.compositionOwner ?? (ag as any).artist_legal_name},
      ${input.isrc ?? null}, ${input.rightsDocumentIds ?? null},
      ${input.licensedTerritory || "United States"}, ${input.audioHash ?? null}
    )
  `);
  await db.execute(sql`
    UPDATE music_tracks SET artist_agreement_id = ${rowId}, updated_at = NOW()
    WHERE id = ${input.trackId}
  `);
  return ag;
}

export async function requestAgreementTermination(userId: number, noticeDays = 30) {
  const ag = await getActiveArtistAgreement(userId);
  if (!ag) throw new Error("No active agreement");
  const notice = Math.max(0, Math.min(90, noticeDays));
  // Mark as termination_pending; expires_at / status handled by ops — keep active until notice elapses for streaming continuity per §17.
  const patch = JSON.stringify({
    terminationRequestedAt: new Date().toISOString(),
    terminationNoticeDays: notice,
  });
  await db.execute(sql`
    UPDATE music_artist_agreements
    SET consent_records = COALESCE(consent_records, '{}'::jsonb) || ${patch}::jsonb
    WHERE id = ${(ag as any).id}
  `);
  return { agreementId: (ag as any).agreement_id, noticeDays: notice };
}
