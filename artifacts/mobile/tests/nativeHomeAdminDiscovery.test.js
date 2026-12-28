/**
 * Native Home must match web for staff: discovery feed, not Pour toi.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const mobile = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(mobile, rel), "utf8");

describe("native home admin discovery parity", () => {
  it("skips personalized feed for admin/superadmin like web", () => {
    const src = read("app/(tabs)/index.tsx");
    assert.match(src, /hasMinRole\(user,\s*"admin"\)/);
    assert.match(src, /!isStaffHome/);
    assert.match(src, /usePersonalizedFeed/);
  });

  it("planBoosts treats HT and Haiti as the same market", () => {
    const src = read("lib/planBoosts.ts");
    assert.match(src, /sameMarketplaceCountry/);
    assert.match(src, /ht:\s*"Haiti"/);
  });
});
