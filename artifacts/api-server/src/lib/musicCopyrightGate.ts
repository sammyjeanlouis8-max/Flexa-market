/**
 * Flexa Music copyright publish gate.
 *
 * CRITICAL POLICY:
 *   An AudD **no-match** is NEVER proof of intellectual-property ownership.
 *   Tracks remain `unverified_no_match` and still require rights attestation
 *   + staff review (and optionally license documents) before publish.
 */
import type { AuddMatch, AuddRecognizeResult } from "./auddClient";

export type CopyrightStatus =
  | "unverified"
  | "unverified_no_match"
  | "matched_same_artist"
  | "matched_conflict"
  | "cleared_with_docs"
  | "verified"
  | "dmca"
  | "takedown";

/** Statuses that may be published (is_active=true) after staff action. */
export const PUBLISHABLE_COPYRIGHT_STATUSES: ReadonlySet<CopyrightStatus> = new Set([
  "cleared_with_docs",
  "verified",
  "matched_same_artist", // still requires rights_attestedAt
]);

export const BLOCKED_COPYRIGHT_STATUSES: ReadonlySet<CopyrightStatus> = new Set([
  "unverified",
  "unverified_no_match",
  "matched_conflict",
  "dmca",
  "takedown",
]);

export type PublishDecision =
  | { allowed: true; reason: string }
  | { allowed: false; reason: string; code: string };

export type RightsContext = {
  copyrightStatus: string | null | undefined;
  rightsAttestedAt?: Date | string | null;
  rightsAttestationText?: string | null;
  licenseDocUrl?: string | null;
  forceStaffOverride?: boolean; // super-admin explicit override only
};

function norm(s: string | null | undefined): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function artistsLikelySame(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return na.includes(nb) || nb.includes(na);
}

/**
 * Map AudD recognition into a copyright_status.
 * no-match → unverified_no_match (NOT verified).
 */
export function statusFromAuddResult(
  audd: AuddRecognizeResult,
  claimedArtist: string | null | undefined,
): { status: CopyrightStatus; match: AuddMatch | null; note: string } {
  if (!audd.ok && !audd.configured) {
    return {
      status: "unverified",
      match: null,
      note: "AudD not configured — scan skipped; ownership unproven.",
    };
  }
  if (!audd.ok) {
    return {
      status: "unverified",
      match: null,
      note: `AudD error: ${audd.error} — ownership unproven.`,
    };
  }
  if (!audd.match) {
    return {
      status: "unverified_no_match",
      match: null,
      note:
        "AudD returned no match. This is NEVER proof of intellectual-property ownership; rights attestation + staff review still required.",
    };
  }
  if (artistsLikelySame(claimedArtist, audd.match.artist)) {
    return {
      status: "matched_same_artist",
      match: audd.match,
      note: `AudD matched title/artist consistent with claim (${audd.match.artist} — ${audd.match.title}). Still requires rights attestation.`,
    };
  }
  return {
    status: "matched_conflict",
    match: audd.match,
    note: `AudD matched a different catalog work (${audd.match.artist} — ${audd.match.title}). Publish blocked pending dispute/docs.`,
  };
}

/**
 * Decide whether a track may be set is_active=true.
 */
export function assertCanPublishTrack(ctx: RightsContext): PublishDecision {
  if (ctx.forceStaffOverride) {
    return { allowed: true, reason: "Explicit staff override flag set" };
  }
  const status = String(ctx.copyrightStatus || "unverified") as CopyrightStatus;
  if (BLOCKED_COPYRIGHT_STATUSES.has(status) || !PUBLISHABLE_COPYRIGHT_STATUSES.has(status)) {
    return {
      allowed: false,
      code: "COPYRIGHT_BLOCK",
      reason: `copyright_status=${status} is not publishable. AudD no-match is never ownership proof.`,
    };
  }
  if (!ctx.rightsAttestedAt) {
    return {
      allowed: false,
      code: "RIGHTS_ATTESTATION_REQUIRED",
      reason: "Rights attestation timestamp required before publish.",
    };
  }
  if (status === "matched_same_artist" && !ctx.rightsAttestationText && !ctx.licenseDocUrl) {
    return {
      allowed: false,
      code: "LICENSE_EVIDENCE_REQUIRED",
      reason: "matched_same_artist requires attestation text or license document URL.",
    };
  }
  return { allowed: true, reason: `Publish allowed for status=${status}` };
}
