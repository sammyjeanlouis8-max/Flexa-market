import { expect, it } from "vitest";
import {
  accessRevoked,
  mayUseDish,
  movePhoto,
} from "../../../../lib/restaurant/menuSafety";

const dish = {
  id: 1,
  soldOut: false,
  orderableNow: true,
  acceptsReservations: true,
};
const service = { open: true, fresh: true, reservations: true };

it("allows only fresh daily rows for either action", () => {
  for (const mode of ["order", "reserve"] as const) {
    expect(mayUseDish(dish, mode, service)).toBe(true);
    for (const blocked of [
      { id: -1 },
      { catalogOnly: true },
      { soldOut: true },
      { paused: true },
    ]) {
      expect(mayUseDish({ ...dish, ...blocked }, mode, service)).toBe(false);
    }
    expect(mayUseDish(dish, mode, { ...service, fresh: false })).toBe(false);
  }
  expect(mayUseDish(dish, "order", { ...service, open: false })).toBe(false);
  expect(mayUseDish(dish, "reserve", { ...service, reservations: false })).toBe(
    false,
  );
});

it("drops restricted responses but retains data for transient failures", () => {
  for (const status of [401, 403, 404])
    expect(accessRevoked({ status })).toBe(true);
  for (const cause of [
    null,
    Error("offline"),
    { status: 503 },
    { status: 429 },
  ]) {
    expect(accessRevoked(cause)).toBe(false);
  }
});

it("moves a photo without changing the relative order of other photos", () => {
  const photos = ["a", "b", "c", "d"];
  expect(movePhoto(photos, 3, 2)).toEqual(["a", "b", "d", "c"]);
  expect(movePhoto(photos, 2, 0)).toEqual(["c", "a", "b", "d"]);
  expect(movePhoto(photos, 0, -1)).toBe(photos);
  expect(photos).toEqual(["a", "b", "c", "d"]);
});

import { menuCalendar, displayMenuDate, servingHours } from "../../../../lib/restaurant/menuSafety";
import { reservationSlot } from "../lib/restaurantSchedule";

it("uses the restaurant's civil date for the heading and checkout across midnight and DST", () => {
  const now = new Date("2026-03-08T04:30:00Z");
  expect(menuCalendar("America/New_York", now).slice(0,3)).toEqual(["2026-03-07", "2026-03-08", "2026-03-09"]);
  expect(menuCalendar("Europe/Paris", now)[0]).toEqual("2026-03-08");
  expect(displayMenuDate("2026-03-09", "en")).toContain("9");
  expect(servingHours({availableFrom:"08:00",availableUntil:"20:00"})).toBe("08:00 – 20:00");
  expect(servingHours({})).toBe("");
  expect(reservationSlot("2026-03-08","08:00","America/New_York")).toBe(Date.parse("2026-03-08T12:00Z"));
  expect(reservationSlot("2026-03-08","02:30","America/New_York")).toBeNull();
  expect(reservationSlot("2026-02-30","08:00","UTC")).toBeNull();
});
