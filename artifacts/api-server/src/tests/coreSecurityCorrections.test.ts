/**
 * CORE-011 … CORE-015 security correction regressions.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const apiRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = join(apiRoot, "../../..");

function read(rel: string) {
  return readFileSync(join(repoRoot, rel), "utf8");
}

describe("CORE-011 JWT TTL shortened", () => {
  it("defaults access tokens to 7d (not 365d) via getJwtExpiresIn", () => {
    const auth = read("artifacts/api-server/src/lib/auth.ts");
    assert.match(auth, /getJwtExpiresIn/);
    assert.match(auth, /JWT_EXPIRES_IN/);
    assert.match(auth, /"7d"/);
    assert.doesNotMatch(auth, /expiresIn:\s*"365d"/);
  });
});

describe("CORE-012 register password min length", () => {
  it("Zod RegisterBody requires min 8 and auth route double-checks", () => {
    const zod = read("lib/api-zod/src/generated/api.ts");
    assert.match(zod, /password":\s*zod\.string\(\)\.min\(8/);
    const authLib = read("artifacts/api-server/src/lib/auth.ts");
    assert.match(authLib, /MIN_PASSWORD_LENGTH = 8/);
    const authRoute = read("artifacts/api-server/src/routes/auth.ts");
    assert.match(authRoute, /password\.length < (?:8|MIN_PASSWORD_LENGTH)/);
  });
});

describe("CORE-013 put-proxy image magic sniff", () => {
  it("storage put-proxy imports detectMimeFromMagic and gates image uploads", () => {
    const storage = read("artifacts/api-server/src/routes/storage.ts");
    assert.match(storage, /detectMimeFromMagic/);
    assert.match(storage, /needsImageMagic/);
    assert.match(storage, /Image content does not match/);
    const ai = read("artifacts/api-server/src/lib/aiImageSecurity.ts");
    assert.match(ai, /export function detectMimeFromMagic/);
  });
});

describe("CORE-014 native wallet API quarantine", () => {
  it("walletApi customer calls throw NATIVE_WALLET_DISABLED", () => {
    const wallet = read("artifacts/mobile/lib/walletApi.ts");
    assert.match(wallet, /NATIVE_WALLET_DISABLED/);
    assert.match(wallet, /assertNativeWalletBlocked/);
    assert.match(wallet, /fetchWalletBalance[\s\S]*assertNativeWalletBlocked/);
    const checkout = read("artifacts/mobile/lib/checkoutApi.ts");
    assert.match(checkout, /Wallet is not available in the native app/);
  });
});

describe("CORE-015 boost admin hasRole", () => {
  it("listings boost gate uses hasRole not role.includes", () => {
    const listings = read("artifacts/api-server/src/routes/listings.ts");
    assert.match(listings, /!hasRole\(req\.user,\s*"admin"\)/);
    assert.doesNotMatch(
      listings,
      /sellerId !== req\.userId && !\(req as any\)\.user\?\.role\?\.includes\("admin"\)/,
    );
  });
});

describe("CORE-009 analytics soft-ignore", () => {
  it("invalid site-visit body returns 204 not 400", () => {
    const analytics = read("artifacts/api-server/src/routes/analytics.ts");
    assert.match(analytics, /status\(204\)/);
    assert.doesNotMatch(
      analytics,
      /Invalid visitorKey or sessionId[\s\S]{0,40}status\(400\)/,
    );
  });
});

describe("catalog engagement omit preserved (#432)", () => {
  it("listings Drizzle map still omits like_count columns", () => {
    const schema = read("lib/db/src/schema/listings.ts");
    assert.doesNotMatch(schema, /likeCount:\s*integer\("like_count"\)/);
    assert.match(schema, /do NOT map those columns on this Drizzle table/i);
  });
});
