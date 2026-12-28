import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertOwnedServicesIdvKey, SERVICES_IDV_PREFIX } from "../lib/servicesDocAccess";

describe("services identity verification ownership (SVC-IDV-KEY)", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/services.ts"), "utf8");
  const docAccess = readFileSync(resolve(__dirname, "../lib/servicesDocAccess.ts"), "utf8");

  it("exposes document serve + owned-key submit routes", () => {
    expect(routes).toContain('"/services/identity/document"');
    expect(routes).toContain('"/services/my-businesses/:id/identity"');
    expect(routes).toContain("serveServicesIdentityDocument");
    expect(routes).toContain("assertOwnedServicesIdvKey");
    expect(routes).toContain("uploadServicesIdentityDoc");
  });

  it("stores documents only under services-idv/{userId}/", () => {
    expect(docAccess).toContain(`SERVICES_IDV_PREFIX = "services-idv"`);
    expect(docAccess).toContain("${SERVICES_IDV_PREFIX}/${userId}/");
    expect(docAccess).toContain("getSignedStreamUrl");
    expect(docAccess).toContain("IDV_PRIVATE_STORAGE_UNAVAILABLE");
    expect(docAccess).not.toMatch(/getPublicUrl\(key\)/);
  });

  it("rejects arbitrary and cross-account storage keys", () => {
    expect(() => assertOwnedServicesIdvKey(42, "evil/other/key", "documentFrontKey")).toThrow(/owned storage/);
    expect(() => assertOwnedServicesIdvKey(42, `${SERVICES_IDV_PREFIX}/99/doc.jpg`, "documentFrontKey")).toThrow(
      /owned storage/,
    );
    expect(() => assertOwnedServicesIdvKey(42, `${SERVICES_IDV_PREFIX}/42/../99/x`, "selfieKey")).toThrow(/Invalid/);
    const ok = assertOwnedServicesIdvKey(42, `${SERVICES_IDV_PREFIX}/42/front.jpg`, "documentFrontKey");
    expect(ok).toBe(`${SERVICES_IDV_PREFIX}/42/front.jpg`);
  });

  it("never returns raw document keys in owner identity listing", () => {
    expect(routes).toContain("Never return document keys to owners after submit");
    expect(routes).not.toMatch(/documentFrontKey:\s*servicesIdentityVerificationsTable\.documentFrontKey/);
  });

  it("admin decide remains Super Admin gated", () => {
    expect(routes).toContain('"/services/admin/identity/:id/decide"');
    expect(routes).toContain("requireSuperAdmin");
  });
});
