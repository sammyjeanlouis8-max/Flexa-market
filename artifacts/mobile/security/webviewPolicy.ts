export const ANDROID_UA_SUFFIX = "FlexaMarketAndroid/1.0";
export const IOS_UA_SUFFIX = "FlexaMarketiOS/1.0";

export type WebRoute = "flexa" | "stripe" | "external" | "blocked";

const QA_HOST = process.env.EXPO_PUBLIC_DEVICE_QA === "1" ? process.env.EXPO_PUBLIC_DOMAIN : undefined;
const FLEXA_HOST = QA_HOST || "flexamarket.com";
/** Digicel MonCash hosts — never load in store binaries (Apple 3.1.1 / Play Payments). */
const MONCASH_HOSTS = new Set([
  "button.digicelgroup.com",
  "moncashbutton.digicelgroup.com",
]);

export function isTrustedFlexaUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === FLEXA_HOST || (!QA_HOST && parsed.hostname.endsWith(`.${FLEXA_HOST}`)))
    );
  } catch {
    return false;
  }
}

export function isTrustedStripeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "stripe.com" ||
        parsed.hostname.endsWith(".stripe.com") ||
        parsed.hostname === "stripe.network" ||
        parsed.hostname.endsWith(".stripe.network"))
    );
  } catch {
    return false;
  }
}

/** Detect MonCash hosts so callers can block them (not trust them). */
export function isMonCashHostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && MONCASH_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** @deprecated Use isMonCashHostUrl — MonCash is never trusted in store apps. */
export function isTrustedMonCashUrl(url: string): boolean {
  return isMonCashHostUrl(url);
}

export function classifyWebUrl(url: string): WebRoute {
  if (isTrustedFlexaUrl(url)) return "flexa";
  if (QA_HOST) return "blocked";
  if (isTrustedStripeUrl(url)) return "stripe";
  // MonCash / Digicel wallet checkout is blocked in native store WebViews.
  if (isMonCashHostUrl(url)) return "blocked";
  try {
    const { protocol } = new URL(url);
    if (protocol === "tel:" || protocol === "mailto:") return "external";
  } catch {
    // Invalid and relative URLs must never escape into a browser or WebView.
  }
  return "blocked";
}

export function platformBridgeScript(platform: string, backgroundUploadsSupported = false): string {
  const value = platform === "android" ? "android" : "ios";
  const uploadCapability = backgroundUploadsSupported
    ? "window.__flexaBackgroundUploadsV1=true;"
    : "";
  return `(function(){try{if(location.protocol==="https:"&&(location.hostname===${JSON.stringify(FLEXA_HOST)}||(!${JSON.stringify(!!QA_HOST)}&&location.hostname.endsWith(${JSON.stringify("." + FLEXA_HOST)})))){window.__flexaPlatform=${JSON.stringify(value)};${uploadCapability}}}catch(e){}})();true;`;
}
/** Only the authenticated Flexa quote path may become a native payment route. */
export function nativeDigitalDevisPath(url: string): string | null {
  if (!isTrustedFlexaUrl(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.pathname !== "/services/digital/devis-pay" || parsed.searchParams.get("preview") === "1") return null;
    const id = parsed.searchParams.get("id") || "";
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0 || Number(id) > 2147483647) return null;
    return `/services/digital/devis-pay?id=${Number(id)}`;
  } catch { return null; }
}
