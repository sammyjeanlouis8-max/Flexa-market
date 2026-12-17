import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function read(rel: string): string {
  return readFileSync(path.join(root, rel), "utf8");
}

describe("store-ready personalized + session hydrate", () => {
  it("creates search_history on startup migrations", () => {
    const src = read("lib/migrations.ts");
    expect(src).toContain("CREATE TABLE IF NOT EXISTS search_history");
    expect(src).toContain("search_history_user_query_uniq");
  });

  it("personalized feed fail-opens when signals fail", () => {
    const src = read("routes/listings.ts");
    expect(src).toContain("personalized: search_history unavailable");
    // V2 fail-open still returns listings[] + degraded, with pagination metadata.
    expect(src).toContain("degraded: true");
    expect(src).toContain("GET personalized ERROR — returning empty feed");
    expect(src).toContain("GET search-history ERROR — returning empty");
    expect(src).toContain("POST search-history ERROR — ignored");
  });

  it("personalized feed canonicalizes viewer country before filtering", () => {
    const src = read("routes/listings.ts");
    const personalized = src.slice(src.indexOf('"/listings/personalized"'));
    expect(personalized).toContain("canonicalizeMarketplaceCountry(req.user?.country)");
    // Raw trim-only matching (HT vs Haiti) must not be the market source.
    expect(personalized).not.toMatch(
      /const market = req\.user\?\.country\?\.trim\(\)/,
    );
  });

  it("uses a softer rate limit for /auth/me than login", () => {
    const src = read("routes/index.ts");
    expect(src).toContain("sessionMeLimiter");
    expect(src).toMatch(/router\.use\("\/auth\/me",\s*sessionMeLimiter\)/);
    expect(src).toMatch(/router\.use\("\/auth\/login",\s*authLimiter\)/);
    const meMax = src.match(/sessionMeLimiter[\s\S]*?max:\s*(\d+)/);
    const loginMax = src.match(/const authLimiter[\s\S]*?max:\s*(\d+)/);
    expect(Number(meMax?.[1])).toBeGreaterThan(Number(loginMax?.[1]));
  });
});
