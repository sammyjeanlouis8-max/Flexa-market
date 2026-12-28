"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  HOME_METRICS,
  PDP_METRICS,
  homeCardWidth,
  homeImageHeight,
  pdpMainSize,
  bottomTabBarHeight,
} = require("../constants/layoutMetrics.ts");

test("home media stays square in 3-col Alibaba density", () => {
  // @390: (390 - 20 - 12) / 3 = 119.333…
  assert.equal(HOME_METRICS.pageInset, 10);
  assert.equal(HOME_METRICS.columnGap, 6);
  assert.equal(HOME_METRICS.columns, 3);
  assert.equal(HOME_METRICS.objectFit, "cover");
  const w390 = homeCardWidth(390);
  assert.ok(Math.abs(w390 - (390 - 20 - 12) / 3) < 0.01);
  assert.equal(homeImageHeight(390), Math.round(w390));
  const w360 = homeCardWidth(360);
  assert.ok(Math.abs(w360 - (360 - 20 - 12) / 3) < 0.01);
  assert.equal(homeImageHeight(360), Math.round(w360));
  assert.equal(homeImageHeight(390), homeImageHeight(390));
});

test("PDP main size matches web max-h min(52vh, 380) + thumb rail", () => {
  assert.equal(PDP_METRICS.thumbSize, 44);
  assert.equal(PDP_METRICS.objectFit, "contain");
  assert.equal(PDP_METRICS.purchaseBarApprox, 61);
  const normal = pdpMainSize(390, 844);
  assert.equal(normal, 320);
  const small = pdpMainSize(360, 640);
  assert.equal(small, 290);
});

test("bottom tab bar keeps Messages above gesture floor", () => {
  assert.equal(HOME_METRICS.bottomBarRow, 56);
  assert.equal(HOME_METRICS.bottomBarGestureFloor, 24);
  assert.equal(bottomTabBarHeight(0), 56 + 24);
  assert.equal(bottomTabBarHeight(32), 56 + 32);
});
