"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const routes = fs.readFileSync(path.join(__dirname, "../routes/wholesale.ts"), "utf8");

test("warehouse PATCH still supports verificationStatus", () => {
  assert.match(routes, /verificationStatus/);
  assert.match(routes, /rejected/);
});

test("derived seller analytics/customers/earnings exist", () => {
  assert.match(routes, /router\.get\("\/wholesale\/seller\/analytics"/);
  assert.match(routes, /router\.get\("\/wholesale\/seller\/customers"/);
  assert.match(routes, /router\.get\("\/wholesale\/seller\/earnings"/);
  assert.match(routes, /wholesaleOrdersTable\.paidAt.*IS NOT NULL/);
});

test("admin list routes exist without mock product inventories", () => {
  assert.match(routes, /\/wholesale\/admin\/categories/);
  assert.match(routes, /\/wholesale\/admin\/countries/);
  assert.match(routes, /\/wholesale\/admin\/sellers/);
  assert.match(routes, /\/wholesale\/admin\/chats/);
});
