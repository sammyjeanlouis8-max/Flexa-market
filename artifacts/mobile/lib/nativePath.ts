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
  // Web pages whose native screen has another path.
  "/login": "/auth/login",
  "/auth/suspended": "/support",
  "/contact": "/support",
  "/report-abuse": "/support",
  "/checkout/success": "/orders",
  "/settings/stripe-return": "/settings/payments",
  "/settings/stripe-refresh": "/settings/payments",
  "/settings/preferences": "/settings",
  "/settings/country-region": "/settings",
  "/settings/analytics": "/analytics",
  "/bouillon": "/my-drafts",
  "/brouillon": "/my-drafts",
  "/videos/favorites": "/videos",
  "/booster/create": "/boost-video",
  "/booster/media": "/boost-video",
  "/booster/audiences": "/boost-video",
  "/booster/help": "/help-center",
  "/booster/analytics": "/boost-analytics",
  "/my-boosts-classic": "/my-boosts",
  "/driver/status": "/driver-apply",
  "/driver-selfie": "/driver-apply",
  "/delivery/suspended": "/support",
  "/autoparts/register/status": "/autoparts/status",
  "/autoparts/merchant/inventory": "/autoparts/inventory",
  "/autoparts/merchant/add-product": "/autoparts/add-product",
  "/autoparts/merchant/requests": "/autoparts/seller-requests",
  "/auth/set-new-password": "/settings/security",
  "/agent": "/orders",
  "/wholesale/admin/commerce": "/wholesale/admin",
  "/wholesale/seller/quotations": "/wholesale/seller/inquiries",
};

/** Web legal pages live at the root; the app shows them all in /legal/[slug]. */
const LEGAL = /^\/(terms|terms-of-service|privacy|privacy-policy|eula|dmca|cookies|refund-policy|shipping-policy|seller-policy|content-policy|community-guidelines|prohibited-items|intellectual-property|data-deletion|safety|trust-center|accessibility|about)$/;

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

  m = normalized.match(LEGAL);
  if (m) return `/legal/${m[1]}${search}`;

  m = normalized.match(/^\/categories\/([^/]+)$/);
  if (m) return `/search?category=${encodeURIComponent(m[1])}`;

  m = normalized.match(/^\/notifications\/[^/]+$/);
  if (m) return "/notifications";

  m = normalized.match(/^\/orders\/([^/]+)\/(?:label|delivered)$/);
  if (m) return `/orders/${m[1]}`;

  m = normalized.match(/^\/boost-analytics\/([^/]+)$/);
  if (m) return `/boost-analytics?boostId=${m[1]}`;

  m = normalized.match(/^\/boost\/([^/]+)$/);
  if (m) return "/boost";

  m = normalized.match(/^\/videos\/profile\/([^/]+)$/);
  if (m) return `/shop/${m[1]}`;

  m = normalized.match(/^\/restaurant\/([^/]+)\/dish\/([^/]+)$/);
  if (m) return `/restaurant/dish/${m[2]}?restaurantId=${m[1]}`;

  m = normalized.match(/^\/(beauty|services)\/book\/([^/]+)$/);
  if (m) return `/${m[1]}/book?businessId=${m[2]}`;

  if (/^\/beauty\/booking\/[^/]+$/.test(normalized)) return "/beauty/my-appointments";
  if (/^\/services\/bookings?\/[^/]+$/.test(normalized)) return "/services/my-bookings";
  m = normalized.match(/^\/services\/bookings\/([^/]+)\/pins$/);
  if (m) return `/services/pins?bookingId=${m[1]}`;

  m = normalized.match(/^\/(beauty|services)\/center\/([^/]+)(?:\/(services|staff|calendar|portfolio|revenue|reviews|settings|quotes))?$/);
  if (m) {
    const section = m[3] && !(m[1] === "beauty" && m[3] === "quotes") ? `-${m[3]}` : "";
    return `/${m[1]}/center${section}?businessId=${m[2]}`;
  }

  if (/^\/beauty\/pro\/[^/]+$/.test(normalized)) return "/beauty/discover";
  if (/^\/services\/(?:pro|service)\/[^/]+$/.test(normalized)) return "/services/discover";

  m = normalized.match(/^\/autoparts\/orders\/([^/]+)$/);
  if (m) return `/autoparts/order/${m[1]}${search}`;
  m = normalized.match(/^\/autoparts\/store\/([^/]+)$/);
  if (m) return `/autoparts/${m[1]}${search}`;
  if (/^\/autoparts\/merchant(?:\/|$)/.test(normalized)) return "/autoparts/center";

  // Unknown in-app path — still attempt push so +not-found surfaces honestly
  return `${normalized}${search}`;
}
