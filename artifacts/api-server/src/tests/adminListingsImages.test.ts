import { describe, expect, it } from "vitest";
import { cleanListingImages } from "../lib/listingMedia";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

describe("admin listings photo gallery source", () => {
  it("preserves cover-first order and supports 0 / 1 / many photos", () => {
    expect(cleanListingImages([])).toEqual([]);
    expect(cleanListingImages(["https://cdn.example/a.jpg"])).toEqual([
      "https://cdn.example/a.jpg",
    ]);
    const many = cleanListingImages([
      "https://cdn.example/cover.jpg",
      "https://cdn.example/2.jpg",
      "https://cdn.example/3.jpg",
      "https://placehold.co/1",
      "https://cdn.example/2.jpg",
    ]);
    expect(many[0]).toBe("https://cdn.example/cover.jpg");
    expect(many).toEqual([
      "https://cdn.example/cover.jpg",
      "https://cdn.example/2.jpg",
      "https://cdn.example/3.jpg",
    ]);
  });

  it("GET /admin/listings cleans images with cleanListingImages (full array)", () => {
    const adminPath = path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../routes/admin.ts",
    );
    const src = readFileSync(adminPath, "utf8");
    expect(src).toContain('router.get("/admin/listings"');
    expect(src).toContain("cleanListingImages(r.listings.images");
    expect(src).toContain("imageCount: images.length");
  });

  it("different listings keep independent image arrays (no cross-bleed helper)", () => {
    const a = cleanListingImages(["https://cdn.example/a1.jpg", "https://cdn.example/a2.jpg"]);
    const b = cleanListingImages(["https://cdn.example/b1.jpg"]);
    expect(a).not.toEqual(b);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(1);
    expect(a[0]).toContain("a1");
    expect(b[0]).toContain("b1");
  });
});
