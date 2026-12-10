import { describe, expect, it } from "vitest";
import {
  assertIdentityImageBuffer,
  requiresDocumentBack,
  resolveIdentityStatus,
  runTrustedIdentityChecks,
  toDbIdentityStatus,
} from "../lib/restaurantIdentityVerification";

describe("restaurantIdentityVerification", () => {
  it("requires back for non-passport docs", () => {
    expect(requiresDocumentBack("national_id")).toBe(true);
    expect(requiresDocumentBack("driving_license")).toBe(true);
    expect(requiresDocumentBack("other")).toBe(true);
    expect(requiresDocumentBack("passport")).toBe(false);
  });

  it("resolveIdentityStatus only approves when all trusted checks pass", () => {
    expect(
      resolveIdentityStatus({
        documentsComplete: true,
        documentAuthentic: true,
        faceMatchPassed: true,
        livenessPassed: true,
        fraudDetected: false,
      }),
    ).toBe("approved");
    expect(
      resolveIdentityStatus({
        documentsComplete: true,
        documentAuthentic: true,
        faceMatchPassed: false,
        livenessPassed: false,
        fraudDetected: false,
      }),
    ).toBe("pending_review");
    expect(
      resolveIdentityStatus({
        documentsComplete: true,
        documentAuthentic: true,
        faceMatchPassed: true,
        livenessPassed: true,
        fraudDetected: true,
      }),
    ).toBe("pending_review");
  });

  it("maps approved → verified for DB", () => {
    expect(toDbIdentityStatus("approved")).toBe("verified");
    expect(toDbIdentityStatus("pending_review")).toBe("pending_review");
  });

  it("without IDV provider, face/liveness stay false (no fake success)", () => {
    const prev = {
      RESTAURANT_IDV_PROVIDER_URL: process.env.RESTAURANT_IDV_PROVIDER_URL,
      PERSONA_API_KEY: process.env.PERSONA_API_KEY,
      ONFIDO_API_TOKEN: process.env.ONFIDO_API_TOKEN,
      VERIFF_API_KEY: process.env.VERIFF_API_KEY,
    };
    delete process.env.RESTAURANT_IDV_PROVIDER_URL;
    delete process.env.PERSONA_API_KEY;
    delete process.env.ONFIDO_API_TOKEN;
    delete process.env.VERIFF_API_KEY;
    try {
      const { result, providerConfigured, blocker } = runTrustedIdentityChecks({
        documentsComplete: true,
        magicBytesOk: true,
      });
      expect(providerConfigured).toBe(false);
      expect(blocker).toMatch(/No trusted identity verification provider/);
      expect(result.faceMatchPassed).toBe(false);
      expect(result.livenessPassed).toBe(false);
      expect(resolveIdentityStatus(result)).toBe("pending_review");
    } finally {
      if (prev.RESTAURANT_IDV_PROVIDER_URL) process.env.RESTAURANT_IDV_PROVIDER_URL = prev.RESTAURANT_IDV_PROVIDER_URL;
      if (prev.PERSONA_API_KEY) process.env.PERSONA_API_KEY = prev.PERSONA_API_KEY;
      if (prev.ONFIDO_API_TOKEN) process.env.ONFIDO_API_TOKEN = prev.ONFIDO_API_TOKEN;
      if (prev.VERIFF_API_KEY) process.env.VERIFF_API_KEY = prev.VERIFF_API_KEY;
    }
  });

  it("validates JPEG magic bytes", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    const ok = assertIdentityImageBuffer(jpeg, "image/jpeg", "documentFront");
    expect(ok.ok).toBe(true);
    const bad = assertIdentityImageBuffer(Buffer.from("not-an-image!!!!"), "image/jpeg", "selfie");
    expect(bad.ok).toBe(false);
  });
});
