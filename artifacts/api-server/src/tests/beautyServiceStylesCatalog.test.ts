import { describe, expect, it } from "vitest";
import {
  BEAUTY_SERVICE_STYLES_BY_PRIMARY,
  isBeautyServiceStyleCategoryId,
  isBeautyServiceStyleSubcategory,
  listAllBeautyServiceStyles,
  resolveBeautyPrimarySlug,
  stylesForPrimaryCategory,
} from "../lib/beautyServiceStylesCatalog";

const PRIMARY_EXPECTATIONS: Array<{
  primary: string;
  sampleCategory: string;
  sampleSub: string;
}> = [
  { primary: "barbershop", sampleCategory: "haircuts", sampleSub: "low-fade" },
  { primary: "beauty-studio", sampleCategory: "salon-cuts", sampleSub: "women-haircut" },
  { primary: "braids-locs", sampleCategory: "braids-styles", sampleSub: "box-braids" },
  { primary: "nail-studio", sampleCategory: "manicure", sampleSub: "gel-manicure" },
  { primary: "makeup-studio", sampleCategory: "makeup-looks", sampleSub: "glam-makeup" },
  { primary: "lashes-brows", sampleCategory: "lash-extensions", sampleSub: "classic-lashes" },
];

describe("beautyServiceStylesCatalog", () => {
  it("exposes distinct style lists for each primary beauty category", () => {
    for (const row of PRIMARY_EXPECTATIONS) {
      const styles = stylesForPrimaryCategory(row.primary);
      expect(styles.length).toBeGreaterThan(0);
      expect(BEAUTY_SERVICE_STYLES_BY_PRIMARY[row.primary]).toBeDefined();
      expect(isBeautyServiceStyleCategoryId(row.sampleCategory)).toBe(true);
      expect(isBeautyServiceStyleSubcategory(row.sampleCategory, row.sampleSub)).toBe(true);
    }
  });

  it("keeps legacy barbershop IDs valid for older profiles", () => {
    expect(isBeautyServiceStyleCategoryId("haircuts")).toBe(true);
    expect(isBeautyServiceStyleSubcategory("haircuts", "low-fade")).toBe(true);
    expect(isBeautyServiceStyleSubcategory("haircuts", "not-a-real-style")).toBe(false);
  });

  it("resolves businessType aliases to primary catalog slugs", () => {
    expect(resolveBeautyPrimarySlug("independent_barber")).toBe("barbershop");
    expect(resolveBeautyPrimarySlug("nails")).toBe("nail-studio");
    expect(resolveBeautyPrimarySlug("makeup")).toBe("makeup-studio");
    expect(resolveBeautyPrimarySlug(null, ["braids-locs"])).toBe("braids-locs");
  });

  it("lists a union of all style categories for API validation", () => {
    const all = listAllBeautyServiceStyles();
    expect(all.some((c) => c.id === "haircuts")).toBe(true);
    expect(all.some((c) => c.id === "salon-cuts")).toBe(true);
    expect(all.some((c) => c.id === "manicure")).toBe(true);
  });
});
