import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const webSrc = readFileSync(
  join(here, "../../../marketplace/src/pages/SettingsCountryRegion.tsx"),
  "utf8",
);
const mobileSettingsSrc = readFileSync(
  join(here, "../../../mobile/app/settings.tsx"),
  "utf8",
);

describe("Super Admin All Countries on Country & Region", () => {
  it("web SettingsCountryRegion exposes All Countries for staff with canSelectAll", () => {
    expect(webSrc).toMatch(/useAdminCountry/);
    expect(webSrc).toMatch(/canSelectAll/);
    expect(webSrc).toMatch(/country-region-option-all/);
    expect(webSrc).toMatch(/setAdminCountry\(null\)/);
    expect(webSrc).toMatch(/home\.allCountriesDesc/);
    expect(webSrc).toMatch(/staffBrowse/);
    // Must not PATCH account country when staff is browsing All / markets.
    expect(webSrc).toMatch(/if \(staffBrowse\)/);
  });

  it("native settings already offers All Countries for Super Admin", () => {
    expect(mobileSettingsSrc).toMatch(/MARKETPLACE_ALL_COUNTRIES/);
    expect(mobileSettingsSrc).toMatch(/settings-country-all/);
    expect(mobileSettingsSrc).toContain('t("settings_allCountries")');
    const labels = readFileSync(join(here, "../../../mobile/locales/extraEn.ts"), "utf8");
    expect(labels).toContain('settings_allCountries: "All Countries"');
    expect(mobileSettingsSrc).toContain('await setCountry(MARKETPLACE_ALL_COUNTRIES)');
    expect(mobileSettingsSrc).toMatch(/canAllCountries/);
  });
});
