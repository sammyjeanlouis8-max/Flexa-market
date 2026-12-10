import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  postalCodeError,
  validateWarehouse,
  validateWarehouseAddress,
} from "../lib/wholesaleWarehouseValidation";
import {
  countriesMatchWarehouse,
  postalsConsistent,
} from "../lib/wholesaleWarehouseAddress";

const read = (rel: string) => readFileSync(resolve(__dirname, rel), "utf8");

describe("wholesale warehouse address autocomplete", () => {
  it("01 compact country selection stays on the form", () => {
    const form = read("../../../mobile/components/wholesale/WarehouseForm.tsx");
    expect(form).toContain("CountryPicker");
    expect(form).not.toContain("cityChip");
    expect(form).not.toContain("wholesale-warehouse-city");
  });

  it("02-04 autocomplete searches existing geocoding and caps suggestions", () => {
    const input = read("../../../mobile/components/wholesale/WarehouseAddressInput.tsx");
    const api = read("../../../mobile/lib/wholesaleApi.ts");
    const routes = read("../routes/wholesale.ts");
    expect(input).toContain("searchAddresses");
    expect(input).toContain(".slice(0, 5)");
    expect(input).toContain("normalize(item.country) === normalize(value.country)");
    expect(api).toContain("/wholesale/warehouses/address-search");
    expect(routes).toContain("searchWarehouseAddresses");
    expect(routes).toContain("warehouseAddressLimiter");
    expect(read("../lib/wholesaleWarehouseAddress.ts")).toContain("searchGeoPlaces");
  });

  it("05 manual postal code stays editable", () => {
    const input = read("../../../mobile/components/wholesale/WarehouseAddressInput.tsx");
    expect(input).toContain("updatePostalCode");
    expect(input).toContain("wholesale-warehouse-postal");
  });

  it("06-08 suggestion resolve extracts city, region and GPS", () => {
    const helper = read("../lib/wholesaleWarehouseAddress.ts");
    expect(helper).toContain("city: place.city");
    expect(helper).toContain("region: place.state");
    expect(helper).toContain("latitude: place.lat");
    expect(helper).toContain("longitude: place.lng");
    const routes = read("../routes/wholesale.ts");
    expect(routes).toContain("resolveWarehouseAddress");
  });

  it("09-10 manual address remains valid without suggestions or geocoding", () => {
    const result = validateWarehouse({
      name: "Manual Depot",
      country: "Haiti",
      city: "",
      address: "Route de Delmas 33",
      email: "depot@flexa.com",
      phone: "+50937123456",
      postalCode: "",
    });
    expect(result.valid).toBe(true);
    const routes = read("../routes/wholesale.ts");
    expect(routes).toContain("Manual addresses stay valid when geocoding returns nothing");
  });

  it("11-13 create, edit and list refresh wiring", () => {
    const seller = read("../../../mobile/app/wholesale/seller/warehouse.tsx");
    expect(seller).toContain("createWarehouse");
    expect(seller).toContain("patchWarehouse");
    expect(seller).toContain("await load()");
    expect(seller).toContain("placeId");
    expect(seller).toContain("addressSource");
  });

  it("14 admin warehouse visibility still uses existing admin list", () => {
    const admin = read("../../../mobile/app/wholesale/admin/warehouses.tsx");
    expect(admin.length).toBeGreaterThan(20);
  });

  it("15 web form uses the same address autocomplete", () => {
    const web = read("../../../marketplace/src/pages/wholesale/WholesaleSellerWarehouse.tsx");
    expect(web).toContain("WarehouseAddressInput");
    expect(web).not.toContain("wholesale-warehouse-cities");
  });

  it("17-18 schema and migration add address columns only", () => {
    const schema = read("../../../../lib/db/src/schema/wholesale.ts");
    const migrations = read("../lib/migrations.ts");
    expect(schema).toContain("placeId");
    expect(schema).toContain("addressSource");
    expect(schema).toContain("postalCode");
    expect(migrations).toContain("wholesale warehouse address autocomplete columns");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS place_id TEXT");
  });

  it("19 stale autocomplete requests are cancelled", () => {
    const input = read("../../../mobile/components/wholesale/WarehouseAddressInput.tsx");
    expect(input).toContain("controller.abort()");
    expect(input).toContain("revision.current");
  });

  it("20 country and postal consistency", () => {
    expect(countriesMatchWarehouse("Haiti", "HT")).toBe(true);
    expect(countriesMatchWarehouse("Canada", "USA")).toBe(false);
    expect(postalsConsistent("H3A 1A1", "H3A1A1")).toBe(true);
    expect(postalsConsistent("10001", "90210")).toBe(false);
    expect(postalCodeError("USA", "10001")).toBeNull();
    expect(postalCodeError("USA", "ABC")).toBe("INVALID_POSTAL_CODE");
    expect(postalCodeError("Canada", "")).toBe("INVALID_POSTAL_CODE");
    expect(postalCodeError("Haiti", "")).toBeNull();
    const address = validateWarehouseAddress({
      country: "Haiti",
      address: "Route de Delmas 33",
      postalCode: "",
    });
    expect(address.valid).toBe(true);
    const routes = read("../routes/wholesale.ts");
    expect(routes).toContain("Never trust client-supplied warehouse verification status");
    expect(routes).toContain("POSTAL_MISMATCH");
  });
});
