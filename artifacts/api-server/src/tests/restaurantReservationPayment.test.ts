import { expect, it } from "vitest";
import { reservationCharge } from "../lib/restaurantReservationPayment";

it("charges the merchant reservation fee for pickup deposits", () => {
  expect(reservationCharge({
    fulfillment: "pickup",
    paymentMode: "deposit",
    dishTotalMinor: 900,
    reservationFeeMinor: 200,
    quantity: 2,
  })).toEqual({ fulfillment: "pickup", paymentMode: "deposit", amountMinor: 400 });
});

it("lets the customer pay the full meal on pickup", () => {
  expect(reservationCharge({
    fulfillment: "pickup",
    paymentMode: "full",
    dishTotalMinor: 1800,
    reservationFeeMinor: 200,
    quantity: 2,
  })).toEqual({ fulfillment: "pickup", paymentMode: "full", amountMinor: 1800 });
});

it("requires the full meal and delivery fee when the customer wants delivery", () => {
  expect(reservationCharge({
    fulfillment: "delivery",
    paymentMode: "deposit",
    dishTotalMinor: 1800,
    reservationFeeMinor: 200,
    quantity: 2,
    deliveryFeeMinor: 150,
  })).toEqual({ fulfillment: "delivery", paymentMode: "full", amountMinor: 1950 });
});
