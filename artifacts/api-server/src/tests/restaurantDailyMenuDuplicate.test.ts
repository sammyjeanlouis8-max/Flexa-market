/**
 * Static regression: daily menu duplicate protection + soft-delete templates.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const routes = readFileSync(join(root, "routes/restaurants.ts"), "utf8");

describe("restaurant daily menu duplicate protection", () => {
  it("POST daily-menu/items rejects duplicate dishModelId on the same menu date", () => {
    assert.match(routes, /DUPLICATE_DAILY_MENU_ITEM/);
    assert.match(routes, /status\(409\)/);
    assert.match(
      routes,
      /eq\(restaurantDailyMenuItemsTable\.dishModelId,\s*dishModelId\)/,
    );
    assert.match(
      routes,
      /eq\(restaurantDailyMenuItemsTable\.dailyMenuId,\s*menu\.id\)/,
    );
  });

  it("dish model delete remains soft-delete (preserves orders)", () => {
    assert.match(routes, /body\.delete === true/);
    assert.match(routes, /isDeleted:\s*true/);
    assert.doesNotMatch(routes, /db\.delete\(restaurantDishModelsTable\)/);
  });
});
