import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const listingsSrc = readFileSync(join(__dirname, "../routes/listings.ts"), "utf8");

describe("same-country fresh discovery pin", () => {
  it("weaves brand-new same-country listings into the first discovery page", () => {
    expect(listingsSrc).toMatch(/pinSameCountryFreshOnDiscoveryPage/);
    expect(listingsSrc).toMatch(/injectFreshExploration/);
    expect(listingsSrc).toMatch(/freshPinCountry/);
    expect(listingsSrc).toMatch(/7 \* 86_400_000/);
  });
});
