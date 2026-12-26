import type { NextFunction, Request, Response } from "express";

/** Kept for native clients that already key off this code (Android + iOS). */
export const ANDROID_DIGITAL_PURCHASE_UNAVAILABLE =
  "ANDROID_DIGITAL_PURCHASE_UNAVAILABLE";

/**
 * Contract shared with the native clients. The standalone marker supports the
 * current/new app UA, while the Android + WebView/app-marker branch preserves
 * detection of the legacy stock Android WebView UA.
 */
export function isAndroidNativeApp(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  return /FlexaMarketAndroid/i.test(userAgent) ||
    (/Android/i.test(userAgent) &&
      (/; wv\b/i.test(userAgent) ||
        /FlexaMarket/i.test(userAgent) ||
        /ReactNative/i.test(userAgent)));
}

/** Installed iOS app (Expo / WebView shell), not Safari. */
export function isIosNativeApp(userAgent: string | undefined): boolean {
  if (!userAgent) return false;
  if (/FlexaMarketiOS/i.test(userAgent)) return true;
  if (/__flexaPlatform=ios/i.test(userAgent)) return true;
  // React Native default UA often includes "iPhone" / "iPad" with ReactNative.
  if (/ReactNative/i.test(userAgent) && /(iPhone|iPad|iPod)/i.test(userAgent)) return true;
  return false;
}

/** Native store binary where digital goods must use IAP / Play Billing (or stay blocked). */
export function isStoreNativeApp(userAgent: string | undefined): boolean {
  return isAndroidNativeApp(userAgent) || isIosNativeApp(userAgent);
}

type ProtectedRoute = {
  method: string;
  path: RegExp;
};

/**
 * Endpoints which initiate or restore access to digital goods/currency, or
 * expose noncompliant native financial surfaces (FM Card, wallet balance,
 * recharge, withdrawals, transfers, MonCash, financial QR).
 * Physical-commerce Stripe checkout/webhooks remain available.
 */
const PROTECTED_ROUTES: readonly ProtectedRoute[] = [
  // Vendor subscriptions (cancel and read/status routes remain available).
  { method: "POST", path: /^\/subscription\/checkout\/?$/ },
  { method: "POST", path: /^\/subscription\/wallet-pay\/?$/ },
  { method: "POST", path: /^\/subscription\/wallet-retry\/?$/ },
  { method: "POST", path: /^\/subscription\/uncancel\/?$/ },
  { method: "POST", path: /^\/subscription\/portal\/?$/ },

  // Listing promotion, including legacy and staff-granted free activation.
  { method: "POST", path: /^\/listings\/[^/]+\/boost\/?$/ },
  { method: "POST", path: /^\/listings\/[^/]+\/boost\/initiate\/?$/ },
  { method: "POST", path: /^\/listings\/[^/]+\/boost\/confirm\/?$/ },
  { method: "POST", path: /^\/listings\/[^/]+\/boost\/stripe-checkout\/?$/ },
  { method: "POST", path: /^\/boost\/video-only\/?$/ },
  { method: "POST", path: /^\/moncash\/pay\/?$/ },
  { method: "POST", path: /^\/admin\/listings\/[^/]+\/boost\/?$/ },
  { method: "POST", path: /^\/admin\/listings\/[^/]+\/boost\/extend\/?$/ },

  // Music purchases and artist digital plans.
  { method: "POST", path: /^\/music\/artist\/subscribe\/?$/ },
  { method: "POST", path: /^\/music\/artist\/subscribe\/wallet\/?$/ },
  { method: "POST", path: /^\/music\/[^/]+\/buy\/?$/ },
  { method: "POST", path: /^\/music\/[^/]+\/buy\/wallet\/?$/ },

  // FM Wallet funding creates currency spendable on the digital goods above.
  { method: "POST", path: /^\/wallet\/topup\/initiate\/?$/ },
  { method: "POST", path: /^\/wallet\/topup\/submit-proof\/?$/ },
  { method: "POST", path: /^\/wallet\/topup\/card\/session\/?$/ },
  { method: "POST", path: /^\/admin\/recharge-cards\/generate\/?$/ },

  // Store compliance: hide wallet / FM Card / transfers / withdrawals / MonCash
  // financial surfaces from native store binaries (server-side, not UI-only).
  { method: "GET", path: /^\/wallet\/balance\/?$/ },
  { method: "GET", path: /^\/wallet\/history\/?$/ },
  { method: "GET", path: /^\/wallet\/promo\/status\/?$/ },
  { method: "POST", path: /^\/wallet\/promo\/unlock\/?$/ },
  { method: "POST", path: /^\/wallet\/promo\/convert\/?$/ },
  { method: "POST", path: /^\/wallet\/transfer\/?$/ },
  { method: "GET", path: /^\/wallet\/lookup\/[^/]+\/?$/ },
  { method: "GET", path: /^\/wallet\/p2p\/search\/?$/ },
  { method: "POST", path: /^\/wallet\/p2p\/preview\/?$/ },
  { method: "POST", path: /^\/wallet\/p2p\/?$/ },
  { method: "GET", path: /^\/wallet\/p2p\/history\/?$/ },
  { method: "POST", path: /^\/wallet\/cross-app\/search\/?$/ },
  { method: "POST", path: /^\/wallet\/cross-app\/preview\/?$/ },
  { method: "POST", path: /^\/wallet\/cross-app\/?$/ },
  { method: "POST", path: /^\/wallet\/haiti\/quote\/?$/ },
  { method: "POST", path: /^\/wallet\/haiti\/initiate\/?$/ },
  { method: "GET", path: /^\/flex-card\/me\/?$/ },
  { method: "POST", path: /^\/flex-card\/repay\/?$/ },
  { method: "POST", path: /^\/cashout\/?$/ },
  { method: "POST", path: /^\/cashout\/request\/?$/ },
  { method: "POST", path: /^\/cashout\/stripe\/?$/ },
  { method: "GET", path: /^\/cashout\/my\/?$/ },

  // Promo commission withdraw credits wallet — block on store natives.
  { method: "POST", path: /^\/promo-purchase-commissions\/withdraw\/?$/ },

  { method: "POST", path: /^\/booster\/campaigns\/[^/]+\/renew\/?$/ },
  // Boost campaign create/launch is digital promotion — block until IAP.
  { method: "POST", path: /^\/booster\/campaigns\/?$/ },
  // Boost renew charges digital promotion — block until IAP.
  { method: "POST", path: /^\/boost\/[^/]+\/renew\/?$/ },

  // Digital services paid orders / offline settlement — block on store natives.
  { method: "POST", path: /^\/services\/digital\/orders\/?$/ },
  { method: "POST", path: /^\/chat\/[^/]+\/payment-requests\/?$/ },

  // BNPL checkout and agent digital card purchase.
  { method: "POST", path: /^\/bnpl\/checkout\/?$/ },
  { method: "POST", path: /^\/agents\/cards\/purchase\/?$/ },
];

function normalizedApiPath(req: Request): string {
  const rawPath = (req.originalUrl || req.url || req.path).split("?")[0] || "/";
  return (rawPath.replace(/^\/api(?=\/|$)/i, "") || "/").toLowerCase();
}

export function isDigitalPurchaseInitiation(method: string, path: string, mode?: unknown): boolean {
  const normalizedPath =
    ((path.split("?")[0] || "/").replace(/^\/api(?=\/|$)/i, "") || "/").toLowerCase();
  const normalizedMethod = method.toUpperCase();
  // Only an explicit draft exits before the launch/debit path in boosterPro.
  if (mode === "draft" && /^\/booster\/campaigns\/?$/.test(normalizedPath)) return false;
  return PROTECTED_ROUTES.some(
    (route) => route.method === normalizedMethod && route.path.test(normalizedPath),
  );
}

export function androidDigitalPurchaseGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const ua = req.get("user-agent");
  if (
    isStoreNativeApp(ua) &&
    isDigitalPurchaseInitiation(req.method, normalizedApiPath(req), req.body?.mode)
  ) {
    const platform = isIosNativeApp(ua) ? "iOS" : "Android";
    res.status(403).json({
      error: `Digital purchases are unavailable in the ${platform} app.`,
      code: ANDROID_DIGITAL_PURCHASE_UNAVAILABLE,
    });
    return;
  }
  next();
}
