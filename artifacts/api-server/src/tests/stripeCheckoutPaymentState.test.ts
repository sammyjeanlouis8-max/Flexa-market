import { describe, expect, it } from "vitest";
import { mapStripeCheckoutPaymentState } from "../lib/stripeCheckoutPaymentState";
import { decrementStock, parseCheckoutQuantity } from "../lib/listingCheckoutOrder";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("mapStripeCheckoutPaymentState", () => {
  it("maps paid from Stripe or settled transaction", () => {
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "complete",
        paymentStatus: "paid",
      }),
    ).toBe("paid");
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "complete",
        paymentStatus: "unpaid",
        transactionPaymentStatus: "completed",
      }),
    ).toBe("paid");
  });

  it("maps processing / pending / expired / failed / canceled", () => {
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "complete",
        paymentStatus: "unpaid",
        paymentIntentStatus: "processing",
      }),
    ).toBe("processing");
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "open",
        paymentStatus: "unpaid",
      }),
    ).toBe("pending");
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "expired",
        paymentStatus: "unpaid",
      }),
    ).toBe("expired");
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "complete",
        paymentStatus: "unpaid",
        paymentIntentStatus: "payment_failed",
      }),
    ).toBe("failed");
    expect(
      mapStripeCheckoutPaymentState({
        sessionStatus: "open",
        paymentStatus: "unpaid",
        paymentIntentStatus: "canceled",
      }),
    ).toBe("canceled");
  });
});

describe("checkout quantity + stock helpers", () => {
  it("parses and clamps quantity", () => {
    expect(parseCheckoutQuantity(undefined)).toBe(1);
    expect(parseCheckoutQuantity(3)).toBe(3);
    expect(parseCheckoutQuantity(0)).toBe(1);
    expect(parseCheckoutQuantity(500)).toBe(99);
  });

  it("decrements multi-quantity stock", () => {
    expect(decrementStock({ stockQuantity: 5 }, 2)).toEqual({ stockQuantity: 3 });
    expect(decrementStock({ stockQuantity: 2 }, 2)).toEqual({
      stockQuantity: 0,
      status: "sold",
    });
    expect(decrementStock({ stockQuantity: null }, 1)).toEqual({ status: "sold" });
  });
});

describe("stripe checkout route integrity contracts", () => {
  const src = readFileSync(join(process.cwd(), "src/routes/stripeCheckout.ts"), "utf8");

  it("returns normalized paymentState on session status", () => {
    expect(src).toContain("paymentState");
    expect(src).toContain("mapStripeCheckoutPaymentState");
    expect(src).toContain("OUT_OF_STOCK");
    expect(src).toContain("INVALID_COUNTRY");
    expect(src).toContain("parseCheckoutQuantity");
  });

  it("recalculates delivery server-side and does not invent Haiti", () => {
    expect(src).toContain("calculateDeliveryPrice");
    expect(src).not.toMatch(/shippingCountry\s*\|\|\s*["']Haiti["']/);
    expect(src).not.toMatch(/\|\|\s*["']Haiti["']/);
  });

  it("keeps webhook idempotency and amount mismatch gates", () => {
    expect(src).toContain("stripe_webhook_events");
    expect(src).toContain("amount_mismatch");
    expect(src).toContain("settleListingCheckout");
  });
});
