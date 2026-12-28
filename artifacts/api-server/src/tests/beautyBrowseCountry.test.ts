import { describe, expect, it } from "vitest";
import {
  canSelectAllBeautyCountries,
  resolveBeautyBrowseScope,
} from "../lib/beautyBrowseCountry";

describe("beauty country browse scope", () => {
  it("keeps shoppers on their profile country", () => {
    const scope = resolveBeautyBrowseScope(
      { role: "user", country: "Haiti" },
      { country: "Haiti" },
    );
    expect(scope).toMatchObject({ country: "Haiti", allCountries: false, canSelectAllCountries: false });
  });

  it("rejects a shopper who asks for another country or every country", () => {
    expect(resolveBeautyBrowseScope(
      { role: "user", country: "Haiti" },
      { country: "Dominican Republic" },
    )).toMatchObject({ status: 403 });
    expect(resolveBeautyBrowseScope(
      { role: "user", country: "Haiti" },
      { allCountries: true },
    )).toMatchObject({ status: 403 });
  });

  it("does not let a moderator or single-country admin open every country", () => {
    expect(canSelectAllBeautyCountries({ role: "moderator", country: "Haiti" })).toBe(false);
    expect(canSelectAllBeautyCountries({
      role: "admin",
      isAdmin: true,
      country: "Haiti",
      adminScopeCountry: "Haiti",
    })).toBe(false);
    expect(resolveBeautyBrowseScope(
      { role: "moderator", country: "Haiti" },
      { allCountries: true },
    )).toMatchObject({ status: 403 });
  });

  it("lets a multi-country admin see only assigned countries", () => {
    const admin = {
      role: "admin",
      isAdmin: true,
      country: "Haiti",
      adminScopeCountries: JSON.stringify(["Haiti", "Dominican Republic"]),
    };
    expect(canSelectAllBeautyCountries(admin)).toBe(true);
    expect(resolveBeautyBrowseScope(admin, { allCountries: true })).toMatchObject({
      allCountries: true,
      countries: ["Haiti", "Dominican Republic"],
    });
    expect(resolveBeautyBrowseScope(admin, { country: "USA" })).toMatchObject({ status: 403 });
  });

  it("lets a super admin browse every country", () => {
    const scope = resolveBeautyBrowseScope(
      { role: "superadmin", isSuperAdmin: true, country: "Haiti" },
      { allCountries: true },
    );
    expect(scope).toMatchObject({ allCountries: true, country: "", countries: [] });
  });
});
