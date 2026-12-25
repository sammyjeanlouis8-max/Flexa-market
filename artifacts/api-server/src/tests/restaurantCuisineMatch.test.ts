import { describe, expect, it } from "vitest";
import {
  canonicalizeCuisineTags,
  dishMatchesCuisineQuery,
  restaurantMatchesCuisineQuery,
  textMatchesCuisineQuery,
} from "../lib/restaurantCuisineMatch";
import {
  countryCuisineCatalog,
  inferCountryDishCategory,
  resolvePublicDishCategory,
} from "../lib/restaurantCountryCuisines";

describe("restaurant cuisine matching", () => {
  it("matches haitian tile slug to Haitian Cuisine tags", () => {
    expect(textMatchesCuisineQuery("Haitian Cuisine", "haitian")).toBe(true);
    expect(
      restaurantMatchesCuisineQuery({
        query: "haitian",
        cuisineTags: ["Haitian Cuisine"],
        dishes: [{ name: "Griot haïtien avec riz collé" }],
      }),
    ).toBe(true);
  });

  it("matches Cuisine haïtienne and Ayisyen aliases", () => {
    expect(textMatchesCuisineQuery("Cuisine haïtienne", "haitian")).toBe(true);
    expect(textMatchesCuisineQuery("Manje Ayisyen", "haitian")).toBe(true);
  });

  it("matches restaurants by live dish names", () => {
    expect(
      restaurantMatchesCuisineQuery({
        query: "griot",
        cuisineTags: ["Haitian Cuisine"],
        dishes: [{ name: "Griot haïtien avec riz collé" }, { name: "Bannann bouyi ak fwa" }],
      }),
    ).toBe(true);
    expect(
      restaurantMatchesCuisineQuery({
        query: "pizza",
        cuisineTags: ["Haitian Cuisine"],
        dishes: [{ name: "Griot haïtien avec riz collé" }],
      }),
    ).toBe(false);
  });

  it("keeps cuisine-group dishes and narrows dish-name filters", () => {
    const griot = { name: "Griot haïtien avec riz collé", category: "griot" };
    const plantain = { name: "Bannann bouyi ak fwa", category: "bannann" };
    expect(dishMatchesCuisineQuery(griot, "haitian", true)).toBe(true);
    expect(dishMatchesCuisineQuery(plantain, "haitian", true)).toBe(true);
    expect(dishMatchesCuisineQuery(griot, "griot", true)).toBe(true);
    expect(dishMatchesCuisineQuery(plantain, "griot", true)).toBe(false);
  });

  it("canonicalizes free-text cuisine tags", () => {
    expect(canonicalizeCuisineTags(["Haitian Cuisine"])).toEqual(["haitian", "Haitian Cuisine"]);
  });
});

describe("country dish categories", () => {
  it("gives Haiti Haitian food groups instead of a generic pizza rail", () => {
    const slugs = countryCuisineCatalog("Haiti").map((c) => c.slug);
    expect(slugs).toContain("haitian");
    expect(slugs).toContain("griot");
    expect(slugs).toContain("bannann");
    expect(slugs).not.toContain("pizza");
  });

  it("infers categories from Haitian dish names", () => {
    expect(inferCountryDishCategory("Griot haïtien avec riz collé", "Haiti")).toBe("griot");
    expect(inferCountryDishCategory("Bannann bouyi ak fwa", "Haiti")).toBe("bannann");
    expect(resolvePublicDishCategory(null, "Griot haïtien avec riz collé", "Haiti")).toBe("griot");
  });
});
