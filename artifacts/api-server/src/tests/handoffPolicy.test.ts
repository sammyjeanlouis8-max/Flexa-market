import { describe, it, expect } from "vitest";
import {
  addressKey,
  canFollowUp,
  checkDelivery,
  dueAt,
  payoutReady,
  validateProof,
} from "../lib/handoffPolicy";
describe("seller handoff", () => {
  it("restricts Flexa driver quotes to Haiti", () => {
    for (const m of ["motorcycle", "car", "bus"]) {
      expect(() =>
        checkDelivery({ country: "Dominican Republic" }, m),
      ).toThrow();
      expect(() => checkDelivery({ country: "Haiti" }, m, "USA")).toThrow();
      expect(checkDelivery({ country: "Haiti" }, m, "Haiti")).toBeNull();
    }
  });
  it("checks seller pricing", () => {
    expect(
      checkDelivery(
        { country: "USA", deliveryMethod: "self_delivery", shippingCost: 8 },
        "self_delivery",
      ),
    ).toBe(8);
    expect(() => checkDelivery({ country: "USA" }, "self_delivery")).toThrow();
  });
  it("requires doorstep permission, package and building or exception", () => {
    const p = {
      building: false,
      door: true,
      authorized: true,
      hidden: false,
      place: "left",
      note: "",
    };
    expect(validateProof(p)).toBe(false);
    expect(validateProof({ ...p, hidden: true })).toBe(false);
    expect(validateProof({ ...p, hidden: true, note: "Building number behind locked gate" })).toBe(true);
    expect(validateProof({ ...p, building: true })).toBe(true);
    expect(validateProof({ ...p, hidden: true, authorized: false })).toBe(
      false,
    );
    expect(validateProof({ ...p, hidden: true, door: false })).toBe(false);
    expect(validateProof({ ...p, hidden: true, place: "other" })).toBe(false);
  });
  it("keeps unit identifiers distinct", () =>
    expect(addressKey(["123", "2A"])).not.toBe(addressKey(["123", "2B"])));
  it("waits 24 hours from positive rating", () => {
    const start = new Date(0);
    expect(canFollowUp(4, start, new Date(86399999))).toBe(false);
    expect(canFollowUp(4, start, new Date(86400000))).toBe(true);
    expect(canFollowUp(3, start, new Date(86400000))).toBe(false);
  });
  it("preserves local time across DST and skips specified holidays", () =>
    expect(
      dueAt(new Date("2026-03-06T18:00:00Z"), "America/New_York", [
        "2026-03-09",
      ]).toISOString(),
    ).toBe("2026-03-16T17:00:00.000Z"));
  it("blocks disputed payouts even after scheduled release", () => {
    const h = {
      delivered_at: new Date(0),
      final_at: null,
      release_at: new Date(2000),
      claim: null,
    };
    expect(payoutReady(h, new Date(1000))).toBe(false);
    expect(payoutReady({ ...h, final_at: new Date(900) }, new Date(1000))).toBe(
      true,
    );
    expect(payoutReady({ ...h, claim: "open" }, new Date(3000))).toBe(false);
    expect(payoutReady(h, new Date(2000))).toBe(true);
  });
});
