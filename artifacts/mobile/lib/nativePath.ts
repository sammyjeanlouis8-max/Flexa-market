// Keep the URL mapper independent of Expo and default to no grant.
let musicEnabled = () => false;
export function bindMusicAccess(read: () => boolean) { musicEnabled = read; }
/**
 * Map website / push / FlexaBot deep-link paths onto Expo Router native routes.
 * Prefer native destinations; never invent WebView shells for missing features.
 */

const EXACT: Record<string, string> = {
  "/": "/",
  "/home": "/",
  "/search": "/search",
  "/categories": "/search",
  "/cart": "/cart",
  "/saved": "/favorites",
  "/favorites": "/favorites",
  "/orders": "/orders",
  // Wallet / FM Card / transfer / cash-out / BNPL / cash agents — not offered in native apps.
  // Deep links land on Orders without showing any wallet UI.
  "/wallet": "/orders",
  "/wallet/transfer": "/orders",
  "/wallet/history": "/orders",
  "/wallet/card": "/orders",
  "/wallet/cashout": "/orders",
  "/wallet/agents": "/orders",
  "/wallet/topup": "/orders",
  "/moncash": "/orders",
  "/moncash/pay": "/orders",
  "/agents": "/orders",
  "/agents/apply": "/orders",
  "/flex-card/repay": "/orders",
  "/bnpl": "/orders",
  "/loans": "/orders",
  "/credit-score": "/orders",
  "/credit": "/orders",
  "/esim": "/settings",

  "/wholesale": "/wholesale",
  "/restaurant": "/restaurant",
  "/beauty": "/beauty",
  "/seduire": "/beauty",
  "/services": "/services",
  "/auto-parts": "/autoparts",
  "/autoparts": "/autoparts",
  "/smart-scan": "/smart-scan",
  "/inbox": "/inbox",
  "/messages": "/inbox",
  "/notifications": "/notifications",
  "/settings": "/settings",
  "/settings/identity": "/kyc",
  "/settings/addresses": "/addresses",
  "/settings/payments": "/settings/payments",
  "/settings/videos": "/my-videos",
  "/kyc": "/kyc",
  "/support": "/support",
  "/faq": "/help-center",
  "/help": "/help-center",
  "/help-center": "/help-center",
  "/subscription": "/subscription",
  "/videos": "/videos",
  "/booster": "/boost-video",
  "/boost": "/boost",
  "/sell": "/sell",
  "/admin": "/admin",
  "/music": "/music",
  "/offers": "/offers",
  "/leaderboard": "/leaderboard",
  "/driver": "/driver-dashboard",
  "/driver/dashboard": "/driver-dashboard",
  "/delivery/apply": "/driver-apply",
  "/delivery/deliveries": "/delivery/deliveries",
  "/chatbot": "/chatbot",
  "/auth/login": "/auth/login",
  "/auth/register": "/auth/register",
  "/auth/forgot-password": "/auth/forgot-password",
  "/auth/login-phone": "/auth/login-phone",
};

function stripQueryAndHash(path: string): { pathname: string; search: string } {
  const hashIdx = path.indexOf("#");
  const noHash = hashIdx >= 0 ? path.slice(0, hashIdx) : path;
  const qIdx = noHash.indexOf("?");
  if (qIdx < 0) return { pathname: noHash, search: "" };
  return { pathname: noHash.slice(0, qIdx), search: noHash.slice(qIdx) };
}

/**
 * Convert a web-style path (or absolute flexamarket URL pathname) to a native route.
 * Returns null for http(s) off-site links that should stay in the system browser.
 */
export function mapWebPathToNative(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  let input = raw.trim();
  if (!input) return null;

  if (/^https?:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      const host = u.hostname.replace(/^www\./, "");
      if (host !== "flexamarket.com" && host !== "www.flexamarket.com") {
        return null; // external — caller should Linking.openURL
      }
      input = `${u.pathname}${u.search}`;
    } catch {
      return null;
    }
  }

  if (!input.startsWith("/")) input = `/${input}`;

  const { pathname, search } = stripQueryAndHash(input);
  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (!musicEnabled() && /^\/music(?:\/|$)/i.test(normalized)) return "/";
  if (EXACT[normalized]) {
    return `${EXACT[normalized]}${search}`;
  }

  if (normalized === "/admin/live-support") {
    const thread = new URLSearchParams(search).get("thread");
    return thread && /^[1-9][0-9]*$/.test(thread) ? `/admin/support/${thread}` : "/admin";
  }

  let m: RegExpMatchArray | null;

  m = normalized.match(/^\/listings\/(\d+)(?:\/video)?$/);
  if (m) return `/listing/${m[1]}${search}`;

  m = normalized.match(/^\/listing\/(\d+)$/);
  if (m) return `/listing/${m[1]}${search}`;

  m = normalized.match(/^\/(?:messages|chat)\/([^/]+)$/);
  if (m) return `/chat/${m[1]}${search}`;

  m = normalized.match(/^\/orders\/([^/]+)$/);
  if (m) return `/orders/${m[1]}${search}`;

  m = normalized.match(/^\/(?:profile|shop)\/([^/]+)$/);
  if (m) return `/shop/${m[1]}${search}`;

  m = normalized.match(/^\/delivery\/(?:tracking|job)\/([^/]+)$/);
  if (m) return `/delivery/job/${m[1]}${search}`;

  m = normalized.match(/^\/track\/([^/]+)$/);
  if (m) return `/track/${m[1]}${search}`;

  m = normalized.match(/^\/sell\/edit\/([^/]+)$/);
  if (m) return `/sell-edit/${m[1]}${search}`;

  m = normalized.match(/^\/admin\/([^/]+)$/);
  if (m) return `/admin/${m[1]}${search}`;

  // Unknown in-app path — still attempt push so +not-found surfaces honestly
  return `${normalized}${search}`;
}
