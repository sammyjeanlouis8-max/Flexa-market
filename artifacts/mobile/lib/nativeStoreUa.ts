/**
 * User-Agent markers for store digital-goods guard (server androidDigitalPurchaseGuard).
 * Must match FlexaMarketAndroid / FlexaMarketiOS detection on the API.
 */
import { Platform } from "react-native";

export function nativeStoreUserAgent(): string | null {
  if (Platform.OS === "android") return "FlexaMarketAndroid/1.0.1";
  if (Platform.OS === "ios") return "FlexaMarketiOS/1.0.1";
  return null;
}

/** Merge into fetch headers so digital purchase routes get 403 on store binaries. */
export function withNativeStoreHeaders(
  headers: Record<string, string> = {},
): Record<string, string> {
  const ua = nativeStoreUserAgent();
  if (!ua) return headers;
  return { ...headers, "User-Agent": ua };
}
