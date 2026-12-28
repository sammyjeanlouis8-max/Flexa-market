"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");

test("home grid keeps three phone columns across Android widths", () => {
  const metrics = fs.readFileSync(path.join(root, "lib/getGridMetrics.ts"), "utf8");
  const home = fs.readFileSync(path.join(root, "app/(tabs)/index.tsx"), "utf8");
  assert.match(metrics, /decisionWidth/);
  assert.match(metrics, /Dimensions\.get\("screen"\)/);
  assert.doesNotMatch(metrics, /containerWidth <= 340 \? 2 : 3/);
  assert.match(metrics, /: 3;/);
  assert.match(home, /numColumns=\{gridMetrics\.columns\}/);
  assert.match(home, /getGridMetrics\(windowWidth\)/);
});
