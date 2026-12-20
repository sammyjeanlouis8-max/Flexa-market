// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import * as web from "./restaurantApi";
import * as native from "../../../mobile/lib/restaurantApi";

vi.mock("../../../mobile/lib/api", () => ({ getApiBase: () => "https://example.invalid/api" }));
afterEach(() => vi.unstubAllGlobals());

const auth = { token: "fixture" };
const clients = [
  ["web", {
    restaurants: () => web.fetchRestaurants({ mine: true }),
    orders: () => web.fetchRestaurantOrders({ restaurantId: 42 }),
    dishes: () => web.fetchDishModels(42),
    items: async () => (await web.fetchDailyMenu(42)).items,
  }],
  ["native", {
    restaurants: () => native.fetchRestaurants({ mine: true }, auth),
    orders: () => native.fetchRestaurantOrders({ restaurantId: 42 }, auth),
    dishes: () => native.fetchDishModels(42, auth),
    items: async () => (await native.fetchDailyMenu(42, undefined, auth)).items,
  }],
] as const;

for (const [platform, client] of clients) {
  describe(platform + " owner responses", () => {
    for (const [field, read] of Object.entries(client)) {
      it(field + " distinguishes empty data, malformed success and service errors", async () => {
        const request = vi.fn()
          .mockResolvedValueOnce(Response.json({ [field]: [], menuDate: "2026-01-01" }))
          .mockResolvedValueOnce(Response.json({}))
          .mockResolvedValueOnce(Response.json({ [field]: null }))
          .mockResolvedValueOnce(Response.json({ [field]: [] }, { status: 503 }))
          .mockResolvedValueOnce(Response.json({}, { status: 403 }));
        vi.stubGlobal("fetch", request);
        await expect(read()).resolves.toEqual([]);
        await expect(read()).rejects.toThrow(/Invalid/);
        await expect(read()).rejects.toThrow(/Invalid/);
        await expect(read()).rejects.toMatchObject({ status: 503 });
        await expect(read()).rejects.toMatchObject({ status: 403 });
      });
    }
  });
}
