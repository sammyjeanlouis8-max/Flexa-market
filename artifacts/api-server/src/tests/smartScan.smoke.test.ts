import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

describe("smart scan smoke", () => {
  const providers = readFileSync(resolve(root, "lib/smartScanProviders.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/smartScan.ts"), "utf8");
  const indexRoutes = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const globalSearch = readFileSync(resolve(root, "routes/global-search.ts"), "utf8");
  const access = readFileSync(resolve(root, "lib/autopartsAccess.ts"), "utf8");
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
    expect(providers).toContain("validateBarcodeChecksum");
    expect(providers).toContain("checkSmartScanRateLimit");
    expect(routes).not.toContain("BARCODE_LOOKUP_API_KEY");
    expect(routes).not.toContain("process.env.UPCITEMDB_API_KEY");
    expect(routes).not.toContain("TECDOC_API_KEY");
    expect(providers).toContain("getProviderEnvSecretNames");
  });

  it("enforces Flexa QR allowlist and never auto-opens external URLs", () => {
    expect(providers).toContain("isAllowedFlexaQrPayload");
    expect(providers).toContain("isWalletOrPaymentQrPayload");
    expect(providers).toContain("verifySignedFlexaQr");
    expect(routes).toContain("isAllowedFlexaQrPayload");
    expect(routes).toContain("isWalletOrPaymentQrPayload");
    expect(routes).toContain("verifySignedFlexaQr");
    expect(routes).toContain("never auto-open");
    expect(routes).toContain("openUrl: null");
    expect(routes).not.toContain("res.redirect(payload)");
  });

  it("marks AI photo matches as non-verified and uses Gemini not Anthropic", () => {
    expect(routes).toContain("ai_unverified");
    expect(routes).toContain("verified: false");
    expect(routes).toContain("non-verified");
    expect(routes).toContain("analyzeVisualSearchImage");
    expect(routes).not.toContain("@anthropic-ai/sdk");
    expect(routes).not.toContain("claude-haiku");
    expect(access).toContain('SMART_SCAN_MODES = ["photo", "barcode", "qr", "manual"]');
  });

  it("fail-closes on country and blocks request-country spoof on manual", () => {
    expect(routes).toContain("COUNTRY_REQUIRED");
    expect(routes).toContain("requireMarketplaceCountry");
    expect(routes).toContain("resolveBuyerCountry");
    expect(routes).not.toContain('String(body.country || req.user?.country || "").trim() || null');
    expect(routes).toContain("countriesMatch");
  });

  it("analyzes Wasabi keys via secure fetch helper", () => {
    expect(routes).toContain("fetchSmartScanWasabiImage");
    expect(routes).not.toContain("AI analysis pending client keywords");
  });

  it("supports marketplace + autoparts modules and exports global search helper", () => {
    expect(routes).toContain("searchMarketByText");
    expect(routes).toContain('module: "market"');
    expect(globalSearch).toContain("export async function runGlobalSearchQuery");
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

  it("native search debounce + abort + Smart Scan camera entry", async () => {
    // The category navigation fix replaced the old debounce hook and inline
    // controller with a stable request slot; verify the behavior, not old names.
    expect(mobileSearch).toMatch(/setTimeout\(\(\) => setSearchQuery\(query\.trim\(\)\), 350\)/);
    expect(mobileSearch).toContain("return () => clearTimeout(timer)");
    expect(mobileSearch).toContain("createCatalogRequestSlot()");
    expect(mobileSearch).toContain("request.run((signal) => fetchGlobalSearch(");
    expect(mobileSearch).toContain("listingSlot.cancel()");
    expect(mobileSearch).toContain('onCameraPress={() => router.push("/smart-scan"');
    const { createCatalogRequestSlot } = await import("../../../mobile/lib/searchCatalog");
    const slot = createCatalogRequestSlot(1000);
    const old = slot.start();
    const pending = old.run(() => new Promise<never>(() => {}));
    const cancelled = expect(pending).rejects.toThrow("Catalog request cancelled");
    await Promise.resolve();
    const next = slot.start();
    expect(old.signal.aborted).toBe(true);
    expect(old.isCurrent()).toBe(false);
    await cancelled;
    expect(await next.run(async () => "new query")).toBe("new query");
    old.finish();
    expect(next.isCurrent()).toBe(true);
    next.finish();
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
