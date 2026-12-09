import { mapAndroidRevenueCatProduct, type NativeMappedPlan } from "../lib/nativeRevenueCatProducts";

export function getAndroidRevenueCatPlan(event: Record<string, unknown>): NativeMappedPlan | undefined {
  return mapAndroidRevenueCatProduct(String(event.product_id ?? ""), {
    appId: typeof event.app_id === "string" ? event.app_id : undefined,
    store: typeof event.store === "string" ? event.store : undefined,
    environment: typeof event.environment === "string" ? event.environment : undefined,
  });
}
