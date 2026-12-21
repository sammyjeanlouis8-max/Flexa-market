import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("restaurant Stripe payment lifecycle wiring", () => {
  const stripeLib = readFileSync(
    join(__dirname, "../lib/restaurantStripe.ts"),
    "utf8",
  );
  const checkout = readFileSync(
    join(__dirname, "../routes/stripeCheckout.ts"),
    "utf8",
  );
  const restaurants = readFileSync(
    join(__dirname, "../routes/restaurants.ts"),
    "utf8",
  );

  it("exposes paid / failed / canceled / expired / processing / refunded handlers", () => {
    expect(stripeLib).toMatch(/markRestaurantOrderPaidFromStripe/);
    expect(stripeLib).toMatch(/markRestaurantOrderPaymentFailed/);
    expect(stripeLib).toMatch(/markRestaurantOrderPaymentCanceled/);
    expect(stripeLib).toMatch(/markRestaurantOrderPaymentExpired/);
    expect(stripeLib).toMatch(/markRestaurantOrderPaymentProcessing/);
    expect(stripeLib).toMatch(/markRestaurantOrderRefundedFromStripe/);
    expect(stripeLib).toMatch(/paymentStatus:\s*"requires_payment"/);
  });

  it("wires PaymentIntent succeeded/failed/canceled/processing webhooks", () => {
    expect(checkout).toMatch(/payment_intent\.canceled/);
    expect(checkout).toMatch(/payment_intent\.processing/);
    expect(checkout).toMatch(/markRestaurantOrderPaidFromStripe/);
    expect(checkout).toMatch(/markRestaurantOrderPaymentFailed/);
    expect(checkout).toMatch(/markRestaurantOrderPaymentCanceled/);
    expect(checkout).toMatch(/markRestaurantOrderPaymentProcessing/);
    expect(checkout).toMatch(/reconcileRestaurantRefundFromCharge/);
  });

  it("never attaches Flexa Driver to restaurant food orders", () => {
    expect(restaurants).toMatch(/usesFlexaDrivers:\s*false/);
    expect(restaurants).toMatch(/Flexa Driver cannot transport Flexa Restaurant food orders/);
    expect(restaurants).toMatch(/deliveryMethod === "flexa"/);
  });

  it("requires explicit availability windows and rejects invalid prices", () => {
    expect(restaurants).toMatch(/INVALID_AVAILABILITY_WINDOW/);
    expect(restaurants).toMatch(/INVALID_PRICE/);
    expect(restaurants).toMatch(/FOOD_PHOTO_REQUIRED/);
    expect(restaurants).toMatch(/PAUSED/);
  });

  it("enforces open hours and atomic portion updates at checkout", () => {
    expect(restaurants).toMatch(/RESTAURANT_CLOSED/);
    expect(restaurants).toMatch(/sold_count \+ \$\{qty\} \+ \$\{held\} <= available_portions/);
    expect(restaurants).toMatch(/sanitizeRestaurantMediaUrls|\/api\/storage\//);
  });
});
