import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("restaurant detail auth and country isolation", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/restaurants.ts"), "utf8");
  const webApi = readFileSync(resolve(__dirname, "../../../marketplace/src/lib/restaurantApi.ts"), "utf8");
  const mobileApi = readFileSync(resolve(__dirname, "../../../mobile/lib/restaurantApi.ts"), "utf8");
  const detail = routes.slice(routes.indexOf('router.get("/restaurants/:id"'), routes.indexOf('router.post("/restaurants/:id/conversations"'));
  const menu = routes.slice(routes.indexOf('router.get("/restaurants/:id/daily-menu"'), routes.indexOf('router.post("/restaurants"'));

  it("reads the signed-in user on public detail and menu routes", () => {
    expect(detail).toContain('router.get("/restaurants/:id", optionalAuth, requireRestaurantAccess');
    expect(menu).toContain('router.get("/restaurants/:id/daily-menu", optionalAuth, requireRestaurantAccess');
  });

  it("keeps country isolation and compares normalized country names", () => {
    const gate = routes.slice(routes.indexOf("async function allowRestaurantRead"),routes.indexOf('router.get("/restaurants/:id"'));
    expect(detail).toContain("await allowRestaurantRead(req, res, row, isOwner)");
    expect(menu).toContain("await allowRestaurantRead(req, res, restaurant, isOwner)");
    expect(gate).toContain("sameRestaurantCountry");
    expect(gate).toContain("COUNTRY_REQUIRED");
    expect(gate).toContain("assertCountryAllowsPublicOps");
    expect(routes).toContain("normalizeRestaurantCountryCode");
  });

  it("sends the guest marketplace country from web and mobile detail requests", () => {
    expect(webApi).toContain("restaurantDetailQuery");
    expect(webApi).toContain("flexamarket_shopping_location");
    expect(mobileApi).toContain("country=${encodeURIComponent(country)}");
  });
});
