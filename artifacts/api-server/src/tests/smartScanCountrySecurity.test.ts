import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  sanitizeSmartScanObjectKey,
  isAllowedSmartScanObjectKey,
} from "../lib/smartScanWasabi";

const root = resolve(__dirname, "..");
const routes = readFileSync(resolve(root, "routes/smartScan.ts"), "utf8");

describe("smart scan country + wasabi security", () => {
  it("requires marketplace country via resolveBuyerCountry (no Haiti silent default)", () => {
    expect(routes).toContain("resolveBuyerCountry");
    expect(routes).toContain("COUNTRY_REQUIRED");
    expect(routes).toContain("Select a marketplace country");
    expect(routes).not.toMatch(/country\s*=\s*["']Haiti["']/i);
    expect(routes).not.toMatch(/\|\|\s*["']HT["']/);
  });

  it("locks QR product/store visibility to matching country", () => {
    expect(routes).toContain("countriesMatch(listing.country, country)");
    expect(routes).toContain("countriesMatch(store.country, country)");
  });

  it("requires approved autoparts stores for listing search results", () => {
    expect(routes).toContain('eq(autopartsStoresTable.status, "approved")');
    expect(routes).toContain("innerJoin(autopartsStoresTable");
  });

  it("manual route uses authoritative country resolver (not body.country spoof)", () => {
    expect(routes).toContain("requireMarketplaceCountry");
    expect(routes).not.toMatch(
      /const country = String\(body\.country \|\| req\.user\?\.country/,
    );
  });

  it("photo analysis prefers Gemini and securely fetches Wasabi keys", () => {
    expect(routes).toContain("analyzeVisualSearchImage");
    expect(routes).toContain("fetchSmartScanWasabiImage");
    expect(routes).toContain("validateAiImageUpload");
    expect(routes).not.toContain("@anthropic-ai/sdk");
    expect(routes).not.toContain("claude-haiku");
  });

  it("returns module-aware market + autoparts results", () => {
    expect(routes).toContain('module: "market"');
    expect(routes).toContain('module: "autoparts"');
    expect(routes).toContain("searchMarketByText");
    expect(routes).toContain("ai_unverified");
    expect(routes).toContain("Never treat suggestions as product authenticity");
  });

  it("rejects SSRF and path traversal Wasabi keys", () => {
    expect(sanitizeSmartScanObjectKey("https://evil.example/x.jpg")).toBeNull();
    expect(sanitizeSmartScanObjectKey("../secrets/id.jpg")).toBeNull();
    expect(sanitizeSmartScanObjectKey("/etc/passwd")).toBeNull();
    expect(sanitizeSmartScanObjectKey("uploads/smart-scan/a.jpg")).toBe("uploads/smart-scan/a.jpg");
    expect(isAllowedSmartScanObjectKey("uploads/smart-scan/a.jpg")).toBe(true);
    expect(isAllowedSmartScanObjectKey("private/kyc/selfie.jpg")).toBe(false);
  });
});
