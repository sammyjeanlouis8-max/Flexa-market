import { describe, expect, it } from "vitest";
import {
  dishAvailabilityLabel,
  dishIsOrderableNow,
  parseHm,
} from "../lib/restaurantSchedule";

const TZ = "America/Port-au-Prince";

describe("restaurant dish availability windows", () => {
  it("rejects invalid HH:mm", () => {
    expect(parseHm("12:00")).toBe(12 * 60);
    expect(parseHm("24:00")).toBeNull();
    expect(parseHm("")).toBeNull();
    expect(parseHm("11")).toBeNull();
  });

  it("marks lunch window available only inside the range (12:00–14:00)", () => {
    const dish = {
      availableFrom: "12:00",
      availableUntil: "14:00",
      soldOut: false,
      paused: false,
      availablePortions: 10,
      soldCount: 0,
      recurringWeekdays: [] as number[],
    };
    // 2026-03-02 17:30 UTC ≈ 12:30 AST
    const noonish = new Date("2026-03-02T17:30:00Z");
    expect(dishAvailabilityLabel(dish, TZ, { menuDate: "2026-03-02" }, noonish)).toBe("available_now");
    expect(dishIsOrderableNow(dish, TZ, "2026-03-02", noonish)).toBe(true);

    // 15:00 AST ≈ 20:00 UTC
    const after = new Date("2026-03-02T20:00:00Z");
    expect(dishAvailabilityLabel(dish, TZ, { menuDate: "2026-03-02" }, after)).toBe("finished_today");
    expect(dishIsOrderableNow(dish, TZ, "2026-03-02", after)).toBe(false);

    // Still reservable when acceptsReservations
    expect(
      dishAvailabilityLabel(dish, TZ, { menuDate: "2026-03-02", acceptsReservations: true }, after),
    ).toBe("reserve_tomorrow");
  });

  it("treats paused dishes as not orderable now", () => {
    const dish = {
      availableFrom: "11:00",
      availableUntil: "20:00",
      soldOut: false,
      paused: true,
      availablePortions: null,
      soldCount: 0,
      recurringWeekdays: [] as number[],
    };
    const now = new Date("2026-03-02T17:30:00Z");
    expect(dishAvailabilityLabel(dish, TZ, { menuDate: "2026-03-02" }, now)).toBe("paused");
    expect(dishIsOrderableNow(dish, TZ, "2026-03-02", now)).toBe(false);
  });

  it("does not silently treat invalid windows as all-day", () => {
    const dish = {
      availableFrom: "bad",
      availableUntil: "xx",
      soldOut: false,
      availablePortions: null,
      soldCount: 0,
      recurringWeekdays: [] as number[],
    };
    const now = new Date("2026-03-02T17:30:00Z");
    expect(dishIsOrderableNow(dish, TZ, "2026-03-02", now)).toBe(false);
  });
});

it("keeps one service date and stock row for a dish crossing midnight", () => {
  const dish = {
    availableFrom: "18:00", availableUntil: "02:00", soldOut: false,
    availablePortions: 1, soldCount: 0, recurringWeekdays: [1],
  };
  const open = (date: string, at: string) =>
    dishIsOrderableNow(dish, TZ, date, new Date(at + "-05:00"));
  expect(open("2026-12-21", "2026-12-21T01:00")).toBe(false);
  expect(open("2026-12-21", "2026-12-21T18:00")).toBe(true);
  expect(open("2026-12-21", "2026-12-22T01:59")).toBe(true);
  expect(open("2026-12-21", "2026-12-22T02:00")).toBe(false);
  expect(open("2026-12-22", "2026-12-22T01:00")).toBe(false);
});
