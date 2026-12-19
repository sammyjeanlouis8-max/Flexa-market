import { expect, it } from "vitest";
import { catalogCountries, mayManageCatalog } from "../lib/catalogScope";

const regional = { role: "admin", adminScopeCountry: "Haiti" };
it("respects country assignments and rejects malformed regional scopes", () => {
  expect(catalogCountries(regional)).toEqual(["Haiti"]);
  expect(catalogCountries({ ...regional, adminScopeCountries: '["Canada"," Haiti "]' })).toEqual(["Canada","Haiti"]);
  for (const invalid of ["[null]", "invalid", "{}", '[""]']) {
    expect(catalogCountries({ ...regional, adminScopeCountries: invalid })).toEqual([]);
  }
  expect(catalogCountries({ ...regional, role: "superadmin" })).toBeNull();
  expect(catalogCountries({ ...regional, role: "moderator", isSuperAdmin: true })).toEqual(["Haiti"]);
});
it("rejects invalid table, module and id even for global staff", async () => {
  const staff = {role: "superadmin"};
  expect(await mayManageCatalog(staff, "services", "beauty_services", 1)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "toString", 1)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "services_offerings", 0)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "services_offerings", 1)).toBe(true);
});

it.runIf(process.env.CATALOG_DB_TEST === "1")("checks regional filters against the catalog schema", async () => {
  for (const [module, tables] of Object.entries({
    beauty: ["beauty_businesses", "beauty_services"],
    services: ["services_businesses", "services_offerings"],
    wholesale: ["wholesale_products", "wholesale_warehouses"],
    restaurant: ["restaurants", "restaurant_dish_models", "restaurant_daily_menu_items"],
    autoparts: ["autoparts_stores", "autoparts_listings"],
  })) {
    for (const table of tables) {
      expect(await mayManageCatalog({...regional, adminScopeCountry: "nonexistent-test-country"}, module, table, 1)).toBe(false);
    }
  }
});

it.runIf(process.env.CATALOG_DB_TEST === "1")("keeps regional counts and badges empty outside the assignment", async () => {
  const { getModuleReviewCounters, getModuleUnderReviewBadges } = await import("../lib/modulePublicationReviewSweep");
  const counts = await getModuleReviewCounters({ countries: ["Haiti"], country: "Canada" });
  expect(counts).toHaveLength(5);
  expect(counts.every(c => c.totalSubmitted === 0)).toBe(true);
  expect(Object.values(await getModuleUnderReviewBadges(["nonexistent-test-country"]))).toEqual([0,0,0,0,0]);
});
