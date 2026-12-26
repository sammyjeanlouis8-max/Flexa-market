export const DIGITAL_MARKET_GREEN = "#16A34A";
export const DIGITAL_MARKET_GREEN_DEEP = "#15803D";

export type DigitalMarketListing = {
  id: number;
  sellerId?: number;
  sellerName?: string | null;
  sellerAvatar?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  subcategory?: string | null;
  keywords?: string[] | null;
  coverImage?: string | null;
  gallery?: string[] | null;
  country?: string | null;
  startingPriceCents?: number | null;
  startingCurrency?: string | null;
  avgRating?: number;
  reviewCount?: number;
  sellerLevel?: string | null;
  sellerCompletedOrders?: number;
};

export type DigitalHubCategory = {
  id: string;
  slug: string | null;
  query: string | null;
  labelKey: string;
  fallback: string;
  icon: "home" | "code" | "pen" | "share" | "megaphone";
};

export const DIGITAL_HUB_CATEGORIES: DigitalHubCategory[] = [
  { id: "all", slug: null, query: null, labelKey: "services.hubAll", fallback: "Tous", icon: "home" },
  { id: "web", slug: "website-development", query: "web", labelKey: "services.hubWebApp", fallback: "Web & App", icon: "code" },
  { id: "design", slug: "graphic-design", query: "design", labelKey: "services.hubDesign", fallback: "Design", icon: "pen" },
  { id: "logo", slug: "logo-design", query: "logo", labelKey: "services.hubLogo", fallback: "Logo", icon: "share" },
  { id: "marketing", slug: "digital-marketing", query: "marketing", labelKey: "services.hubMarketing", fallback: "Marketing", icon: "megaphone" },
];

export function formatMarketPrice(
  cents: number | null | undefined,
  currency: string | null | undefined,
  locale: string,
) {
  const amount = Number(cents);
  const code = String(currency || "USD").toUpperCase();
  if (!Number.isFinite(amount) || amount <= 0 || !/^[A-Z]{3}$/.test(code)) return null;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      maximumFractionDigits: amount % 100 === 0 ? 0 : 2,
    }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(amount % 100 === 0 ? 0 : 2)} ${code}`;
  }
}

export function listingIsVerified(listing: {
  sellerLevel?: string | null;
  sellerCompletedOrders?: number | null;
}) {
  const orders = Number(listing.sellerCompletedOrders) || 0;
  const level = String(listing.sellerLevel || "");
  return orders > 0 && !/new/i.test(level);
}

export function listingTags(listing: {
  category?: string | null;
  subcategory?: string | null;
  keywords?: string[] | null;
  title?: string | null;
  description?: string | null;
}) {
  const tags: string[] = [];
  const push = (value: string | null | undefined) => {
    const text = String(value || "").trim();
    if (!text) return;
    if (tags.some((tag) => tag.toLowerCase() === text.toLowerCase())) return;
    tags.push(text);
  };
  for (const keyword of listing.keywords || []) push(keyword);
  push(listing.subcategory);
  push(listing.category);
  const haystack = `${listing.title || ""} ${listing.description || ""} ${listing.category || ""}`.toLowerCase();
  if (/site|website|web\b/.test(haystack)) push("Website");
  if (/mobile|application|app\b|ios|android/.test(haystack)) push("Mobile App");
  if (/e-?commerce|boutique|marketplace/.test(haystack)) push("E-commerce");
  return tags.slice(0, 4);
}

export function relativeReviewDate(iso: string | undefined, locale: string) {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diffMs = Date.now() - then;
  const minutes = Math.round(diffMs / 60000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (Math.abs(minutes) < 60) return rtf.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 48) return rtf.format(-hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 45) return rtf.format(-days, "day");
  const months = Math.round(days / 30);
  if (Math.abs(months) < 18) return rtf.format(-months, "month");
  return rtf.format(-Math.round(days / 365), "year");
}

const FAV_KEY = "flexa_services_gigs_fav_v1_web";

export function readGigFavorites(): Record<number, boolean> {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    const next: Record<number, boolean> = {};
    for (const [key, value] of Object.entries(parsed || {})) {
      const id = Number(key);
      if (Number.isFinite(id) && value) next[id] = true;
    }
    return next;
  } catch {
    return {};
  }
}

export function writeGigFavorites(next: Record<number, boolean>) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
}
