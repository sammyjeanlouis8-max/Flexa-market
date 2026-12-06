import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildVehicleYearList,
  cacheClear,
  cacheGet,
  cacheSet,
  normalizeVin,
} from "../lib/nhtsaVpic";

const root = resolve(__dirname, "..");

describe("autoparts vehicle NHTSA proxy smoke", () => {
  const routes = readFileSync(resolve(root, "routes/autoparts.ts"), "utf8");
  const vpic = readFileSync(resolve(root, "lib/nhtsaVpic.ts"), "utf8");

  it("exposes vehicle make/model/year/trim/vin proxy routes", () => {
    for (const path of [
      '"/autoparts/vehicles/makes"',
      '"/autoparts/vehicles/models"',
      '"/autoparts/vehicles/years"',
      '"/autoparts/vehicles/trims"',
      '"/autoparts/vehicles/vin/:vin"',
      '"/autoparts/vehicles/decode-vin"',
    ]) {
      expect(routes).toContain(path);
    }
    expect(routes).toContain("fetchVehicleMakes");
    expect(routes).toContain("fetchVehicleModels");
    expect(routes).toContain("fetchVehicleTrims");
    expect(routes).toContain("getVehicleYears");
    expect(routes).toContain("decodeVin");
  });

  it("proxies NHTSA vPIC and caches with TTL — never invents OEM part numbers", () => {
    expect(vpic).toContain("vpic.nhtsa.dot.gov");
    expect(vpic).toContain("GetMakesForVehicleType");
    expect(vpic).toContain("GetModelsForMake");
    expect(vpic).toContain("GetCanadianVehicleSpecifications");
    expect(vpic).toContain("DecodeVinValues");
    expect(vpic).toContain("export async function decodeVin");
    expect(vpic).toContain("cacheSet");
    expect(vpic).toContain("DEFAULT_TTL_MS");
    // Hard guarantees: no fabricated OEM / fitment catalogs in the proxy layer.
    expect(vpic).not.toMatch(/OEM-?\d{3,}/i);
    expect(vpic).not.toContain("fakeOem");
    expect(vpic).not.toContain("inventedFitment");
    expect(vpic.toLowerCase()).toContain("never invents oem");
    expect(routes).not.toMatch(/OEM-PART-FAKE|fakeOemNumber|inventOem/i);
    expect(routes).toContain("OEM part numbers are never invented");
  });

  it("normalizes 17-char VINs without inventing OEM data", () => {
    expect(normalizeVin("1hgcm82633a004352")).toBe("1HGCM82633A004352");
    expect(normalizeVin("1HG CM826 33A0 04352")).toBe("1HGCM82633A004352");
    expect(normalizeVin("SHORT")).toBeNull();
    expect(normalizeVin("1HGCM82633A00435I")).toBeNull(); // I invalid
  });

  it("builds a reasonable descending year list without OEM data", () => {
    const years = buildVehicleYearList(new Date("2026-06-01T00:00:00Z"));
    expect(years[0]).toBe(2027);
    expect(years[years.length - 1]).toBe(1981);
    expect(years).toContain(2020);
    expect(years.join(",")).not.toMatch(/OEM/i);
  });

  it("honors in-memory TTL cache get/set without fabricating vehicle rows", () => {
    cacheClear();
    expect(cacheGet("test:makes")).toBeNull();
    cacheSet("test:makes", [{ id: 1, name: "Honda" }], 60_000);
    expect(cacheGet<{ name: string }[]>("test:makes")).toEqual([{ id: 1, name: "Honda" }]);
    cacheClear();
    expect(cacheGet("test:makes")).toBeNull();
  });
});
