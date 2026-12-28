import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NATIVE_VIDEO_BOOST_PLANS,
  PLAN_META,
  validateNativeVideoBoostPricing,
} from "./boostTargeting";

describe("native video boost pricing", () => {
  it("keeps web PLAN_META on $2 / $5 / $10", () => {
    assert.equal(PLAN_META["1day"].basePrice, 2);
    assert.equal(PLAN_META["3day"].basePrice, 5);
    assert.equal(PLAN_META["7day"].basePrice, 10);
  });

  it("locks native video to $5 / 1d and $15 / 7d", () => {
    assert.equal(NATIVE_VIDEO_BOOST_PLANS["1day"].amountUsd, 5);
    assert.equal(NATIVE_VIDEO_BOOST_PLANS["1day"].days, 1);
    assert.equal(NATIVE_VIDEO_BOOST_PLANS["7day"].amountUsd, 15);
    assert.equal(NATIVE_VIDEO_BOOST_PLANS["7day"].days, 7);
    assert.equal(
      NATIVE_VIDEO_BOOST_PLANS["1day"].iapProductId,
      "com.flexamarket.mobile.boost.video.1day",
    );
    assert.equal(
      NATIVE_VIDEO_BOOST_PLANS["7day"].iapProductId,
      "com.flexamarket.mobile.boost.video.7day",
    );
  });

  it("rejects 3-day and mismatched budgets", () => {
    assert.equal(validateNativeVideoBoostPricing({ planId: "3day" }).ok, false);
    assert.equal(
      validateNativeVideoBoostPricing({ planId: "1day", budget: 2, durationDays: 1 }).ok,
      false,
    );
    const ok = validateNativeVideoBoostPricing({
      planId: "7day",
      budget: 15,
      durationDays: 7,
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.amountUsd, 15);
      assert.equal(ok.iapProductId, "com.flexamarket.mobile.boost.video.7day");
    }
  });
});
