"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  restaurantCanonicalId,
  dishCanonicalId,
  uniqueByCanonicalId,
  mergeUniqueById,
  claimRestaurants,
} = require("../lib/restaurantHomeDedupe.js");

test("TEST A: one restaurant returned three times → one card", () => {
  const rows = [{ id: 7 }, { id: "7" }, { id: 7 }];
  const out = uniqueByCanonicalId(rows, restaurantCanonicalId);
  assert.equal(out.length, 1);
  assert.equal(Number(out[0].id), 7);
});

test("TEST B: one dish returned five times → one card", () => {
  const rows = Array.from({ length: 5 }, () => ({
    restaurantId: 1,
    dishModelId: 99,
    id: Math.random(),
    name: "Griot",
  }));
  const out = uniqueByCanonicalId(rows, dishCanonicalId);
  assert.equal(out.length, 1);
});

test("TEST C: two restaurants same dish name → both remain", () => {
  const rows = [
    { restaurantId: 1, dishModelId: 10, name: "Griot" },
    { restaurantId: 2, dishModelId: 20, name: "Griot" },
  ];
  const out = uniqueByCanonicalId(rows, dishCanonicalId);
  assert.equal(out.length, 2);
});

test("TEST D: duplicate daily publications same template → one dish", () => {
  const rows = [
    { restaurantId: 1, dishModelId: 5, id: 100, name: "Soup" },
    { restaurantId: 1, dishModelId: 5, id: 101, name: "Soup" },
  ];
  const out = uniqueByCanonicalId(rows, dishCanonicalId);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 100);
});

test("TEST E: pagination overlap merges without duplicates", () => {
  const page1 = [{ id: 1 }, { id: 2 }];
  const page2 = [{ id: 2 }, { id: 3 }];
  const out = mergeUniqueById(page1, page2, restaurantCanonicalId);
  assert.deepEqual(
    out.map((r) => Number(r.id)),
    [1, 2, 3],
  );
});

test("TEST F: repeated merge (pull-to-refresh) stays unique", () => {
  let list = [];
  for (let i = 0; i < 5; i++) {
    list = mergeUniqueById(list, [{ id: 1 }, { id: 2 }], restaurantCanonicalId);
  }
  assert.equal(list.length, 2);
});

test("TEST H: single restaurant and dish — no fillers", () => {
  assert.equal(uniqueByCanonicalId([{ id: 1 }], restaurantCanonicalId).length, 1);
  assert.equal(
    uniqueByCanonicalId([{ restaurantId: 1, dishModelId: 2, name: "X" }], dishCanonicalId)
      .length,
    1,
  );
});

test("TEST J: two legitimate branches remain visible", () => {
  const out = uniqueByCanonicalId(
    [
      { id: 10, name: "Burger House Downtown" },
      { id: 11, name: "Burger House Uptown" },
    ],
    restaurantCanonicalId,
  );
  assert.equal(out.length, 2);
});

test("cross-section claim: nearby wins, secondary drops overlaps", () => {
  const nearby = [{ id: 1 }, { id: 2 }];
  const featured = [{ id: 2 }, { id: 3 }];
  const out = claimRestaurants([nearby, featured]);
  assert.deepEqual(
    out.map((r) => Number(r.id)),
    [1, 2, 3],
  );
});
