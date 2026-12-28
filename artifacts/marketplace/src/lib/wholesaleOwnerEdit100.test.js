import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

describe("wholesale web owner edit 100% (marketplace)", () => {
  it("seller hub, store, PDP, and archived expose Edit for owners", () => {
    const seller = read("pages/WholesaleSeller.tsx");
    const product = read("pages/WholesaleProduct.tsx");
    const store = read("pages/wholesale/WholesaleStore.tsx");
    const archived = read("pages/wholesale/WholesaleSellerArchived.tsx");
    const api = read("lib/wholesaleApi.ts");
    const quick = read("components/wholesale/WholesaleSellerQuickActions.tsx");

    assert.match(api, /params\?\.mine \? "" : guestShoppingCountry\(\)/);
    assert.match(api, /country === null \|\| country === ""/);
    assert.match(seller, /wholesale-seller-edit-/);
    assert.match(product, /wholesale-pdp-edit/);
    assert.match(store, /ownerPreview \? ""/);
    assert.match(store, /wholesale-store-edit-/);
    assert.match(archived, /status:\s*"archived"/);
    assert.match(archived, /wholesale-archived-edit-/);
    assert.match(quick, /wholesale-quick-my-store/);
    assert.match(quick, /\/wholesale\/seller\/archived/);
  });
});
