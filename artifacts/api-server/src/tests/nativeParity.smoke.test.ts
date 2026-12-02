import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const mobile = resolve(__dirname, "../../../mobile");

function read(rel: string): string {
  return readFileSync(resolve(mobile, rel), "utf8");
}

describe("native parity corrections smoke", () => {
  it("Market Sell supports camera, gallery, and account-scoped draft recovery", () => {
    const src = read("app/(tabs)/sell.tsx");
    expect(src).toContain("launchCameraAsync");
    expect(src).toContain("launchImageLibraryAsync");
    expect(src).toContain("AsyncStorage");
    expect(src).toContain("flexa_market_sell_draft_v1");
    expect(src).toMatch(/setStock\(\s*""\s*\)|useState\(""\)/);
  });

  it("ships Digital Services native home, detail, and sell screens", () => {
    expect(existsSync(resolve(mobile, "app/services/digital/index.tsx"))).toBe(true);
    expect(existsSync(resolve(mobile, "app/services/digital/[id].tsx"))).toBe(true);
    expect(existsSync(resolve(mobile, "app/services/digital/sell.tsx"))).toBe(true);
    const sell = read("app/services/digital/sell.tsx");
    expect(sell).toContain("NativePhotoField");
    expect(sell).toContain("Save draft listing");
    expect(sell).toContain("checkout is disabled");
    expect(sell).toContain("createDigitalListing");
  });

  it("Services hub links to Digital Services", () => {
    const hub = read("app/services/index.tsx");
    expect(hub).toContain("/services/digital");
    expect(hub).toContain("services-hub-digital");
  });

  it("Beauty favorites screen uses DO favorites API and shell tab", () => {
    expect(existsSync(resolve(mobile, "app/beauty/favorites.tsx"))).toBe(true);
    const api = read("lib/beautyApi.ts");
    expect(api).toContain("fetchBeautyFavorites");
    expect(api).toContain("/beauty/favorites");
    const shell = read("components/beauty/BeautyShell.tsx");
    expect(shell).toContain("/beauty/favorites");
    const profile = read("app/beauty/[id].tsx");
    expect(profile).toContain("addBeautyFavorite");
    expect(profile).toContain("beauty-favorite-toggle");
  });

  it("Market Sell supports edit mode via updateListing", () => {
    const sell = read("app/(tabs)/sell.tsx");
    expect(sell).toContain("updateListing");
    expect(sell).toContain("params.edit");
    expect(sell).toContain("Save changes");
    const mine = read("app/my-listings.tsx");
    expect(mine).toContain("my-listings-edit-");
    expect(mine).toContain("edit:");
  });

  it("Autoparts Add Product supports editId and inventory Edit CTA", () => {
    const add = read("app/autoparts/add-product.tsx");
    expect(add).toContain("editId");
    expect(add).toContain("fetchAutopartsListing");
    expect(add).toContain("isEditing");
    const inv = read("app/autoparts/inventory.tsx");
    expect(inv).toContain("autoparts-inventory-edit-");
  });

  it("ships driver status and beauty center reviews/settings/revenue", () => {
    expect(existsSync(resolve(mobile, "app/driver-status.tsx"))).toBe(true);
    expect(existsSync(resolve(mobile, "app/beauty/center-reviews.tsx"))).toBe(true);
    expect(existsSync(resolve(mobile, "app/beauty/center-settings.tsx"))).toBe(true);
    expect(existsSync(resolve(mobile, "app/beauty/center-revenue.tsx"))).toBe(true);
    const center = read("app/beauty/center.tsx");
    expect(center).toContain("/beauty/center-reviews");
    expect(center).toContain("/beauty/center-settings");
    expect(center).toContain("/beauty/center-revenue");
  });
});
