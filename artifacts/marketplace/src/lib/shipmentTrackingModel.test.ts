import { describe, expect, it } from "vitest";
import {
  adaptPublicDeliveryToShipment,
  mapDeliveryStatusToTracking,
  trackingProgress,
  validTrackingNumber,
} from "./shipmentTrackingModel";

describe("marketplace shipmentTrackingModel", () => {
  it("validates numbers and maps statuses", () => {
    expect(validTrackingNumber("FM-ABCDEFG12")).toBe(true);
    expect(mapDeliveryStatusToTracking("arrived")).toBe("out_for_delivery");
    expect(trackingProgress("out_for_delivery")).toBe(3);
  });

  it("does not expose deliveryId on public adapt", () => {
    const s = adaptPublicDeliveryToShipment({
      id: 7,
      trackingNumber: "FM-PUBLIC0001",
      status: "waiting",
      createdAt: "2026-12-12T08:00:00.000Z",
    });
    expect(s.deliveryId).toBeNull();
    expect(s.events).toHaveLength(1);
  });
});
