"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  wholesaleDeliveryLocationExample,
} = require("../lib/wholesaleDeliveryExamples.js");

test("Haiti depot uses Delmas / Port-au-Prince example", () => {
  const sample = wholesaleDeliveryLocationExample({ country: "Haiti", lang: "fr" });
  assert.match(sample, /Delmas/i);
  assert.match(sample, /Port-au-Prince/i);
  assert.match(sample, /^ex\./);
});

test("Dominican Republic depot does not use Haiti sample", () => {
  const sample = wholesaleDeliveryLocationExample({
    country: "Dominican Republic",
    city: "Santo Domingo Este",
    lang: "fr",
  });
  assert.match(sample, /Santo Domingo/i);
  assert.doesNotMatch(sample, /Delmas|Port-au-Prince|Pétion/i);
});

test("unknown country falls back to city + country", () => {
  const sample = wholesaleDeliveryLocationExample({
    country: "Narnia",
    city: "Cair",
    lang: "en",
  });
  assert.equal(sample, "e.g. Cair, Narnia");
});
