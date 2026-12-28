import { musicEnabled } from "./musicFeature";
/**
 * Open Flexa Market native app from mobile web (music share landings, etc.).
 * Custom scheme is already registered in Expo (`scheme: flexamarket`).
 * Universal / App Links need a native rebuild — not required for this path.
 */

export const FLEXA_IOS_APP_STORE_URL =
  "https://apps.apple.com/app/id6754947270";
export const FLEXA_ANDROID_PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.flexamarket.app";
export const FLEXA_ANDROID_PACKAGE = "com.flexamarket.app";
export const FLEXA_APP_SCHEME = "flexamarket";

export type MobilePlatform = "ios" | "android" | "other";

export function detectMobilePlatform(
  ua = typeof navigator !== "undefined" ? navigator.userAgent : "",
): MobilePlatform {
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

export function musicNativeDeepLink(trackId: string | number): string {
  return `${FLEXA_APP_SCHEME}://music/play/${encodeURIComponent(String(trackId))}`;
}

/** Android Chrome Intent URL — opens app or falls through to Play Store. */
export function musicAndroidIntentUrl(trackId: string | number): string {
  const path = `music/play/${encodeURIComponent(String(trackId))}`;
  const fallback = encodeURIComponent(FLEXA_ANDROID_PLAY_STORE_URL);
  return (
    `intent://${path}#Intent;scheme=${FLEXA_APP_SCHEME};` +
    `package=${FLEXA_ANDROID_PACKAGE};S.browser_fallback_url=${fallback};end`
  );
}

export function wholesaleNativeDeepLink(productId: string | number): string {
  return `${FLEXA_APP_SCHEME}://wholesale/products/${encodeURIComponent(String(productId))}`;
}

export function wholesaleAndroidIntentUrl(productId: string | number): string {
  const path = `wholesale/products/${encodeURIComponent(String(productId))}`;
  const fallback = encodeURIComponent(FLEXA_ANDROID_PLAY_STORE_URL);
  return (
    `intent://${path}#Intent;scheme=${FLEXA_APP_SCHEME};` +
    `package=${FLEXA_ANDROID_PACKAGE};S.browser_fallback_url=${fallback};end`
  );
}

/** Canonical share URL that returns OG meta for crawlers and redirects humans. */
export function wholesaleShareUrl(productId: string | number, origin = "https://flexamarket.com"): string {
  return `${origin.replace(/\/$/, "")}/api/og/wholesale/${encodeURIComponent(String(productId))}`;
}

export function storeUrlForPlatform(platform: MobilePlatform): string | null {
  if (platform === "ios") return FLEXA_IOS_APP_STORE_URL;
  if (platform === "android") return FLEXA_ANDROID_PLAY_STORE_URL;
  return null;
}

export type OpenMusicNativeOptions = {
  /** Wait before sending the user to the store if the app did not take focus. */
  fallbackMs?: number;
  /**
   * When true (default), navigate to App Store / Play if the page is still
   * visible after fallbackMs — meaning the custom scheme likely failed.
   */
  storeFallback?: boolean;
};

/**
 * Try to open the native player for a track. On mobile, if the app is not
 * installed, send the user to the correct store after a short delay.
 * Returns a cancel function (clear timers / listeners).
 */
function openPathInNativeApp(
  openHref: { android: string; ios: string },
  opts: OpenMusicNativeOptions = {},
): () => void {
  if (typeof window === "undefined") return () => {};

  const platform = detectMobilePlatform();
  const storeFallback = opts.storeFallback !== false;
  const fallbackMs = opts.fallbackMs ?? 1600;
  const store = storeUrlForPlatform(platform);

  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    cancelled = true;
    if (timer != null) clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onHidden);
    window.removeEventListener("blur", onHidden);
  };

  const onHidden = () => {
    // App (or store Intent) took over — do not force another navigation.
    cancelled = true;
    if (timer != null) clearTimeout(timer);
  };

  const onVisibility = () => {
    if (document.hidden) onHidden();
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onHidden);
  window.addEventListener("blur", onHidden);

  if (platform === "android") {
    window.location.href = openHref.android;
  } else if (platform === "ios") {
    window.location.href = openHref.ios;
  } else {
    cleanup();
    return () => {};
  }

  if (storeFallback && store) {
    timer = setTimeout(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onHidden);
      window.removeEventListener("blur", onHidden);
      if (cancelled || document.hidden) return;
      window.location.href = store;
    }, fallbackMs);
  }

  return cleanup;
}

export function openMusicInNativeApp(
  trackId: string | number,
  opts: OpenMusicNativeOptions = {},
): () => void {
  if (!musicEnabled()) return () => {};
  return openPathInNativeApp(
    {
      android: musicAndroidIntentUrl(trackId),
      ios: musicNativeDeepLink(trackId),
    },
    opts,
  );
}

export function openWholesaleInNativeApp(
  productId: string | number,
  opts: OpenMusicNativeOptions = {},
): () => void {
  return openPathInNativeApp(
    {
      android: wholesaleAndroidIntentUrl(productId),
      ios: wholesaleNativeDeepLink(productId),
    },
    opts,
  );
}
