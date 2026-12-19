import { describe, expect, it } from "vitest";
import {
  NATIVE_VIDEO_BOOST_PLANS,
  nativeVideoBoostPlanIdForProduct,
} from "../lib/boostTargeting";

describe("native Video Boost store product IDs", () => {
  it("uses the App Store mobile product identifiers", () => {
    expect(NATIVE_VIDEO_BOOST_PLANS["1day"].iapProductId).toBe(
      "com.flexamarket.mobile.boost.video.1day",
    );
    expect(NATIVE_VIDEO_BOOST_PLANS["7day"].iapProductId).toBe(
      "com.flexamarket.mobile.boost.video.7day",
    );
    expect(NATIVE_VIDEO_BOOST_PLANS["1day"].days).toBe(1);
    expect(NATIVE_VIDEO_BOOST_PLANS["7day"].days).toBe(7);
  });

  it("accepts the canonical and legacy product identifiers", () => {
    expect(nativeVideoBoostPlanIdForProduct("com.flexamarket.mobile.boost.video.1day")).toBe("1day");
    expect(nativeVideoBoostPlanIdForProduct("com.flexamarket.mobile.boost.video.7day")).toBe("7day");
    expect(nativeVideoBoostPlanIdForProduct("com.flexamarket.boost.video.1day")).toBe("1day");
    expect(nativeVideoBoostPlanIdForProduct("com.other.product")).toBeNull();
  });
});
