import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("seller profile listings stay openable", () => {
  it("loads public profile listings for the selected shopping country", () => {
    const profile = readFileSync(join(root, "pages/Profile.tsx"), "utf8");
    assert.match(profile, /\/api\/users\/\$\{id\}\/listings/);
    assert.match(profile, /params\.set\("country", country\)/);
    assert.match(profile, /useShoppingLocation/);
  });

  it("does not send All Countries as the PDP country query", () => {
    const detail = readFileSync(join(root, "pages/ListingDetail.tsx"), "utf8");
    assert.match(detail, /rawPdpCountry === "__ALL__"/);
    assert.match(detail, /country: pdpCountry/);
  });
});
