import { describe, expect, it } from "vitest";
import { publicListingPlace, publicListingPlaceFields } from "../lib/listingPublicPlace";

describe("public listing place", () => {
  it("shows the city and hides a street address", () => {
    expect(publicListingPlace({
      city: "West Palm Beach",
      location: "123 Example Street",
      country: "USA",
    })).toBe("West Palm Beach");
  });

  it("does not fall back to a street when city is missing", () => {
    expect(publicListingPlace({
      city: null,
      location: "45 Rue Capois",
      country: "Haiti",
    })).toBe("Haiti");
  });

  it("never exposes a free-form location without a city", () => {
    expect(publicListingPlace({
      city: null,
      location: "Rue des Miracles",
      country: "Haiti",
    })).toBe("Haiti");
  });

  it("strips exact coordinates from public listing fields", () => {
    expect(publicListingPlaceFields({
      city: "West Palm Beach",
      location: "123 Example Street",
      neighborhood: "Downtown",
      latitude: 26.71,
      longitude: -80.05,
      country: "USA",
    }, false)).toEqual({
      location: "West Palm Beach",
      city: "West Palm Beach",
      neighborhood: null,
      latitude: null,
      longitude: null,
    });
  });
});
