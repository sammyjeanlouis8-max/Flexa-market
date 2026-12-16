import { describe, expect, it } from "vitest";
import {
  MUSIC_ARTIST_AGREEMENT_VERSION,
  renderAgreementTemplate,
} from "../lib/musicArtistAgreementTemplate";
import { getAgreementPreviewPayload } from "../lib/musicArtistAgreement";

describe("musicArtistAgreementTemplate v1.0", () => {
  it("pins contract version 1.0", () => {
    expect(MUSIC_ARTIST_AGREEMENT_VERSION).toBe("1.0");
  });

  it("renders parties, AudD (§10), no per-stream promise (§13), and Schedule A placeholders", () => {
    const body = renderAgreementTemplate({
      effective_date: "2026-03-16",
      agreement_id: "test-agreement-id",
      artist_legal_name: "Jane Doe",
      artist_name: "JD Music",
      artist_email: "jane@example.com",
      artist_country: "United States",
      artist_address: "1 Main St",
      artist_account_id: "42",
      artist_signature: "Jane Doe",
      signature_date: "2026-03-16T12:00:00.000Z",
      flexa_representative: "Flexa Technology LLC",
      flexa_signature: "Flexa e-sign",
      verification_id: "FM-LIC-1.0-ABCD",
      track_title: "Demo Track",
      licensed_territory: "United States",
    });
    expect(body).toContain("Jane Doe");
    expect(body).toContain("test-agreement-id");
    expect(body).toContain("United States");
    expect(body).toMatch(/AudD/i);
    expect(body.toLowerCase()).toMatch(/no contractual per-stream/);
    expect(body).toContain("SCHEDULE A");
    expect(body).toContain("Demo Track");
    expect(body).not.toContain("{{artist_legal_name}}");
  });

  it("preview payload exposes eligibility and §10/§13 notes", () => {
    const preview = getAgreementPreviewPayload({
      id: 7,
      name: "Artist",
      email: "a@example.com",
      country: "United States",
      dateOfBirth: "2000-01-01",
      kycStatus: "approved",
    });
    expect(preview.contractVersion).toBe("1.0");
    expect(preview.eligibility.isAtLeast18).toBe(true);
    expect(preview.eligibility.identityVerified).toBe(true);
    expect(preview.notes.some((n) => /AudD/i.test(n))).toBe(true);
    expect(preview.notes.some((n) => /per-stream/i.test(n))).toBe(true);
  });
});
