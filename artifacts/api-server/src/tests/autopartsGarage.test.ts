import { describe, it, expect } from "vitest";
import { garageFields } from "../lib/autopartsGarage";

describe("Auto Parts garage", () => {
  const car = { make: " Honda ", model: "Accord" };
  it("normalizes VIN and year on create", () => {
    expect(garageFields({ ...car, year: "2003", vin: "1hg cm82633a004352" }, true))
      .toEqual({ fields: { make: "Honda", model: "Accord", year: 2003, vin: "1HGCM82633A004352" } });
  });
  it("preserves omitted fields and allows explicit clearing", () => {
    expect(garageFields({}, false)).toEqual({ fields: {} });
    expect(garageFields({ vin: "", year: null }, false)).toEqual({ fields: { vin: null, year: null } });
  });
  it.each([{ vin: "SHORT" }, { vin: "1HGCM82633A004352X" }, { year: "bad" },
    { year: 2020.5 }, { year: 9999 }, { model: " " }, { make: null }])("rejects %j on create and update", bad => {
    expect(garageFields({ ...car, ...bad }, true)).toHaveProperty("error");
    expect(garageFields(bad, false)).toHaveProperty("error");
  });
});
