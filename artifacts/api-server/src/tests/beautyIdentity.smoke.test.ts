import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("beauty identity verification smoke", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/beauty.ts"), "utf8");
  const docAccess = readFileSync(resolve(__dirname, "../lib/beautyDocAccess.ts"), "utf8");

  it("exposes privacy, owner, document, and admin identity routes", () => {
    for (const path of [
      '"/beauty/identity/privacy-notice"',
      '"/beauty/identity/document"',
      '"/beauty/my-businesses/:id/identity"',
      '"/beauty/admin/identity/pending"',
      '"/beauty/admin/identity/:idvId/decide"',
    ]) {
      expect(routes).toContain(path);
    }
    expect(routes).toContain("requireSuperAdmin");
    expect(routes).toContain("serveBeautyIdentityDocument");
  });

  it("stores and serves documents only under beauty-idv/{userId}/", () => {
    expect(docAccess).toContain('BEAUTY_IDV_KEY_PREFIX = "beauty-idv"');
    expect(docAccess).toContain("assertOwnedBeautyIdvKey");
    expect(docAccess).toContain("${BEAUTY_IDV_KEY_PREFIX}/${userId}/");
    expect(routes).toContain("assertOwnedBeautyIdvKey");
    expect(routes).toContain("uploadBeautyIdentityDoc");
    expect(routes).toContain("beauty-idv prefix");
  });

  it("rejects arbitrary client keys and strips private keys from public JSON", () => {
    expect(docAccess).toContain('if (!key.startsWith(prefix)) return null');
    expect(docAccess).not.toMatch(/documentFrontKey:/);
    expect(docAccess).toContain("publicIdentityStatus");
    expect(routes).toContain("publicIdentityStatus(created)");
    expect(routes).toContain("publicIdentityStatus(latest)");
  });

  it("does not auto-approve providers via Market KYC reuse", () => {
    expect(routes).toContain("reuseMarketKyc");
    expect(routes).toContain("not available for Séduire Beauty");
    expect(routes).not.toMatch(/reusedMarketKyc:\s*true[\s\S]*identityStatus:\s*"verified"/);
  });

  it("serves identity documents via signed Wasabi URLs only", () => {
    expect(docAccess).toMatch(/IDV_PRIVATE_STORAGE_UNAVAILABLE/);
    expect(docAccess).toContain("getSignedStreamUrl");
    expect(docAccess).not.toMatch(/getPublicUrl\(key\)/);
  });

  it("updates business identityStatus on submit and admin decide", () => {
    expect(routes).toContain('identityStatus: "pending_review"');
    expect(routes).toContain("identityStatus: decision");
    expect(routes).toContain("beautyIdentityVerificationsTable");
  });
});