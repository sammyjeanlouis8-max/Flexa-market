/**
 * RevenueCat / StoreKit / Play Billing bridge for native seller subscriptions.
 * Never simulates a successful purchase. Never opens Stripe or web checkout.
 *
 * An exact product ID and a store-supplied price are required for checkout.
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
  currencyCode?: string;
  title?: string;
};

export type PurchasesAvailability =
  | { ok: true; sdk: true }
  | { ok: false; reason: "unsupported_platform" | "sdk_missing" | "not_configured" | "error"; message: string };

type StoreRow = {
  identifier: string;
  currencyCode?: string;
  priceString: string;
  title?: string;
  productCategory?: "SUBSCRIPTION" | "NON_SUBSCRIPTION" | null;
};
type StorePackage = { identifier: string; product: StoreRow };
type Offering = { availablePackages: StorePackage[] };
type PurchasesModule = {
  configure: (opts: { apiKey: string; appUserID?: string }) => void;
  logIn: (appUserID: string) => Promise<{ customerInfo: unknown }>;
  logOut: () => Promise<{ customerInfo: unknown }>;
  invalidateCustomerInfoCache?: () => Promise<void>;
  getCustomerInfo?: () => Promise<{ nonSubscriptionTransactions: Array<{
    transactionIdentifier: string; productIdentifier: string; purchaseDate: string;
  }> }>;
  getOfferings: () => Promise<{ current: Offering | null; all?: Record<string, Offering> }>;
  purchasePackage: (pkg: unknown) => Promise<{ customerInfo: unknown }>;
  getProducts?: (productIds: string[], category: "SUBSCRIPTION" | "NON_SUBSCRIPTION") => Promise<StoreRow[]>;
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

// Public, distributable iOS SDK identifier for com.flexamarket.mobile (appdc19c7d7f1).
// A server key or a Test Store key must never be used to initialize the iOS SDK.
const IOS_PUBLIC_SDK_KEY = "appl_uwCdAGjnZnpJgnwhOKCFHRYMewP";
// Public Play SDK key for com.flexamarket.app (app29f5b3dabd). Pin it to this
// package so legacy Expo variables cannot point purchases at com.flexa.market.
const ANDROID_PUBLIC_SDK_KEY = "goog_LDBmezxnxQTEhrlQOCYknGfJNoR";

function apiKey(): string | null {
  if (process.env.EXPO_PUBLIC_DEVICE_QA === "1") return null;
  if (Platform.OS === "ios") {
    const configuredKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim();
    return configuredKey && /^appl_[A-Za-z0-9]+$/.test(configuredKey) ? configuredKey : IOS_PUBLIC_SDK_KEY;
  }
  return Platform.OS === "android" ? ANDROID_PUBLIC_SDK_KEY : null;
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
  if (!/^[1-9]\d*$/.test(appUserId) || !Number.isSafeInteger(Number(appUserId))) throw new Error("Sign in to load store products.");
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

function matchesStorePlan(id: string, planId: StoreProductInfo["planId"]): boolean {
  const plan = NATIVE_PLAN_STORE_PRODUCTS[planId];
  if (Platform.OS === "ios") return id === plan.ios;
  return Platform.OS === "android" && (id === plan.androidProductId ||
    id === `${plan.androidProductId}:${plan.androidBasePlanId}`);
}

export async function loadStoreProducts(userId: number): Promise<{
  products: Partial<Record<StoreProductInfo["planId"], StoreProductInfo>>;
  packages: Record<string, unknown>;
}> {
  const Purchases = await ensureConfigured(String(userId));
  const packages: Record<string, unknown> = {};
  const products: Partial<Record<StoreProductInfo["planId"], StoreProductInfo>> = {};
  const ios = Platform.OS === "ios";
  const accept = (product: StoreRow, selection: unknown) => {
    const id = product.identifier;
    if (!Object.hasOwn(PRODUCT_TO_PLAN, id)) return;
    const planId = PRODUCT_TO_PLAN[id];
    if (!matchesStorePlan(id, planId)) return;
    if (products[planId] || !product.priceString?.trim() || product.productCategory === "NON_SUBSCRIPTION") return;
    packages[planId] = selection;
    products[planId] = { planId, productId: id, priceString: product.priceString.trim(),
      currencyCode: product.currencyCode, title: product.title };
  };
  try {
    const offerings = await Purchases.getOfferings();
    const offers = [offerings.current, offerings.all?.default, offerings.all?.seller_plans];
    for (const offer of offers) {
      for (const pkg of offer?.availablePackages ?? []) accept(pkg.product, pkg);
    }
  } catch (error) {
    if (!Purchases.getProducts || !Purchases.purchaseStoreProduct) throw error;
  }
  // Ask the store directly when RevenueCat has no matching package. On Play
  // only use a direct product whose returned identifier confirms the monthly base plan.
  if (Purchases.getProducts && Purchases.purchaseStoreProduct) {
    const missing: string[] = Object.values(NATIVE_PLAN_STORE_PRODUCTS).map(p => ios ? p.ios : p.androidProductId)
      .filter(id => !products[PRODUCT_TO_PLAN[id]]);
    if (missing.length) {
      try {
        const rows = await Purchases.getProducts(missing, "SUBSCRIPTION");
        for (const product of rows) {
          if (!ios && !product.identifier.endsWith(":monthly")) continue;
          if (!missing.includes(ios ? product.identifier : product.identifier.split(":")[0])) continue;
          accept(product, { directProduct: product });
        }
      } catch (error) {
        if (!Object.keys(products).length) throw error;
      }
    }
  }
  return { products, packages };
}

export async function purchaseNativePlan(
  userId: number,
  planId: StoreProductInfo["planId"],
  packages: Record<string, unknown>,
): Promise<"purchased" | "cancelled"> {
  const pkg = packages[planId] as { directProduct?: StoreRow; product?: StoreRow } | undefined;
  const row = pkg?.directProduct ?? pkg?.product;
  if (!row?.priceString?.trim() || PRODUCT_TO_PLAN[row.identifier] !== planId ||
      row.productCategory === "NON_SUBSCRIPTION" ||
      !matchesStorePlan(row.identifier, planId)) {
    throw new Error("This plan is unavailable in the store right now.");
  }
  const Purchases = await ensureConfigured(String(userId));
  try {
    if (pkg?.directProduct) {
      if (!Purchases.purchaseStoreProduct) throw new Error("Store purchase unavailable.");
      await Purchases.purchaseStoreProduct(row);
    } else {
      await Purchases.purchasePackage(pkg);
    }
    return "purchased";
  } catch (e) {
    if (purchaseCancelled(e)) return "cancelled";
    throw e instanceof Error ? e : new Error(String(e));
  }
}

function purchaseCancelled(error: unknown): boolean {
  const e = error as { userCancelled?: boolean; code?: string | number; message?: string };
  return !!e?.userCancelled || e?.code === "1" || e?.code === 1;
}

/** Load Video Boost consumables from StoreKit / Play through RevenueCat. Never invents a price. */
export async function loadVideoBoostProducts(userId: number): Promise<{
  products: Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>>;
}> {
  const Purchases = await ensureConfigured(String(userId));
  if (!Purchases.getProducts) {
    throw new Error("This app build cannot load Video Boost store products.");
  }
  const rows = await Purchases.getProducts([...VIDEO_BOOST_PRODUCT_IDS], "NON_SUBSCRIPTION");
  const products: Partial<Record<VideoBoostPlanId, VideoBoostStoreProduct>> = {};
  for (const product of rows ?? []) {
    const planId = videoBoostPlanIdForProduct(product.identifier);
    const priceString = product.priceString?.trim();
    if (!planId || !priceString || product.productCategory === "SUBSCRIPTION" ||
        !VIDEO_BOOST_PRODUCT_IDS.some(id => id === product.identifier)) continue;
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
): Promise<{ transactionId: string } | "cancelled" | "unavailable"> {
  // Any failure before opening the store is safe to retry without a receipt.
  const Purchases = await ensureConfigured(String(userId)).catch(() => null);
  const row = product.storeProduct as StoreRow | undefined;
  if (!row || row.identifier !== product.productId || row.productCategory === "SUBSCRIPTION" ||
      !row.priceString?.trim() || product.priceString !== row.priceString.trim() ||
      !VIDEO_BOOST_PRODUCT_IDS.some(id => id === row.identifier) ||
      videoBoostPlanIdForProduct(row.identifier) !== product.planId) {
    throw new Error("Invalid Video Boost selection.");
  }
  if (!Purchases?.purchaseStoreProduct || configuredUserId !== String(userId)) return "unavailable";
  try {
    const result = await Purchases.purchaseStoreProduct(product.storeProduct);
    return { transactionId: result.transaction?.transactionIdentifier?.trim() ?? "" };
  } catch (e) {
    if (purchaseCancelled(e)) return "cancelled";
    // RevenueCat PURCHASE_NOT_ALLOWED / PRODUCT_NOT_AVAILABLE are definitive refusals.
    if (["3", "5"].includes(String((e as { code?: unknown })?.code))) return "unavailable";
    throw e instanceof Error ? e : new Error(String(e));
  }
}

/** A candidate still has to pass the API's exact receipt, user, product and replay checks. */
export async function recoverBoostReceipt(userId: number, productId: string, startedAt: number) {
  const sdk = await ensureConfigured(String(userId));
  if (!sdk.getCustomerInfo || !Number.isSafeInteger(startedAt) || startedAt <= 0) return null;
  await sdk.invalidateCustomerInfoCache?.();
  const info = await sdk.getCustomerInfo();
  if (configuredUserId !== String(userId)) return null;
  const candidates = info.nonSubscriptionTransactions.filter(row => {
    const date = Date.parse(row.purchaseDate);
    return row.productIdentifier === productId && row.transactionIdentifier?.trim() &&
      date >= Math.floor(startedAt / 1000) * 1000 && date <= startedAt + 30 * 60_000;
  });
  return candidates.length === 1 ? candidates[0].transactionIdentifier.trim() : null;
}

export async function restoreNativePurchases(userId: number): Promise<void> {
  const Purchases = await ensureConfigured(String(userId));
  await Purchases.restorePurchases();
}

export function manageSubscriptionUrl(): string {
  if (Platform.OS === "ios") return "https://apps.apple.com/account/subscriptions";
  return "https://play.google.com/store/account/subscriptions";
}
