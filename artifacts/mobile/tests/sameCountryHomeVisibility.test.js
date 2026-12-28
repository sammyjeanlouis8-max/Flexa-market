/**
 * Home must surface new same-country listings for every shopper.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

describe("same-country home visibility", () => {
  it("staff / All Countries default away from Pour toi to Nouveautés", () => {
    const src = read("app/(tabs)/index.tsx");
    assert.match(src, /isStaffHome \|\| isAllCountries/);
    assert.match(src, /current === "for_you" \? "newest"/);
  });

  it("still skips personalized feed for staff like web Featured", () => {
    const src = read("app/(tabs)/index.tsx");
    assert.match(src, /!isStaffHome/);
    assert.match(src, /!isAllCountries/);
  });
});
