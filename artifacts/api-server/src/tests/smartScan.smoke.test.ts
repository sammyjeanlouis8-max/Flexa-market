import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("smart scan smoke", () => {
  const providers = readFileSync(resolve(root, "lib/smartScanProviders.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/smartScan.ts"), "utf8");
  const indexRoutes = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const access = readFileSync(resolve(root, "lib/autopartsAccess.ts"), "utf8");

  it("mounts smartScanRouter", () => {
    expect(indexRoutes).toContain('import smartScanRouter from "./smartScan"');
    expect(indexRoutes).toContain("router.use(smartScanRouter)");
  });

  it("exposes smart scan endpoints", () => {
    for (const path of [
      '"/smart-scan/barcode"',
      '"/smart-scan/qr"',
      '"/smart-scan/photo"',
      '"/smart-scan/manual"',
      '"/smart-scan/history"',
      '"/smart-scan/qr/generate"',
    ]) {
      expect(routes).toContain(path);
    }
  });

  it("defines barcode provider stubs behind env gates without client secrets", () => {
    expect(providers).toContain("normalizeBarcode");
    expect(providers).toContain("lookupInternal");
    expect(providers).toContain("lookupExternalProviders");
    expect(providers).toContain("barcode_lookup");
    expect(providers).toContain("upcitemdb");
    expect(providers).toContain("tecdoc");
    expect(providers).toContain("SMART_SCAN_BARCODE_LOOKUP_ENABLED");
    expect(providers).toContain("BARCODE_LOOKUP_API_KEY");
    expect(providers).toContain("UPCITEMDB_API_KEY");
    expect(providers).toContain("TECDOC_API_KEY");
    expect(providers).toContain("checkSmartScanRateLimit");
    // Never expose secret env values to client responses
    expect(routes).not.toContain("BARCODE_LOOKUP_API_KEY");
    expect(routes).not.toContain("process.env.UPCITEMDB_API_KEY");
    expect(routes).not.toContain("TECDOC_API_KEY");
    expect(providers).toContain("getProviderEnvSecretNames");
  });

  it("enforces Flexa QR allowlist and never auto-opens external URLs", () => {
    expect(providers).toContain("flexa:product:");
    expect(providers).toContain("flexa:store:");
    expect(providers).toContain("isAllowedFlexaQrPayload");
    expect(providers).toContain("parseFlexaQrPayload");
    expect(routes).toContain("isAllowedFlexaQrPayload");
    expect(routes).toContain("never auto-open");
    expect(routes).toContain("openUrl: null");
    expect(routes).toContain("External or unsupported QR payloads are not auto-opened");
    expect(routes).not.toContain("res.redirect(payload)");
  });

  it("marks AI photo matches as non-verified", () => {
    expect(routes).toContain("ai_unverified");
    expect(routes).toContain("verified: false");
    expect(routes).toContain("non-verified");
    expect(access).toContain('SMART_SCAN_MODES = ["photo", "barcode", "qr", "manual"]');
  });

  it("requires country and supports marketplace + autoparts modules", () => {
    expect(routes).toContain("COUNTRY_REQUIRED");
    expect(routes).toContain("resolveBuyerCountry");
    expect(routes).toContain("searchMarketByText");
    expect(routes).toContain("fetchSmartScanWasabiImage");
    expect(routes).toContain("analyzeVisualSearchImage");
  });

  it("restricts QR generate to merchant published listings", () => {
    expect(routes).toContain("Only published listings can get a Flexa product QR");
    expect(routes).toContain("Approved store required to generate Flexa QR");
    expect(routes).toContain("buildFlexaProductQr");
    expect(routes).toContain("buildFlexaStoreQr");
  });
});
