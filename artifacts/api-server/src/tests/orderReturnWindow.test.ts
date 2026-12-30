import { expect, it } from "vitest";
import { returnWindowOpen } from "../lib/orderReturnWindow";
import { getReturnWindowDays } from "../lib/internationalShipping";

const day = 86_400_000;
const order = {
  listingCountry: "United States", orderStatus: "completed",
  escrowReleasedAt: new Date(day), deliveredAt: new Date(0), buyerConfirmedAt: null,
};

it("uses the country window and the release timestamp, including the deadline", () => {
  const end = day * (1 + getReturnWindowDays(order.listingCountry));
  expect(returnWindowOpen(order, false, end)).toBe(true);
  expect(returnWindowOpen(order, false, end + 1)).toBe(false);
  expect(returnWindowOpen(order, false, day - 1)).toBe(false);
});

it("suppresses returns after final handoff, before delivery and for local orders", () => {
  expect(returnWindowOpen(order, true, day)).toBe(false);
  expect(returnWindowOpen({ ...order, deliveredAt: null, escrowReleasedAt: null }, false, day)).toBe(false);
  for (const listingCountry of ["Haiti", "Dominican Republic"]) {
    expect(returnWindowOpen({ ...order, listingCountry }, false, day)).toBe(false);
  }
});
