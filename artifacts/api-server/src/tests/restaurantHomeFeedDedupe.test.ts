/**
 * Static regression: restaurant home-feed + discover list deduplication.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import {
  dishCanonicalId,
  restaurantCanonicalId,
  uniqueByCanonicalId,
  mergeUniqueById,
} from "../lib/restaurantHomeDedupe";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const routes = readFileSync(join(root, "routes/restaurants.ts"), "utf8");

describe("restaurant home feed dedupe helpers", () => {
  it("TEST A: duplicate restaurant ids collapse", () => {
    const out = uniqueByCanonicalId([{ id: 1 }, { id: "1" }, { id: 1 }], restaurantCanonicalId);
    assert.equal(out.length, 1);
  });

  it("TEST B/D: duplicate dish publications collapse by dishModelId", () => {
    const out = uniqueByCanonicalId(
      [
        { restaurantId: 9, dishModelId: 3, id: 1, name: "Soup" },
        { restaurantId: 9, dishModelId: 3, id: 2, name: "Soup" },
        { restaurantId: 9, dishModelId: 3, id: 3, name: "Soup" },
        { restaurantId: 9, dishModelId: 3, id: 4, name: "Soup" },
        { restaurantId: 9, dishModelId: 3, id: 5, name: "Soup" },
      ],
      dishCanonicalId,
    );
    assert.equal(out.length, 1);
  });

  it("TEST C: same dish name at two restaurants stays distinct", () => {
    const out = uniqueByCanonicalId(
      [
        { restaurantId: 1, dishModelId: 10, name: "Griot" },
        { restaurantId: 2, dishModelId: 11, name: "Griot" },
      ],
      dishCanonicalId,
    );
    assert.equal(out.length, 2);
  });

  it("TEST E: pagination overlap merges uniquely", () => {
    const merged = mergeUniqueById([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }], restaurantCanonicalId);
    assert.deepEqual(merged.map((r) => Number(r.id)), [1, 2, 3]);
  });

  it("TEST J: distinct branch ids are preserved", () => {
    const out = uniqueByCanonicalId([{ id: 100 }, { id: 101 }], restaurantCanonicalId);
    assert.equal(out.length, 2);
  });
});

describe("restaurant home-feed route wiring", () => {
  it("exposes GET /restaurants/home-feed before :id", () => {
    const feedIdx = routes.indexOf('router.get("/restaurants/home-feed"');
    const idIdx = routes.indexOf('router.get("/restaurants/:id"');
    assert.ok(feedIdx > 0, "home-feed route missing");
    assert.ok(idIdx > feedIdx, "home-feed must be registered before :id");
  });

  it("dedupes restaurants and dishes with canonical helpers", () => {
    assert.match(routes, /uniqueByCanonicalId\(restaurantOut,\s*restaurantCanonicalId\)/);
    assert.match(routes, /uniqueByCanonicalId\(dishOut,\s*dishCanonicalId\)/);
    assert.match(routes, /uniqueByCanonicalId\(out,\s*restaurantCanonicalId\)/);
    assert.match(routes, /uniqueByCanonicalId\(shapedPreview,\s*dishCanonicalId\)/);
  });

  it("reports conflicting duplicate publications without deleting from home-feed", () => {
    assert.match(routes, /dishConflicts/);
    const feedStart = routes.indexOf('router.get("/restaurants/home-feed"');
    const feedEnd = routes.indexOf('router.get("/restaurants"', feedStart + 1);
    const feedBlock = routes.slice(feedStart, feedEnd > 0 ? feedEnd : undefined);
    assert.doesNotMatch(feedBlock, /db\.delete\(/);
  });
});
