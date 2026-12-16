import { describe, expect, it } from "vitest";
import {
  assertCanPublishTrack,
  artistsLikelySame,
  statusFromAuddResult,
  BLOCKED_COPYRIGHT_STATUSES,
} from "../lib/musicCopyrightGate";

describe("musicCopyrightGate — AudD semantics", () => {
  it("treats AudD no-match as unverified_no_match, never verified", () => {
    const mapped = statusFromAuddResult(
      { ok: true, configured: true, match: null, rawStatus: "success" },
      "Local Artist",
    );
    expect(mapped.status).toBe("unverified_no_match");
    expect(mapped.status).not.toBe("verified");
    expect(mapped.note.toLowerCase()).toMatch(/never/);
    expect(BLOCKED_COPYRIGHT_STATUSES.has(mapped.status)).toBe(true);
  });

  it("flags conflicting catalog matches as matched_conflict", () => {
    const mapped = statusFromAuddResult(
      {
        ok: true,
        configured: true,
        match: { artist: "Taylor Swift", title: "Shake It Off" },
        rawStatus: "success",
      },
      "Random Uploader",
    );
    expect(mapped.status).toBe("matched_conflict");
    expect(assertCanPublishTrack({ copyrightStatus: mapped.status, rightsAttestedAt: new Date() }).allowed).toBe(
      false,
    );
  });

  it("requires rights attestation even for matched_same_artist", () => {
    const mapped = statusFromAuddResult(
      {
        ok: true,
        configured: true,
        match: { artist: "Jean Louis", title: "Demo" },
        rawStatus: "success",
      },
      "Jean Louis",
    );
    expect(mapped.status).toBe("matched_same_artist");
    expect(artistsLikelySame("Jean Louis", "Jean Louis")).toBe(true);
    expect(
      assertCanPublishTrack({
        copyrightStatus: mapped.status,
        rightsAttestedAt: null,
      }).allowed,
    ).toBe(false);
    expect(
      assertCanPublishTrack({
        copyrightStatus: mapped.status,
        rightsAttestedAt: new Date(),
        rightsAttestationText: "I own this master",
      }).allowed,
    ).toBe(true);
  });

  it("blocks unverified and dmca from publish", () => {
    expect(assertCanPublishTrack({ copyrightStatus: "unverified", rightsAttestedAt: new Date() }).allowed).toBe(
      false,
    );
    expect(assertCanPublishTrack({ copyrightStatus: "dmca", rightsAttestedAt: new Date() }).allowed).toBe(false);
    expect(
      assertCanPublishTrack({
        copyrightStatus: "cleared_with_docs",
        rightsAttestedAt: new Date(),
      }).allowed,
    ).toBe(true);
  });
});
