import { describe, expect, it } from "vitest";
import {
  adaptPublicDeliveryToShipment,
  formatTrackingDate,
  mapDeliveryStatusToTracking,
  normalizeTrackingNumber,
  parseDeliveryId,
  trackingProgress,
  validTrackingNumber,
} from "./shipmentTrackingModel";

describe("shipmentTrackingModel", () => {
  it("validates FM tracking numbers", () => {
    expect(validTrackingNumber("fm-abc123xyz")).toBe(true);
    expect(normalizeTrackingNumber(" fm-abc ")).toBe("FM-ABC");
    expect(validTrackingNumber("FM-AB")).toBe(false);
  });

  it("maps statuses and progress for the five-step bar", () => {
    expect(mapDeliveryStatusToTracking("on_the_way")).toBe("in_transit");
    expect(trackingProgress("in_transit")).toBe(2);
    expect(trackingProgress("delivered")).toBe(4);
    expect(trackingProgress("unknown")).toBe(-1);
  });

  it("adapts public delivery payloads without fabricating events", () => {
    const shipment = adaptPublicDeliveryToShipment({
      trackingNumber: "FM-HELLO1234",
      status: "picked_up",
      createdAt: "2026-12-12T12:00:00.000Z",
      pickedUpAt: "2026-12-12T14:00:00.000Z",
      id: 99,
    });
    expect(shipment.deliveryId).toBeNull();
    expect(shipment.events).toHaveLength(2);
    expect(shipment.status).toBe("picked_up");
  });

  it("formats dates and parses delivery ids safely", () => {
    expect(formatTrackingDate("not-a-date")).toBeNull();
    expect(formatTrackingDate("2026-12-14T12:00:00.000Z")).toBeTruthy();
    expect(parseDeliveryId("42")).toBe(42);
    expect(parseDeliveryId("0")).toBeNull();
    expect(parseDeliveryId("FM-ABC")).toBeNull();
    expect(parseDeliveryId(undefined)).toBeNull();
  });
});
