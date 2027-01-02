import { isIosNativeApp, isAndroidNativeApp, isStoreNativeApp } from "../middlewares/androidDigitalPurchaseGuard";

function normalizeCountry(country?: string | null): string {
  return (country ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

export function isHaitiCountry(country?: string | null): boolean {
  return ["haiti", "ayiti", "ht"].includes(normalizeCountry(country));
}

export type WholesalePaymentPlatform = "ios" | "android" | "web";

export function detectWholesalePaymentPlatform(userAgent?: string | null): WholesalePaymentPlatform {
  if (isIosNativeApp(userAgent || undefined)) return "ios";
  if (isAndroidNativeApp(userAgent || undefined)) return "android";
  return "web";
}

/**
 * Strict payment method rules for wholesale checkout.
 * - iOS / Android: Stripe card only (no Wallet, no FM Card).
 * - Website Haiti: Stripe + FM Card.
 * - Website elsewhere: Stripe only.
 */
export function resolveWholesaleAllowedPaymentMethods(input: {
  userAgent?: string | null;
  buyerCountry?: string | null;
  listingCountry?: string | null;
}): { methods: Array<"stripe" | "fm_card">; platform: WholesalePaymentPlatform; reason: string } {
  const platform = detectWholesalePaymentPlatform(input.userAgent);
  if (platform === "ios" || platform === "android") {
    return {
      methods: ["stripe"],
      platform,
      reason: "Native apps allow Stripe card payments only for wholesale.",
    };
  }
  const haiti = isHaitiCountry(input.buyerCountry) || isHaitiCountry(input.listingCountry);
  if (haiti) {
    return {
      methods: ["stripe", "fm_card"],
      platform,
      reason: "Haiti website checkout allows Stripe or FM Card.",
    };
  }
  return {
    methods: ["stripe"],
    platform,
    reason: "Non-Haiti website checkout allows Stripe card only.",
  };
}

/** FM Card wallet is USD. Non-USD quotes must not offer it. */
export function wholesaleMethodsForCurrency(
  methods: Array<"stripe" | "fm_card">,
  currency?: string | null,
): Array<"stripe" | "fm_card"> {
  if (String(currency || "").toUpperCase() === "USD") return methods;
  return methods.filter((method) => method !== "fm_card");
}

export function assertWholesalePaymentMethodAllowed(
  method: string,
  allowed: Array<"stripe" | "fm_card">,
  userAgent?: string | null,
): { ok: true } | { ok: false; status: number; error: string; code: string } {
  const normalized = String(method || "").toLowerCase();
  // Reject even a stale web allow-list if the request now comes from a store app.
  if (normalized === "fm_card" || normalized === "wallet" || normalized === "fm_wallet") {
    if (isStoreNativeApp(userAgent || undefined)) {
      return {
        ok: false,
        status: 403,
        error: "FM Card / Wallet payments are unavailable in the iOS and Android apps.",
        code: "WHOLESALE_NATIVE_FM_CARD_BLOCKED",
      };
    }
  }
  const mapped = normalized === "fm_card" || normalized === "wallet" || normalized === "fm_wallet"
    ? "fm_card"
    : normalized === "stripe" || normalized === "card"
      ? "stripe"
      : null;
  if (!mapped || !allowed.includes(mapped)) {
    return {
      ok: false,
      status: 400,
      error: `Payment method not allowed. Allowed: ${allowed.join(", ")}`,
      code: "WHOLESALE_PAYMENT_METHOD_FORBIDDEN",
    };
  }
  return { ok: true };
}
