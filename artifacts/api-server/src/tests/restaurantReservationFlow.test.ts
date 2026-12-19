import { expect, it } from "vitest";
import { canMoveReservation } from "../lib/restaurantReservationFlow";

it("only permits customer cancellation while pending", () => {
  expect(canMoveReservation("pending","cancelled",false)).toBe(true);
  expect(canMoveReservation("confirmed","cancelled",false)).toBe(false);
  expect(canMoveReservation("pending","confirmed",false)).toBe(false);
});
it("supports accepted and in-progress reservations without reopening terminal ones", () => {
  for (const pair of [["pending","confirmed"],["pending","rejected"],["confirmed","completed"],["ready","completed"],["preparing","ready"]]) {
    expect(canMoveReservation(pair[0],pair[1],true)).toBe(true);
  }
  for (const from of ["completed","rejected","cancelled","canceled","unknown"]) {
    expect(canMoveReservation(from,"confirmed",true)).toBe(false);
  }
  expect(canMoveReservation("pending","completed",true)).toBe(false);
});
