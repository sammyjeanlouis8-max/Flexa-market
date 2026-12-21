import { musicEnabled } from "./musicFeature";
/**
 * Flexa Market intelligent hero banner selection (client helpers + types).
 * Server revalidates eligibility; this mirrors the distributed selection rules.
 */

export type MarketBannerSource = "official" | "seller";

export type MarketHeroBanner = {
  id: string;
  source: MarketBannerSource;
  imageUrl: string;
  title: string;
  subtitle: string;
  description: string;
  buttonLabel: string;
  targetUrl: string;
  countryCode: string;
  enabled: boolean;
  startsAt?: string | Date | null;
  expiresAt?: string | Date | null;
  priceLabel?: string | null;
  listingId?: number | null;
  sortOrder?: number;
};

export type SellerProductCandidate = {
  id: string;
  sellerId: string;
  title: string;
  imageUrl: string;
  countryCode: string;
  categoryId: string;
  published: boolean;
  approved: boolean;
  sellerActive: boolean;
  stockQuantity: number;
  promotionalConsent: boolean;
  imageApproved: boolean;
  imageQualityScore: number;
  imageWidth: number;
  imageHeight: number;
  updatedAt: Date | string;
  priceLabel?: string | null;
  /** Active paid Boost — homepage priority only; never invents boost status. */
  isBoosted?: boolean;
};

function baseListingEligible(
  product: SellerProductCandidate,
  country: string,
): boolean {
  return (
    String(product.countryCode || "").trim().toLowerCase() === country
    && product.published
    && product.approved
    && product.sellerActive
    && product.stockQuantity > 0
    && Boolean(product.imageUrl)
  );
}

/** AI-approved promo path (consent + quality). */
function isAiApprovedHero(product: SellerProductCandidate): boolean {
  const dimsOk =
    (product.imageWidth <= 0 && product.imageHeight <= 0)
    || (product.imageWidth >= 1000 && product.imageHeight >= 700);
  return (
    product.promotionalConsent
    && product.imageApproved
    && product.imageQualityScore >= 85
    && dimsOk
  );
}

/**
 * Eligible seller hero candidates.
 * - Active Boost listings: real posted photo/title/price (boost = paid promo).
 * - Non-boosted: require promotional consent + AI image approval.
 * Boost status is never invented — callers must pass real `isBoosted`.
 */
export function selectEligibleProducts(
  products: SellerProductCandidate[],
  countryCode: string,
): SellerProductCandidate[] {
  const country = String(countryCode || "").trim().toLowerCase();
  return products
    .filter((product) => {
      if (!baseListingEligible(product, country)) return false;
      if (product.isBoosted) return true;
      return isAiApprovedHero(product);
    })
    .sort((a, b) => {
      const boost = Number(Boolean(b.isBoosted)) - Number(Boolean(a.isBoosted));
      if (boost !== 0) return boost;
      const score = b.imageQualityScore - a.imageQualityScore;
      if (score !== 0) return score;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
}

/** Fair daily rotation salt — avoids always picking the same top AI scores. */
export function dailyRotationRank(id: string, dayKey: string): number {
  let hash = 0;
  const raw = `${dayKey}:${id}`;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function selectDiverseProducts(
  products: SellerProductCandidate[],
  limit = 4,
  dayKey = new Date().toISOString().slice(0, 10),
): SellerProductCandidate[] {
  // Boosted first, then fair daily rotation within each tier.
  const ranked = [...products].sort((a, b) => {
    const boost = Number(Boolean(b.isBoosted)) - Number(Boolean(a.isBoosted));
    if (boost !== 0) return boost;
    const ra = dailyRotationRank(a.id, dayKey);
    const rb = dailyRotationRank(b.id, dayKey);
    if (ra !== rb) return ra - rb;
    return b.imageQualityScore - a.imageQualityScore;
  });

  const selected: SellerProductCandidate[] = [];
  const sellers = new Set<string>();
  const categories = new Set<string>();

  // Pass 1: prefer boosted with seller + category diversity
  for (const product of ranked) {
    if (selected.length >= limit) break;
    if (!product.isBoosted) continue;
    if (sellers.has(product.sellerId)) continue;
    if (categories.has(product.categoryId)) continue;
    selected.push(product);
    sellers.add(product.sellerId);
    categories.add(product.categoryId);
  }

  // Pass 2: remaining boosted without repeating sellers
  for (const product of ranked) {
    if (selected.length >= limit) break;
    if (!product.isBoosted) continue;
    if (sellers.has(product.sellerId)) continue;
    selected.push(product);
    sellers.add(product.sellerId);
  }

  // Pass 3: non-boosted AI-approved fill with diversity
  for (const product of ranked) {
    if (selected.length >= limit) break;
    if (product.isBoosted) continue;
    if (sellers.has(product.sellerId)) continue;
    if (categories.has(product.categoryId)) continue;
    selected.push(product);
    sellers.add(product.sellerId);
    categories.add(product.categoryId);
  }

  for (const product of ranked) {
    if (selected.length >= limit) break;
    if (sellers.has(product.sellerId)) continue;
    selected.push(product);
    sellers.add(product.sellerId);
  }

  return selected;
}

export function buildHomepageBanners(
  officialBanners: MarketHeroBanner[],
  products: SellerProductCandidate[],
  countryCode: string,
  t: (key: string, options?: { defaultValue?: string }) => string,
  productUrl: (id: string) => string,
): MarketHeroBanner[] {
  const now = Date.now();
  const country = String(countryCode || "").trim();

  const official = officialBanners
    .filter(
      (banner) =>
        banner.source === "official"
        && (musicEnabled() || !/\/music\b|Flexa Music/i.test([banner.targetUrl, banner.title].join(" ")))
        && banner.enabled
        && String(banner.countryCode || "").trim().toLowerCase()
          === country.toLowerCase()
        && (!banner.startsAt || new Date(banner.startsAt).getTime() <= now)
        && (!banner.expiresAt || new Date(banner.expiresAt).getTime() > now),
    )
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  const eligible = selectEligibleProducts(products, country);
  // Prefer more seller product slides when boosted inventory exists (still ≤10 total).
  const boostedCount = eligible.filter((p) => p.isBoosted).length;
  const sellerLimit = boostedCount >= 3 ? 6 : 4;
  const selected = selectDiverseProducts(eligible, sellerLimit);

  const sellerBanners: MarketHeroBanner[] = selected.map((product) => ({
    id: `product-${product.id}`,
    source: "seller",
    imageUrl: product.imageUrl,
    title: product.title,
    // Boosted product slides: real title + verified price only (no fake promo copy).
    subtitle: product.isBoosted
      ? ""
      : t("home.heroDiscoverMore", { defaultValue: "Discover more" }),
    description: product.isBoosted
      ? ""
      : t("home.heroAvailableOnFlexa", {
          defaultValue: "Available on Flexa Market from a verified seller.",
        }),
    buttonLabel: t("home.shopNow", { defaultValue: "Shop Now" }),
    targetUrl: productUrl(product.id),
    countryCode: country,
    enabled: true,
    priceLabel: product.priceLabel ?? null,
    listingId: Number(product.id) || null,
  }));

  // When many boosted sellers are available, give product slides more slots.
  const officialCap = sellerBanners.length >= 5 ? 4 : 6;
  const officialQueue = official.slice(0, officialCap);
  const sellerQueue = [...sellerBanners];
  const result: MarketHeroBanner[] = [];

  // Prefer leading with a boosted seller product when available.
  if (sellerQueue.length && selected.some((p) => p.isBoosted)) {
    const firstSeller = sellerQueue.shift();
    if (firstSeller) result.push(firstSeller);
  }

  while (result.length < 10 && (officialQueue.length || sellerQueue.length)) {
    const first = officialQueue.shift();
    if (first) result.push(first);
    const second = sellerQueue.shift();
    if (second && result.length < 10) result.push(second);
  }

  for (const banner of official) {
    if (result.length >= 10) break;
    if (!result.some((item) => item.id === banner.id)) result.push(banner);
  }

  return result.slice(0, 10);
}

const BROKEN_HERO_IMAGES: Record<string, string> = {
  "photo-1556911220-bff31c812dce":
    "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1600&h=900&q=80",
  "photo-1556742049-0cfed4f7a7d8":
    "https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=1600&h=900&q=80",
  "photo-1556741533-f6acd64748f4":
    "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1600&h=900&q=80",
};

/** Replace hero image URLs that no longer load. */
export function repairHeroImageUrl(url: string): string {
  const match = Object.entries(BROKEN_HERO_IMAGES).find(([id]) => url.includes(id));
  return match ? match[1] : url;
}

/** Official Flexa Market fallback creatives when DB has none for a country. */
export function getOfficialFallbackBanners(
  countryCode: string,
  t: (key: string, options?: { defaultValue?: string }) => string,
): MarketHeroBanner[] {
  const country = countryCode || "Haiti";
  const shop = t("home.shopNow", { defaultValue: "Shop Now" });
  const base: Array<Omit<MarketHeroBanner, "countryCode" | "enabled" | "buttonLabel">> = [
    {
      id: "official-tech",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1498049794561-7780e7231661?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroTechTitle", { defaultValue: "Tech Deals" }),
      subtitle: t("home.heroTechSubtitle", { defaultValue: "& More" }),
      description: t("home.heroTechBody", {
        defaultValue: "Electronics, phones, laptops and accessories from trusted sellers.",
      }),
      targetUrl: "/search?category=electronics",
      sortOrder: 1,
    },
    {
      id: "official-fashion",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1445205170230-053b83016050?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroFashionTitle", { defaultValue: "Fashion" }),
      subtitle: t("home.heroFashionSubtitle", { defaultValue: "Fresh Styles" }),
      description: t("home.heroFashionBody", {
        defaultValue: "Clothes, shoes and accessories for every day.",
      }),
      targetUrl: "/search?category=fashion",
      sortOrder: 2,
    },
    {
      id: "official-home",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroHomeTitle", { defaultValue: "Home & Kitchen" }),
      subtitle: t("home.heroHomeSubtitle", { defaultValue: "Everyday Essentials" }),
      description: t("home.heroHomeBody", {
        defaultValue: "Appliances and home goods from verified marketplace sellers.",
      }),
      targetUrl: "/search?category=home",
      sortOrder: 3,
    },
    {
      id: "official-deals",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroDealsTitle", { defaultValue: "Today's Picks" }),
      subtitle: t("home.heroDealsSubtitle", { defaultValue: "Shop Local" }),
      description: t("home.heroDealsBody", {
        defaultValue: "Browse real listings near you on Flexa Market.",
      }),
      targetUrl: "/search",
      sortOrder: 4,
    },
    {
      id: "official-sell",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroSellTitle", { defaultValue: "Sell on Flexa" }),
      subtitle: t("home.heroSellSubtitle", { defaultValue: "Reach Buyers" }),
      description: t("home.heroSellBody", {
        defaultValue: "List your products and grow with Flexa Market.",
      }),
      targetUrl: "/sell",
      sortOrder: 5,
    },
    {
      id: "official-modules",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroModulesTitle", { defaultValue: "More on Flexa" }),
      subtitle: t("home.heroModulesSubtitle", { defaultValue: "Modules" }),
      description: !musicEnabled() ? "Restaurant, Wholesale, Beauty, Services, Auto Parts." : t("home.heroModulesBody", {
        defaultValue: "Restaurant, Wholesale, Beauty, Services, Auto Parts.",
      }),
      targetUrl: "/restaurant",
      sortOrder: 6,
    },
    {
      id: "official-beauty",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroBeautyTitle", { defaultValue: "Séduire Beauty" }),
      subtitle: t("home.heroBeautySubtitle", { defaultValue: "Look Your Best" }),
      description: t("home.heroBeautyBody", {
        defaultValue: "Beauty products and essentials from verified Flexa sellers.",
      }),
      targetUrl: "/beauty",
      sortOrder: 7,
    },
    {
      id: "official-services",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroServicesTitle", { defaultValue: "Flexa Services" }),
      subtitle: t("home.heroServicesSubtitle", { defaultValue: "Book Local Pros" }),
      description: t("home.heroServicesBody", {
        defaultValue: "Find trusted local services across your country.",
      }),
      targetUrl: "/services",
      sortOrder: 8,
    },
    {
      id: "official-autoparts",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroAutopartsTitle", { defaultValue: "Auto Parts" }),
      subtitle: t("home.heroAutopartsSubtitle", { defaultValue: "Fit & Drive" }),
      description: t("home.heroAutopartsBody", {
        defaultValue: "Browse auto parts from authorized marketplace sellers.",
      }),
      targetUrl: "/autoparts",
      sortOrder: 9,
    },
    {
      id: "official-restaurant",
      source: "official",
      imageUrl: "/restaurant/categories/restaurants.webp",
      title: t("restaurant.title", { defaultValue: "Flexa Restaurant" }),
      subtitle: t("restaurant.catRestaurants", { defaultValue: "Restaurants" }),
      description: t("home.heroRestaurantBody", { defaultValue: "Explore restaurant menus near you." }),
      targetUrl: "/restaurant",
      sortOrder: 10,
    },
    {
      id: "official-music",
      source: "official",
      imageUrl:
        "https://images.unsplash.com/photo-1511379938547-c1f69419868d?auto=format&fit=crop&w=1600&h=900&q=80",
      title: t("home.heroMusicTitle", { defaultValue: "Flexa Music" }),
      subtitle: t("home.heroMusicSubtitle", { defaultValue: "Listen & Discover" }),
      description: t("home.heroMusicBody", {
        defaultValue: "Discover tracks and artists on Flexa Music.",
      }),
      targetUrl: "/music",
      sortOrder: 10,
    },
  ];

  const excluded = musicEnabled() ? "official-restaurant" : "official-music";
  return base.filter(b => b.id !== excluded).map((b) => ({
    ...b,
    countryCode: country,
    enabled: true,
    buttonLabel: shop,
  }));
}
