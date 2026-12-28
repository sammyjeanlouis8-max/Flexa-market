import { describe, expect, it } from "vitest";
import {
  ALL_MARKETPLACE_FORM_SCHEMAS,
  AUTOPARTS_FORM_SLUGS,
  BEAUTY_FORM_SLUGS,
  MARKETPLACE_FORM_COVERAGE,
  RESTAURANT_MENU_FORM_SLUGS,
  WHOLESALE_FORM_SLUGS,
  getMarketplaceFormSchema,
  isOfficialMarketplaceCategory,
  validateMarketplaceCategoryForm,
} from "../lib/marketplaceFormSchemas";
import { SERVICES_FORM_ALL_SLUGS } from "../lib/servicesFormSchemas";
import { RESTAURANT_MENU_CATEGORIES } from "../lib/restaurantMenuCategoriesCatalog";
import { WHOLESALE_CATEGORIES } from "../lib/wholesaleTaxonomy";
import { BEAUTY_PRIMARY_CATEGORIES } from "../lib/beautyCategoriesCatalog";
import { AUTOPARTS_CATEGORIES } from "../lib/autopartsCategoriesCatalog";

describe("marketplaceFormSchemas global coverage", () => {
  it("covers every official wholesale category with a publish schema", () => {
    expect(WHOLESALE_FORM_SLUGS).toHaveLength(13);
    expect(WHOLESALE_CATEGORIES.map((c) => c.slug).sort()).toEqual([...WHOLESALE_FORM_SLUGS].sort());
    for (const slug of WHOLESALE_FORM_SLUGS) {
      expect(getMarketplaceFormSchema({ module: "wholesale", categorySlug: slug, purpose: "publish" })).toBeTruthy();
    }
  });

  it("covers every official restaurant menu category", () => {
    expect(RESTAURANT_MENU_FORM_SLUGS).toHaveLength(19);
    expect(RESTAURANT_MENU_CATEGORIES.map((c) => c.slug).sort()).toEqual([...RESTAURANT_MENU_FORM_SLUGS].sort());
    for (const slug of RESTAURANT_MENU_FORM_SLUGS) {
      expect(
        getMarketplaceFormSchema({ module: "restaurant", categorySlug: slug, purpose: "menu_item" }),
      ).toBeTruthy();
    }
  });

  it("covers every official beauty primary category", () => {
    expect(BEAUTY_FORM_SLUGS).toHaveLength(12);
    expect(BEAUTY_PRIMARY_CATEGORIES.map((c) => c.slug).sort()).toEqual([...BEAUTY_FORM_SLUGS].sort());
    for (const slug of BEAUTY_FORM_SLUGS) {
      expect(getMarketplaceFormSchema({ module: "beauty", categorySlug: slug, purpose: "publish" })).toBeTruthy();
    }
  });

  it("covers every official autoparts category", () => {
    expect(AUTOPARTS_FORM_SLUGS).toHaveLength(20);
    expect(AUTOPARTS_CATEGORIES.map((c) => c.slug).sort()).toEqual([...AUTOPARTS_FORM_SLUGS].sort());
    for (const slug of AUTOPARTS_FORM_SLUGS) {
      expect(getMarketplaceFormSchema({ module: "autoparts", categorySlug: slug, purpose: "publish" })).toBeTruthy();
    }
  });

  it("keeps services schemas registered in the shared engine", () => {
    expect(MARKETPLACE_FORM_COVERAGE.services.categories).toBe(37);
    expect(SERVICES_FORM_ALL_SLUGS).toHaveLength(37);
    for (const slug of SERVICES_FORM_ALL_SLUGS) {
      for (const purpose of ["provider", "publish", "request"] as const) {
        expect(getMarketplaceFormSchema({ module: "services", categorySlug: slug, purpose })).toBeTruthy();
      }
    }
  });

  it("rejects unknown categories and invents nothing for Flexa Music", () => {
    expect(isOfficialMarketplaceCategory("wholesale", "food-beverages")).toBe(true);
    expect(isOfficialMarketplaceCategory("wholesale", "Custom Food")).toBe(false);
    expect(isOfficialMarketplaceCategory("services", "flexa-music")).toBe(false);
    const bad = validateMarketplaceCategoryForm({
      module: "restaurant",
      categorySlug: "made-up-menu",
      purpose: "menu_item",
      attributes: {},
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]?.code).toBe("UNKNOWN_CATEGORY");
  });

  it("validates wholesale electronics publish with minor-unit currency", () => {
    const ok = validateMarketplaceCategoryForm({
      module: "wholesale",
      categorySlug: "electronics-accessories",
      purpose: "publish",
      attributes: {
        brand: "Flexa",
        model: "X1",
        technicalSpecs: "BT 5.3, IPX5",
        condition: "new",
        packageQuantity: 10,
        title: "Wireless earbuds carton",
        description: "Bulk earbuds for resellers",
        stockQuantity: 100,
        minOrderQty: 10,
        wholesaleUnitType: "carton",
        itemsPerPackage: 20,
        currency: "USD",
        priceMinor: 2500,
      },
      allowedCurrencies: ["USD", "HTG"],
    });
    expect(ok.ok).toBe(true);
    expect(ok.attributes.priceMinor).toBe(2500);

    const bad = validateMarketplaceCategoryForm({
      module: "wholesale",
      categorySlug: "electronics-accessories",
      purpose: "publish",
      attributes: {
        brand: "Flexa",
        model: "X1",
        technicalSpecs: "spec",
        condition: "new",
        packageQuantity: 1,
        title: "x",
        description: "y",
        stockQuantity: 1,
        minOrderQty: 1,
        wholesaleUnitType: "carton",
        itemsPerPackage: 1,
        currency: "XYZ",
        priceMinor: 100,
      },
      allowedCurrencies: ["USD"],
    });
    expect(bad.ok).toBe(false);
  });

  it("validates restaurant food menu item and autoparts tires", () => {
    const food = validateMarketplaceCategoryForm({
      module: "restaurant",
      categorySlug: "food",
      purpose: "menu_item",
      attributes: {
        dishType: "main",
        ingredients: "pork, plantains, pikliz",
        name: "Griot plate",
        description: "Pork with plantains",
        portionSize: "regular",
        prepMinutes: 25,
        currency: "HTG",
        priceMinor: 85000,
        defaultAvailable: true,
      },
      allowedCurrencies: ["HTG", "USD"],
    });
    expect(food.ok).toBe(true);

    const tires = validateMarketplaceCategoryForm({
      module: "autoparts",
      categorySlug: "tires",
      purpose: "publish",
      attributes: {
        tireBrand: "Michelin",
        width: "205",
        aspectRatio: "55",
        rimDiameter: "16",
        season: "all_season",
        condition: "new",
        title: "All-season tire",
        description: "Passenger tire",
        currency: "USD",
        priceMinor: 12000,
        quantity: 8,
        universalPart: true,
      },
      allowedCurrencies: ["USD"],
    });
    expect(tires.ok).toBe(true);
  });

  it("exposes a non-zero declarative schema inventory without executable payloads", () => {
    expect(ALL_MARKETPLACE_FORM_SCHEMAS.length).toBeGreaterThanOrEqual(
      12 + 6 + 12 + 20 + 37 * 3,
    );
    for (const schema of ALL_MARKETPLACE_FORM_SCHEMAS) {
      expect(schema.version).toBe("1.0");
      expect(schema.fields.length).toBeGreaterThan(0);
      for (const field of schema.fields) {
        expect(field.key).toBeTruthy();
        expect(field.type).toBeTruthy();
        expect(field.labelKey).toBeTruthy();
      }
    }
  });
});
