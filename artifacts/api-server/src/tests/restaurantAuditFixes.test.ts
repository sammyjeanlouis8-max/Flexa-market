import { describe, expect, it } from "vitest";
import { restaurantCountryAliases, sameRestaurantCountryValue } from "../lib/restaurantCountryMatch";
import { restaurantStripeCharge } from "../lib/restaurantStripeCharge";
import { shapeRestaurantOrderForViewer } from "../lib/restaurantOrderView";
import { zoneAllowsAddress } from "../lib/restaurantDelivery";

describe("restaurant country aliases", () => {
  it("treats HT and Haiti as the same country", () => {
    expect(sameRestaurantCountryValue("HT", "Haiti")).toBe(true);
    expect(restaurantCountryAliases("HT")).toEqual(expect.arrayContaining(["ht", "haiti"]));
    expect(restaurantCountryAliases("Haiti")).toEqual(expect.arrayContaining(["ht", "haiti"]));
  });
});

describe("restaurant Stripe charge", () => {
  it("keeps USD charges unchanged", () => {
    expect(restaurantStripeCharge(2500, "USD")).toMatchObject({
      currency: "USD",
      amountMinor: 2500,
      fxRate: null,
    });
  });

  it("converts HTG to USD for Stripe", () => {
    const charge = restaurantStripeCharge(13000, "HTG", 130);
    expect(charge.currency).toBe("USD");
    expect(charge.amountMinor).toBe(100);
    expect(charge.sourceCurrency).toBe("HTG");
  });
});

describe("restaurant order privacy", () => {
  it("hides the confirmation PIN from the owner", () => {
    const shaped = shapeRestaurantOrderForViewer(
      { id: 1, confirmationPin: "123456", stripePaymentIntentId: "pi_1" },
      "owner",
    );
    expect(shaped.confirmationPin).toBeNull();
    expect(shaped.stripePaymentIntentId).toBeNull();
  });

  it("keeps the PIN for the customer", () => {
    const shaped = shapeRestaurantOrderForViewer(
      { id: 1, confirmationPin: "123456", stripePaymentIntentId: "pi_1" },
      "customer",
    );
    expect(shaped.confirmationPin).toBe("123456");
  });
});

describe("delivery zone typos", () => {
  it("accepts Delmas when the saved zone is the delams typo", () => {
    expect(zoneAllowsAddress(["delams"], "Delmas 33 rue shalom")).toBe(true);
    expect(zoneAllowsAddress(["delmas"], "Petion-Ville")).toBe(false);
  });
});
