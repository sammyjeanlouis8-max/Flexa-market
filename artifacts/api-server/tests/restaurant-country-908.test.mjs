import { test } from "node:test";
import assert from "node:assert/strict";
import * as api from "../src/lib/restaurantCountryPolicy.ts";
import * as mobile from "../../mobile/lib/restaurantCountryPolicy.ts";
import * as web from "../../marketplace/src/lib/restaurantCountryPolicy.ts";

const homeAliases = ["home_kitchen", "home-kitchen", "home kitchen", "homekitchen", "home", "Kitchen House", "kitchenhouse", "home_kitchens"];

for (const country of ["US", "USA", "United States", "America", "CA", "CAN", "Canada", "DO", "Germany", "unknown", ""]) {
  test(`unreviewed market cannot activate, even with stale/forged DB flags: ${country || "(empty)"}`, () => {
    const row = { ...api.defaultCountryRow(country), enabled: true, status: "approved", restaurantsEnabled: true, foodTrucksEnabled: true, homeKitchensEnabled: true };
    assert.equal(api.isCountryPubliclyActive(row), false);
    assert.equal(api.mergeCountryRow(row).homeKitchensEnabled, false);
    for (const type of ["traditional", "food_truck", ...homeAliases]) {
      assert.equal(api.assertCountryAllowsPublicOps(row, { businessType: type }).ok, false);
    }
    for (const client of [mobile, web]) {
      assert.equal(client.isHomeKitchenAvailable(country), false);
      assert.equal(client.canRegisterHomeKitchen(country, "HT"), false);
      assert.equal(client.canRegisterHomeKitchen("HT", country), false);
    }
  });
}
for (const country of ["HT", "Haiti", "Haïti", "Ayiti", "HTI"]) {
  test(`existing Haiti categories preserved, aliases and clients agree: ${country}`, () => {
    const row = api.defaultCountryRow(country);
    assert.equal(api.isCountryPubliclyActive(row), true);
    for (const type of ["traditional", "food_truck", ...homeAliases]) {
      assert.equal(api.assertCountryAllowsPublicOps(row, { businessType: type }).ok, true);
    }
    for (const client of [mobile, web]) {
      assert.equal(client.isHomeKitchenAvailable(country), true);
      assert.equal(client.canRegisterHomeKitchen(country, "Haiti"), true);
    }
  });
}
test("Haiti country suspension and category disable still win over launch defaults", () => {
  const row = api.defaultCountryRow("HT");
  assert.equal(api.assertCountryAllowsPublicOps({ ...row, status: "suspended" }, { businessType: "home_kitchen" }).ok, false);
  for (const alias of homeAliases) {
    assert.equal(api.isHomeKitchenBusinessType(alias), true);
    assert.equal(api.assertCountryAllowsPublicOps({ ...row, homeKitchensEnabled: false }, { businessType: alias }).ok, false);
  }
  assert.equal(api.assertCountryAllowsPublicOps({ ...row, foodTrucksEnabled: false }, { businessType: "food_truck" }).ok, false);
  assert.equal(api.assertCountryAllowsPublicOps({ ...row, homeKitchensEnabled: false }, { businessType: "traditional" }).ok, true);
});

test("mandatory compliance document must be reviewed, present and unexpired", () => {
  const now = Date.UTC(2026, 11, 28);
  const good = { status: "verified", storageKey: "private/key", verifiedAt: new Date(now - 1000), verifiedBy: 1, expiresAt: new Date(now + 1000) };
  assert.equal(api.isVerifiedComplianceDocument(good, now), true);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, status: "pending" }, now), false);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, expiresAt: new Date(now) }, now), false);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, verifiedAt: null }, now), false);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, verifiedBy: null }, now), false);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, storageKey: "" }, now), false);
  assert.equal(api.isVerifiedComplianceDocument({ ...good, verifiedAt: new Date(now + 1000) }, now), false);
});
