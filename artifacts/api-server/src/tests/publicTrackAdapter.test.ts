import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  consumePublicTrackRateLimit,
  mapDeliveryStatusToTracking,
  normalizeTrackingNumber,
  toPublicTrackingShipment,
  validPublicTrackingNumber,
} from "../lib/publicTrackAdapter";

const deliverySrc = readFileSync(join(process.cwd(), "src/routes/delivery.ts"), "utf8");

describe("publicTrackAdapter", () => {
  it("normalizes and validates FM tracking numbers", () => {
    expect(normalizeTrackingNumber("  fm-abc123xyz  ")).toBe("FM-ABC123XYZ");
    expect(validPublicTrackingNumber("FM-ABCDEFGHI")).toBe(true);
    expect(validPublicTrackingNumber("FM-AB")).toBe(false);
    expect(validPublicTrackingNumber("XX-ABCDEFGHI")).toBe(false);
    expect(validPublicTrackingNumber("")).toBe(false);
  });

  it("maps delivery statuses without inventing progress", () => {
    expect(mapDeliveryStatusToTracking("waiting")).toBe("confirmed");
    expect(mapDeliveryStatusToTracking("picked_up")).toBe("picked_up");
    expect(mapDeliveryStatusToTracking("on_the_way")).toBe("in_transit");
    expect(mapDeliveryStatusToTracking("arrived")).toBe("out_for_delivery");
    expect(mapDeliveryStatusToTracking("delivered")).toBe("delivered");
    expect(mapDeliveryStatusToTracking("cancelled")).toBe("cancelled");
    expect(mapDeliveryStatusToTracking("failed_pickup")).toBe("exception");
    expect(mapDeliveryStatusToTracking("weird")).toBe("unknown");
  });

  it("builds events only from real timestamps", () => {
    const shipment = toPublicTrackingShipment({
      trackingNumber: "FM-TESTTEST1",
      status: "on_the_way",
      createdAt: "2026-12-12T13:00:00.000Z",
      pickedUpAt: "2026-12-12T15:30:00.000Z",
      deliveredAt: null,
      arrivedAt: null,
      acceptedAt: null,
    });
    expect(shipment.status).toBe("in_transit");
    expect(shipment.events.map((e) => e.id)).toEqual(["confirmed", "picked_up"]);
    expect(shipment.estimatedDelivery).toBeNull();
    expect(shipment.events.every((e) => e.timestamp)).toBe(true);
  });

  it("never marks delivered without deliveredAt confirmation in events", () => {
    const shipment = toPublicTrackingShipment({
      trackingNumber: "FM-TESTTEST2",
      status: "delivered",
      createdAt: "2026-12-12T13:00:00.000Z",
      deliveredAt: null,
    });
    expect(shipment.status).toBe("delivered");
    expect(shipment.events.some((e) => e.status === "delivered")).toBe(false);
  });

  it("rate-limits public track lookups", () => {
    const ip = `test-ip-${Date.now()}`;
    for (let i = 0; i < 30; i++) {
      expect(consumePublicTrackRateLimit(ip, { limit: 30, windowMs: 60_000 }).ok).toBe(true);
    }
    const blocked = consumePublicTrackRateLimit(ip, { limit: 30, windowMs: 60_000 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.retryAfterSec).toBeGreaterThan(0);
  });
});

describe("public GET /track/:tn security contract", () => {
  it("strips internal ids and driverUserId from public response", () => {
    const trackHandler = deliverySrc.slice(
      deliverySrc.indexOf('router.get("/track/:trackingNumber"'),
      deliverySrc.indexOf('router.patch("/delivery/:id/tip"'),
    );
    expect(trackHandler).toContain("toPublicTrackingShipment");
    expect(trackHandler).toContain("consumePublicTrackRateLimit");
    expect(trackHandler).toContain("validPublicTrackingNumber");
    expect(trackHandler).not.toMatch(/res\.json\(\s*\{\s*delivery:\s*\{\s*\.\.\.delivery/);
    expect(trackHandler).not.toMatch(/driverUserId,\s*\n\s*driverFirstName/);
    expect(trackHandler).toContain("Never include id, driverUserId");
  });
});
