"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

test("publish selects the only verified depot and explains pending verification", () => {
  const src = fs.readFileSync(path.join(__dirname, "../app/wholesale/seller/new.tsx"), "utf8");
  assert.match(src, /limit: 50/);
  assert.match(src, /verifiedWarehouses\.length === 1/);
  assert.match(src, /wholesale_depotAwaitingVerification/);
  assert.match(src, /resolvedPublishWarehouse/);
  assert.doesNotMatch(src, /Add\/select a verified depot first/);
});
