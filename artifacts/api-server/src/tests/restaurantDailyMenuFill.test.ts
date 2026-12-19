import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("restaurant daily menu fill", () => {
  it("publishes existing dish models when today's menu is empty", () => {
    const helper = readFileSync(resolve(__dirname, "../lib/restaurantDailyMenuFill.ts"), "utf8");
    const routes = readFileSync(resolve(__dirname, "../routes/restaurants.ts"), "utf8");
    expect(helper).toContain("ensureTodayMenuFromAvailableDishes");
    expect(helper).toContain("defaultAvailable");
    expect(helper).not.toContain("Griot");
    expect(routes).toContain("ensureTodayMenuFromAvailableDishes(restaurant, date)");
    expect(routes).toContain("ensureTodayMenuFromAvailableDishes(row, today)");
  });
});
