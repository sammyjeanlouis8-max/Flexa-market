import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ANDROID_STATUS_BAR_FLOOR_DP,
  resolveAndroidHeaderTopInset,
} from "./androidHeaderInset.ts";

describe("resolveAndroidHeaderTopInset", () => {
  it("uses safe-area top when larger than status bar (cutouts)", () => {
    assert.equal(resolveAndroidHeaderTopInset(48, 24), 48);
  });

  it("does not divide status height by density (StatusBar height is already dp)", () => {
    // Former bug: 24 / 2.75 ≈ 8.7 → header under status icons
    assert.equal(resolveAndroidHeaderTopInset(0, 24), 24);
    assert.equal(resolveAndroidHeaderTopInset(0, 27), 27);
  });

  it("floors to a normal status-bar height when metrics are zero", () => {
    assert.equal(resolveAndroidHeaderTopInset(0, 0), ANDROID_STATUS_BAR_FLOOR_DP);
    assert.equal(resolveAndroidHeaderTopInset(0, null), ANDROID_STATUS_BAR_FLOOR_DP);
  });

  it("never caps below a taller safe-area inset", () => {
    assert.equal(resolveAndroidHeaderTopInset(52, 24), 52);
  });
});
