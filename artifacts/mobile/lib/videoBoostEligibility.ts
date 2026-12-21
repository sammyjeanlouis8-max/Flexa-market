import {
  VIDEO_BOOST_STORE_PRODUCTS,
  type VideoBoostPlanId,
} from "./videoBoostStoreProducts";

/** Native billing is unavailable on the web, even if cached products remain. */
export function canPurchaseVideoBoost(
  platform: string,
  billingReady: boolean,
  plan: VideoBoostPlanId,
  product?: {
    productId: string;
    priceString: string;
    storeProduct: unknown;
  },
) {
  if (
    !billingReady ||
    (platform !== "ios" && platform !== "android") ||
    !product?.priceString?.trim()
  )
    return false;
  const expected = VIDEO_BOOST_STORE_PRODUCTS[plan]?.[platform];
  return (
    !!expected &&
    product.productId === expected &&
    typeof product.storeProduct === "object" &&
    product.storeProduct !== null &&
    "identifier" in product.storeProduct &&
    product.storeProduct.identifier === expected
  );
}
