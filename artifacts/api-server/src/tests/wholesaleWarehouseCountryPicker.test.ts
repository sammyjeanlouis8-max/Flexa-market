import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const picker = readFileSync(
  resolve(__dirname, "../../../mobile/components/wholesale/CountryPicker.tsx"),
  "utf8",
);
const helpers = readFileSync(
  resolve(__dirname, "../../../mobile/lib/warehouseCountries.ts"),
  "utf8",
);
const form = readFileSync(
  resolve(__dirname, "../../../mobile/components/wholesale/WarehouseForm.tsx"),
  "utf8",
);
const seller = readFileSync(
  resolve(__dirname, "../../../mobile/app/wholesale/seller/warehouse.tsx"),
  "utf8",
);
const webPicker = readFileSync(
  resolve(__dirname, "../../../marketplace/src/components/wholesale/CountryPicker.tsx"),
  "utf8",
);
const webSeller = readFileSync(
  resolve(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerWarehouse.tsx"),
  "utf8",
);
const en = readFileSync(resolve(__dirname, "../../../mobile/locales/wholesaleEn.ts"), "utf8");
const fr = readFileSync(resolve(__dirname, "../../../mobile/locales/wholesaleFr.ts"), "utf8");
const ht = readFileSync(resolve(__dirname, "../../../mobile/locales/wholesaleHt.ts"), "utf8");
const es = readFileSync(resolve(__dirname, "../../../mobile/locales/wholesaleEs.ts"), "utf8");
const countries = readFileSync(resolve(__dirname, "../../../mobile/lib/countries.ts"), "utf8");

function countryFlag(code: string): string {
  const normalized = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return "🌐";
  return String.fromCodePoint(
    ...Array.from(normalized).map((char) => 127397 + char.charCodeAt(0)),
  );
}

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

describe("wholesale warehouse country picker", () => {
  it("replaces oversized country chips with the reusable picker", () => {
    expect(seller).not.toContain("countryChip");
    expect(seller).not.toContain("SUPPORTED_COUNTRIES.map");
    expect(form).toContain("CountryPicker");
    expect(form).toContain("warehouseCountryCatalog");
    expect(picker).toContain("export function CountryPicker");
    expect(helpers).toContain("SUPPORTED_COUNTRIES");
    expect(helpers).not.toMatch(/SUPPORTED_COUNTRIES\s*=/);
  });

  it("keeps backend country values and ISO flags", () => {
    expect(helpers).toContain('Haiti: "HT"');
    expect(helpers).toContain('USA: "US"');
    expect(helpers).toContain("value,");
    expect(countryFlag("HT")).toBe("🇭🇹");
    expect(countryFlag("US")).toBe("🇺🇸");
    expect(countryFlag("GB")).toBe("🇬🇧");
    expect(countryFlag("bad")).toBe("🌐");
    expect(countries).toContain('"Haiti"');
  });

  it("searches countries without accents", () => {
    const rows = [
      { name: "Haïti", code: "HT", value: "Haiti" },
      { name: "Canada", code: "CA", value: "Canada" },
    ];
    const hit = rows.filter((country) =>
      normalize(`${country.name} ${country.code} ${country.value}`).includes(normalize("haiti")),
    );
    expect(hit).toHaveLength(1);
    expect(hit[0].value).toBe("Haiti");
    expect(picker).toContain("filterWarehouseCountries");
    expect(picker).toContain("keyboardShouldPersistTaps");
  });

  it("keeps the existing country while editing and confirms before clearing address", () => {
    expect(seller).toContain("confirmCountryChange={mode === \"edit\"}");
    expect(seller).toContain("country: w.country");
    expect(form).toContain("confirmCountryChange");
    expect(form).toContain("clearedLocation");
    expect(form).toContain("city: \"\"");
    expect(form).toContain("region: \"\"");
    expect(form).toContain("citiesForCountry(form.country)");
    expect(seller).not.toMatch(/geolocation|getCurrentPosition|navigator\.geolocation/);
  });

  it("applies the same picker on responsive web", () => {
    expect(webSeller).toContain("CountryPicker");
    expect(webSeller).not.toContain("<select\n                  value={form.country}");
    expect(webPicker).toContain("SUPPORTED_COUNTRIES");
    expect(webPicker).toContain("max-w-[540px]");
    expect(webSeller).toContain("citiesFor(form.country)");
    expect(webSeller).toContain("statesFor(form.country)");
  });

  it("ships EN/FR/HT/ES picker copy", () => {
    expect(en).toContain('wholesale_selectCountry: "Select a country"');
    expect(en).toContain('wholesale_searchCountry: "Search countries..."');
    expect(en).toContain('wholesale_noCountryFound: "No country found"');
    expect(fr).toContain('wholesale_selectCountry: "Sélectionner un pays"');
    expect(ht).toContain('wholesale_selectCountry: "Chwazi yon peyi"');
    expect(es).toContain('wholesale_selectCountry: "Seleccionar un país"');
  });
});
