import { describe, expect, it } from "vitest";
import { orderAddressFields } from "../lib/pickupPrivacy";
import { checkDelivery } from "../lib/handoffPolicy";

describe("pickup checkout", () => {
  const saved = { shippingStreet: "Rue des Miracles", shippingRegion: "Ouest", shippingZip: "HT6110" };
  it.each([{ deliveryType: "pickup" }, { deliveryMethod: "pickup" },
    { deliveryType: "delivery", deliveryMethod: "pickup" }])("redacts saved address for %o", flags => {
    expect(orderAddressFields({ ...saved, ...flags })).toEqual({ street: null, region: null, zip: null });
  });
  it("keeps the full address for delivery", () => {
    expect(orderAddressFields({ ...saved, deliveryMethod: "self_delivery" }))
      .toEqual({ street: saved.shippingStreet, region: "Ouest", zip: "HT6110" });
  });
  it("keeps seller delivery and pickup available for legacy listings", () => {
    const listing = { deliveryMethod: "self_delivery", shippingCost: 8 };
    expect(checkDelivery(listing, "self_delivery")).toBe(8);
    expect(checkDelivery(listing, "pickup")).toBeNull();
  });
});
