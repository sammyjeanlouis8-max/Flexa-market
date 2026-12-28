import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { beautyBusinessCancelRequiresRefund } from "../lib/beautyStripe";
import { servicesBusinessCancelRequiresRefund } from "../lib/servicesStripe";

describe("professional cancellation refunds", () => {
  it("refunds only amounts the customer already paid", () => {
    expect(beautyBusinessCancelRequiresRefund("paid")).toBe(true);
    expect(beautyBusinessCancelRequiresRefund("deposit_paid")).toBe(true);
    expect(beautyBusinessCancelRequiresRefund("unpaid")).toBe(false);
    expect(beautyBusinessCancelRequiresRefund("pay_at_location")).toBe(false);
    expect(servicesBusinessCancelRequiresRefund("paid")).toBe(true);
    expect(servicesBusinessCancelRequiresRefund("deposit_paid")).toBe(true);
    expect(servicesBusinessCancelRequiresRefund("unpaid")).toBe(false);
  });

  it("wires business cancel to the Stripe refund helpers with idempotency keys", () => {
    const beautyRoute = readFileSync(new URL("../routes/beauty.ts", import.meta.url), "utf8");
    const servicesRoute = readFileSync(new URL("../routes/services.ts", import.meta.url), "utf8");
    const beautyStripe = readFileSync(new URL("../lib/beautyStripe.ts", import.meta.url), "utf8");
    const servicesStripe = readFileSync(new URL("../lib/servicesStripe.ts", import.meta.url), "utf8");
    expect(beautyRoute).toContain("refundBeautyAppointment");
    expect(servicesRoute).toContain("refundServicesBooking");
    expect(beautyStripe).toContain("beauty-refund-");
    expect(servicesStripe).toContain("services-refund-");
    expect(beautyStripe).toContain("Paid appointment has no Stripe payment to refund");
    expect(servicesStripe).toContain("Paid booking has no Stripe payment to refund");
    expect(beautyStripe).toContain('refund.status === "succeeded"');
    expect(servicesStripe).toContain('refund.status === "succeeded"');
  });
});
