import { describe, expect, it } from "vitest";
import {
  AUTOPARTS_SUBSCRIPTION,
  sanitizeBusinessType,
  sanitizePartsConditions,
  sanitizeSpecialtySlugs,
  sanitizeVehicleBrands,
  sanitizeVehicleTypes,
} from "../lib/autopartsSellerProfile";

describe("autoparts seller onboarding profile sanitizers", () => {
  it("sanitizes specialty / vehicle / condition allowlists", () => {
    expect(sanitizeSpecialtySlugs(["engine", "hacker", "braking", "engine"])).toEqual([
      "engine",
      "braking",
    ]);
    expect(sanitizeVehicleTypes(["suv", "nope", "truck"])).toEqual(["suv", "truck"]);
    expect(sanitizePartsConditions(["new", "oem", "fake"])).toEqual(["new", "oem"]);
    expect(sanitizeVehicleBrands(["Toyota", "Toyota", ""])).toEqual(["Toyota"]);
    expect(sanitizeBusinessType("authorized_dealer")).toBe("authorized_dealer");
    expect(sanitizeBusinessType("evil")).toBe("parts_shop");
  });

  it("keeps free trial tied to first product publish", () => {
    expect(AUTOPARTS_SUBSCRIPTION.freeTrialDays).toBe(30);
    expect(AUTOPARTS_SUBSCRIPTION.paymentGraceDays).toBe(7);
    expect(AUTOPARTS_SUBSCRIPTION.freeTrialStartsOn).toBe("first_eligible_listing_publish");
  });
});
