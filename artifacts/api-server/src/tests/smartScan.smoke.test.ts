import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("smart scan smoke", () => {
  const providers = readFileSync(resolve(root, "lib/smartScanProviders.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/smartScan.ts"), "utf8");
  const indexRoutes = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const globalSearch = readFileSync(resolve(root, "routes/global-search.ts"), "utf8");
  const mobileScan = readFileSync(
    resolve(root, "../../mobile/app/smart-scan.tsx"),
    "utf8",
  );
  const mobileSearch = readFileSync(
    resolve(root, "../../mobile/app/(tabs)/search.tsx"),
    "utf8",
  );
  const mobileApi = readFileSync(
    resolve(root, "../../mobile/lib/smartScanApi.ts"),
    "utf8",
  );

  let validateBarcodeChecksum: (code: string) => { ok: boolean };
  let isWalletOrPaymentQrPayload: (payload: string) => boolean;
  let verifySignedFlexaQr: (token: string) => { verified: boolean };

  beforeAll(async () => {
    process.env.DATABASE_URL ||= "postgres://postgres:postgres@127.0.0.1:5432/flexa_test";
    process.env.SESSION_SECRET ||= "test-session-secret-at-least-32-chars";
    const mod = await import("../lib/smartScanProviders");
    validateBarcodeChecksum = mod.validateBarcodeChecksum;
    isWalletOrPaymentQrPayload = mod.isWalletOrPaymentQrPayload;
    verifySignedFlexaQr = mod.verifySignedFlexaQr;
  });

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
    expect(providers).toContain("validateBarcodeChecksum");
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
    expect(providers).toContain("isWalletOrPaymentQrPayload");
    expect(providers).toContain("verifySignedFlexaQr");
    expect(routes).toContain("isAllowedFlexaQrPayload");
    expect(routes).toContain("never auto-open");
    expect(routes).toContain("openUrl: null");
    expect(routes).toContain("External or unsupported QR payloads are not auto-opened");
    expect(routes).toContain("isWalletOrPaymentQrPayload");
    expect(routes).not.toContain("res.redirect(payload)");
  });

  it("marks AI photo matches as non-verified and uses Gemini not Anthropic", () => {
    expect(routes).toContain("ai_unverified");
    expect(routes).toContain("verified: false");
    expect(routes).toContain("non-verified");
    expect(routes).toContain("analyzeVisualSearchImage");
    expect(routes).toContain("visualEmbeddingSearch: false");
    expect(routes).not.toContain("@anthropic-ai/sdk");
    expect(routes).not.toContain("claude-haiku");
  });

  it("fail-closes on country and blocks request-country spoof on manual", () => {
    expect(routes).toContain("COUNTRY_REQUIRED");
    expect(routes).toContain("requireScanCountry");
    expect(routes).toContain("resolveBuyerCountry");
    expect(routes).not.toContain('String(body.country || req.user?.country || "").trim() || null');
    expect(routes).toContain("countriesMatch");
    expect(routes).toContain("COUNTRY_MISMATCH");
  });

  it("analyzes owned Wasabi keys and rejects arbitrary keys", () => {
    expect(routes).toContain("assertOwnedWasabiKey");
    expect(routes).toContain("getWasabiObject");
    expect(routes).toContain("WASABI_KEY_FORBIDDEN");
    expect(routes).not.toContain("AI analysis pending client keywords");
  });

  it("searches across modules via runGlobalSearchQuery", () => {
    expect(globalSearch).toContain("export async function runGlobalSearchQuery");
    expect(routes).toContain("runGlobalSearchQuery");
    expect(routes).toContain("matches");
  });

  it("restricts QR generate to merchant published listings", () => {
    expect(routes).toContain("Only published listings can get a Flexa product QR");
    expect(routes).toContain("Approved store required to generate Flexa QR");
    expect(routes).toContain("buildFlexaProductQr");
    expect(routes).toContain("buildFlexaStoreQr");
  });

  it("native client does not auto-navigate to the first Autoparts hit", () => {
    expect(mobileScan).toContain("Never auto-open the first approximate match");
    expect(mobileScan).not.toContain("router.push(`/autoparts/product/${scan.matches[0]");
    expect(mobileApi).toContain("data.listing");
  });

  it("native search debounce + abort + Smart Scan camera entry", () => {
    expect(mobileSearch).toContain("useDebouncedValue");
    expect(mobileSearch).toContain("AbortController");
    expect(mobileSearch).toContain('onCameraPress={() => router.push("/smart-scan"');
  });

  it("validates barcode checksums without inventing expansion", () => {
    expect(validateBarcodeChecksum("5901234123457").ok).toBe(true);
    expect(validateBarcodeChecksum("5901234123450").ok).toBe(false);
    expect(validateBarcodeChecksum("ABC-123").ok).toBe(true);
    expect(isWalletOrPaymentQrPayload("flexa:wallet:abc")).toBe(true);
    expect(isWalletOrPaymentQrPayload("flexa:product:12")).toBe(false);
    expect(verifySignedFlexaQr("nope").verified).toBe(false);
  });
});
