import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../../../marketplace/src");

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

describe("publication photo forms smoke", () => {
  it("ships shared WasabiPhotoField using object-storage-web", () => {
    const path = resolve(root, "components/media/WasabiPhotoField.tsx");
    expect(existsSync(path)).toBe(true);
    const src = readFileSync(path, "utf8");
    expect(src).toContain("@workspace/object-storage-web");
    expect(src).toContain("useUpload");
    expect(src).not.toContain("Image URL");
  });

  it("removes Image URL paste from Beauty and Services portfolio/service forms", () => {
    const files = [
      "pages/beauty/center/Portfolio.tsx",
      "pages/beauty/center/Services.tsx",
      "pages/services/center/Portfolio.tsx",
      "pages/services/center/Services.tsx",
    ];
    for (const f of files) {
      const src = read(f);
      expect(src).toContain("WasabiPhotoField");
      expect(src).not.toMatch(/placeholder=["']Image URL["']/i);
      expect(src).toContain("imageUrl");
    }
  });

  it("aligns Wholesale web create with images, warehouseId, category, and empty stock default", () => {
    const src = read("pages/WholesaleSeller.tsx");
    expect(src).toContain("WasabiPhotoField");
    expect(src).toContain("warehouseId");
    expect(src).toContain("category");
    expect(src).toContain("fetchWarehouses");
    expect(src).toMatch(/const \[stockQuantity,\s*setStockQuantity\]\s*=\s*useState\(""\)/);
    expect(src).not.toMatch(/setStockQuantity\]\s*=\s*useState\("100"\)/);
  });

  it("Digital Create Gig requires cover upload and labels draft and publish honestly", () => {
    const src = read("pages/services/digital/DigitalServiceSell.tsx");
    expect(src).toContain("WasabiPhotoField");
    expect(src).toContain("coverImage");
    expect(src).toContain("Save draft");
    expect(src).toContain("Publish gig");
    expect(src).toContain("In-app checkout is deferred");
  });
});
