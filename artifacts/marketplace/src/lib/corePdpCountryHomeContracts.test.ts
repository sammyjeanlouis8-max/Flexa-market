/**
 * Static contracts for Core PDP + home country corrections.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("CORE-003 home country picker", () => {
  it("exposes country change controls on Home", () => {
    const home = readFileSync(join(root, "pages/Home.tsx"), "utf8");
    assert.match(home, /button-change-country/);
    assert.match(home, /home-country-picker/);
    assert.match(home, /SUPPORTED_COUNTRIES\.map/);
    assert.match(home, /setGuestCountry/);
  });
});

describe("PDP trust dedupe + return policy", () => {
  it("ListingDetail uses live return-policy and compact emerald labels", () => {
    const pdp = readFileSync(join(root, "pages/ListingDetail.tsx"), "utf8");
    assert.match(pdp, /\/api\/shipping\/return-policy/);
    assert.match(pdp, /returnPolicyText/);
    assert.match(pdp, /pdp-price-meta/);
    assert.match(pdp, /defaultValue: "Secure"/);
    assert.doesNotMatch(pdp, /getReturnDays\(country\)/);
    assert.doesNotMatch(pdp, /pdp-trust-bar/);
    assert.doesNotMatch(pdp, /pdp-service-advantages/);
  });
});
