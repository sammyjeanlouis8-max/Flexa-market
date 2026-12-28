/** Canonical App Store / Play product IDs for native Video Boost. Prices come from the store. */
export const VIDEO_BOOST_STORE_PRODUCTS = {
  "1day": {
    ios: "com.flexamarket.mobile.boost.video.1day",
    android: "com.flexamarket.mobile.boost.video.1day",
    durationLabel: "24 hours",
    title: "Video Boost — 1 Day",
  },
  "7day": {
    ios: "com.flexamarket.mobile.boost.video.7day",
    android: "com.flexamarket.mobile.boost.video.7day",
    durationLabel: "7 days",
    title: "Video Boost — 7 Days",
  },
} as const;

export type VideoBoostPlanId = keyof typeof VIDEO_BOOST_STORE_PRODUCTS;

export const VIDEO_BOOST_PRODUCT_IDS = [
  VIDEO_BOOST_STORE_PRODUCTS["1day"].ios,
  VIDEO_BOOST_STORE_PRODUCTS["7day"].ios,
] as const;

export function videoBoostPlanIdForProduct(productId: string): VideoBoostPlanId | null {
  const id = productId.trim();
  if (id === VIDEO_BOOST_STORE_PRODUCTS["1day"].ios || id === "com.flexamarket.boost.video.1day") return "1day";
  if (id === VIDEO_BOOST_STORE_PRODUCTS["7day"].ios || id === "com.flexamarket.boost.video.7day") return "7day";
  return null;
}
