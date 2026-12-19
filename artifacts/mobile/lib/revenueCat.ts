/**
 * RevenueCat / StoreKit / Play Billing bridge for native seller subscriptions.
 * Never simulates a successful purchase. Never opens Stripe or web checkout.
 *
 * Requires a binary that includes `react-native-purchases` (>= 9 for Google Play
 * Billing Library 8+). Until the next store build links that native module,
 * purchase buttons stay disabled with a clear message.
 */
import { Platform } from "react-native";
import { NATIVE_PLAN_STORE_PRODUCTS } from "./sellerPlanIds";
import {
  VIDEO_BOOST_PRODUCT_IDS,
  videoBoostPlanIdForProduct,
  type VideoBoostPlanId,
} from "./videoBoostStoreProducts";

export type StoreProductInfo = {
  planId: "native_basic" | "native_business" | "native_professional";
  productId: string;
  priceString: string;
  title?: string;
};

export type PurchasesAvailability =
  | { ok: true; sdk: true }
  | { ok: false; reason: "unsupported_platform" | "sdk_missing" | "not_configured" | "error"; message: string };

type PurchasesModule = {
  configure: (opts: { apiKey: string; appUserID?: string }) => void;
  logIn: (appUserID: string) => Promise<{ customerInfo: unknown }>;
  logOut: () => Promise<{ customerInfo: unknown }>;
  getOfferings: () => Promise<{
    current: {
      availablePackages: Array<{
        identifier: string;
        product: { identifier: string; priceString: string; title: string };
      }>;
    } | null;
  }>;
  purchasePackage: (pkg: unknown) => Promise<{ customerInfo: unknown }>;
  getProducts?: (productIds: string[]) => Promise<Array<{
    identifier: string;
    priceString: string;
    title?: string;
  }>>;
  purchaseStoreProduct?: (product: unknown) => Promise<{ customerInfo: unknown; transaction?: { transactionIdentifier?: string } }>;
  restorePurchases: () => Promise<{ customerInfo: unknown }>;
  setLogLevel?: (level: unknown) => void;
};

export type VideoBoostStoreProduct = {
  planId: VideoBoostPlanId;
  productId: string;
  priceString: string;
  title?: string;
  storeProduct: unknown;
};

let configuredUserId: string | null = null;
let configured = false;

function apiKey(): string | null {
  const key =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY || process.env.EXPO_PUBLIC_REVENUECAT_API_KEY
      : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY || process.env.EXPO_PUBLIC_REVENUECAT_API_KEY;
  if (!key || !key.trim() || key.includes("$(")) return null;
  return key.trim();
}

function loadSdk(): PurchasesModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-purchases");
    return (mod?.default ?? mod) as PurchasesModule;
  } catch {
    return null;
  }
}

export function purchasesAvailability(): PurchasesAvailability {
  if (Platform.OS !== "ios" && Platform.OS !== "android") {
    return { ok: false, reason: "unsupported_platform", message: "Store purchases are only available on iOS and Android." };
  }
  const sdk = loadSdk();
  if (!sdk?.configure) {
    return {
      ok: false,
      reason: "sdk_missing",
      message: "In-app purchases need the next Flexa Market app build with RevenueCat linked.",
    };
  }
  if (!apiKey()) {
    return { ok: false, reason: "not_configured", message: "Store billing is not configured on this build." };
  }
  return { ok: true, sdk: true };
}

async function ensureConfigured(appUserId: string): Promise<PurchasesModule> {
  const avail = purchasesAvailability();
  if (!avail.ok) throw new Error(avail.message);
  const Purchases = loadSdk()!;
  const key = apiKey()!;
  if (!configured) {
    Purchases.configure({ apiKey: key, appUserID: appUserId });
    configured = true;
    configuredUserId = appUserId;
  } else if (configuredUserId !== appUserId) {
    await Purchases.logIn(appUserId);
    configuredUserId = appUserId;
  }
  return Purchases;
}

/** Stable non-email App User ID = Flexa numeric user id as string. */
export async function identifyRevenueCatUser(userId: number): Promise<void> {
  if (!Number.isSafeInteger(userId) || userId <= 0) return;
  const avail = purchasesAvailability();
  if (!avail.ok) return;
  await ensureConfigured(String(userId));
}

export async function logoutRevenueCat(): Promise<void> {
  const sdk = loadSdk();
  if (!sdk || !configured) {
    configuredUserId = null;
    return;
  }
  try {
    await sdk.logOut();
  } catch {
    /* ignore */
  }
  configuredUserId = null;
}

const PRODUCT_TO_PLAN: Record<string, StoreProductInfo["planId"]> = {
  [NATIVE_PLAN_STORE_PRODUCTS.native_basic.ios]: "native_basic",
  [NATIVE_PLAN_STORE_PRODUCTS.native_business.ios]: "native_business",
  [NATIVE_PLAN_STORE_PRODUCTS.native_professional.ios]: "native_professional",
  [NATIVE_PLAN_STORE_PRODUCTS.native_basic.androidProductId]: "native_basic",
  [`${NATIVE_PLAN_STORE_PRODUCTS.native_basic.androidProductId}:${NATIVE_PLAN_STORE_PRODUCTS.native_basic.androidBasePlanId}`]: "native_basic",
  [NATIVE_PLAN_STORE_PRODUCTS.native_business.androidProductId]: "native_business",
  [`${NATIVE_PLAN_STORE_PRODUCTS.native_business.androidProductId}:${NATIVE_PLAN_STORE_PRODUCTS.native_business.androidBasePlanId}`]: "native_business",
  [NATIVE_PLAN_STORE_PRODUCTS.native_professional.androidProductId]: "native_professional",
  [`${NATIVE_PLAN_STORE_PRODUCTS.native_professional.androidProductId}:${NATIVE_PLAN_STORE_PRODUCTS.native_professional.androidBasePlanId}`]: "native_professional",
  // Also accept non-mobile bundle variants
  "com.flexamarket.subscription.basic.monthly": "native_basic",
  "com.flexamarket.subscription.business.monthly": "native_business",
  "com.flexamarket.subscription.professional.monthly": "native_professional",
};

export async function loadStoreProducts(userId: number): Promise<{
  products: Partial<Record<StoreProductInfo["planId"], StoreProductInfo>>;
  packages: Record<string, unknown>;
}> {
  const Purchases = await ensureConfigured(String(userId));
  const offerings = await Purchases.getOfferings();
  const packages: Record<string, unknown> = {};
  const products: Partial<Record<StoreProductInfo["planId"], StoreProductInfo>> = {};
  for (const pkg of offerings.current?.availablePackages ?? []) {
    const id = pkg.product.identifier;
    const planId = PRODUCT_TO_PLAN[id];
    if (!Object.hasOwn(PRODUCT_TO_PLAN, id) || !planId || !pkg.product.priceString?.trim()) continue;
    packages[planId] = pkg;
    products[planId] = {
      planId,
      productId: id,
      priceString: pkg.product.priceString,
      title: pkg.product.title,
    };
  }
  return { products, packages };
}

export async function purchaseNativePlan(
  userId: number,
  planId: StoreProductInfo["planId"],
  packages: Record<string, unknown>,
): Promise<"purchased" | "cancelled"> {
  const pkg = packages[planId];
  if (!pkg) throw new Error("This plan is unavailable in the store right now.");
  const Purchases = await ensureConfigured(String(userId));
  try {
    await Purchases.purchasePackage(pkg);
    return "purchased";
  } catch (e: any) {
    if (e?.userCancelled || e?.code === "1" || /cancel/i.test(String(e?.message || ""))) {
      return "cancelled";
    }
    throw e instanceof Error ? e : new Error(String(e));
  }
}

function purchaseCancelled(error: unknown): boolean {
  const e = error as { userCancelled?: boolean; code?: string | number; message?: string };
  return !!e?.userCancelled || e?.code === "1" || e?.code === 1 || /cancel/i.test(String(e?.message || ""));
}

/** Load Video Boost consumables from StoreKit / Play through RevenueCat. Never invents a price. */
export async function loadVideoBoostProducts(userId: number): Promise<{
  products: Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>>;
}> {
  const Purchases = await ensureConfigured(String(userId));
  if (!Purchases.getProducts) {
    throw new Error("This app build cannot load Video Boost store products.");
  }
  const rows = await Purchases.getProducts([...VIDEO_BOOST_PRODUCT_IDS]);
  const products: Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>> = {};
  for (const product of rows ?? []) {
    const planId = videoBoostPlanIdForProduct(product.identifier);
    const priceString = product.priceString?.trim();
    if (!planId || !priceString) continue;
    products[planId] = {
      planId,
      productId: product.identifier,
      priceString,
      title: product.title,
      storeProduct: product,
    };
  }
  return { products };
}

export async function purchaseVideoBoostProduct(
  userId: number,
  product: VideoBoostStoreProduct,
): Promise<{ transactionId: string } | "cancelled"> {
  const Purchases = await ensureConfigured(String(userId));
  if (!Purchases.purchaseStoreProduct) {
    throw new Error("This app build cannot complete Video Boost purchases.");
  }
  try {
    const result = await Purchases.purchaseStoreProduct(product.storeProduct);
    return { transactionId: result.transaction?.transactionIdentifier?.trim() ?? "" };
  } catch (e) {
    if (purchaseCancelled(e)) return "cancelled";
    throw e instanceof Error ? e : new Error(String(e));
  }
}

export async function restoreNativePurchases(userId: number): Promise<void> {
  const Purchases = await ensureConfigured(String(userId));
  await Purchases.restorePurchases();
}

export function manageSubscriptionUrl(): string {
  if (Platform.OS === "ios") return "https://apps.apple.com/account/subscriptions";
  return "https://play.google.com/store/account/subscriptions";
}
