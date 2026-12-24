/**
 * Flexa Auto Parts category tiles — unique professional automotive imagery.
 * Photos are Unsplash (license: free commercial use). Never invent stores/products.
 */

export type AutopartsCategoryVisual = {
  slug: string;
  /** Home-grid display order; lower first. null = not in home popular grid. */
  homeOrder: number | null;
  /** English fallback label when API/i18n missing */
  labelEn: string;
  photo: string;
};

const u = (id: string, w = 600) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

/** One distinct image per canonical taxonomy slug (matches API catalog). */
export const AUTOPARTS_CATEGORY_VISUALS: AutopartsCategoryVisual[] = [
  { slug: "braking", homeOrder: 1, labelEn: "Brakes", photo: u("photo-1486262715619-67b85e0b08d3") },
  { slug: "suspension", homeOrder: 2, labelEn: "Suspension", photo: u("photo-1619642751034-765dfdf7c58e") },
  { slug: "batteries", homeOrder: 3, labelEn: "Batteries", photo: u("photo-1625047509168-a7026f36de04") },
  { slug: "lubricants", homeOrder: 4, labelEn: "Lubricants", photo: u("photo-1617531653332-bd46c24f2068") },
  { slug: "tires", homeOrder: 5, labelEn: "Tires & Wheels", photo: u("photo-1558618666-fcd25c85cd64") },
  { slug: "filters", homeOrder: 6, labelEn: "Filters", photo: u("photo-1487754180451-c456f719a1fc") },
  { slug: "lighting", homeOrder: 7, labelEn: "Lighting", photo: u("photo-1492144534655-ae79c964c9d7") },
  { slug: "electrical", homeOrder: 8, labelEn: "Electrical", photo: u("photo-1621905252507-b35492cc74b4") },
  { slug: "engine", homeOrder: 9, labelEn: "Engine Parts", photo: u("photo-1503376780353-7e6692767b70") },
  { slug: "accessories", homeOrder: 10, labelEn: "Accessories", photo: u("photo-1511919884226-fd3cad34687c") },
  { slug: "body", homeOrder: null, labelEn: "Body", photo: u("photo-1494976388531-d1058494cdd8") },
  { slug: "interior", homeOrder: null, labelEn: "Interior", photo: u("photo-1449965408869-eaa3f722e40d") },
  { slug: "tools", homeOrder: null, labelEn: "Tools", photo: u("photo-1504148455328-c376907d081c") },
  { slug: "cooling", homeOrder: null, labelEn: "Cooling", photo: u("photo-1609521263047-f8f205293f24") },
  { slug: "transmission", homeOrder: null, labelEn: "Transmission", photo: u("photo-1617788138017-80ad40651399") },
  { slug: "exhaust", homeOrder: null, labelEn: "Exhaust", photo: u("photo-1552519507-da3b142c6e3d") },
  { slug: "steering", homeOrder: null, labelEn: "Steering", photo: u("photo-1542362567-b07e54358753") },
  { slug: "fuel", homeOrder: null, labelEn: "Fuel", photo: u("photo-1593941707874-ef25b8b4a92b") },
  { slug: "wipers", homeOrder: null, labelEn: "Wipers", photo: u("photo-1601362840469-51e4d8d58785") },
  { slug: "other", homeOrder: null, labelEn: "Other", photo: u("photo-1568605117036-5fe5e7bab0b7") },
];

/** Resolve a unique photo for a category slug (never reuse an unrelated tile). */
export function photoForAutopartsCategory(slug: string): string {
  const hit = AUTOPARTS_CATEGORY_VISUALS.find((c) => c.slug === slug);
  if (hit) return hit.photo;
  return u("photo-1486262715619-67b85e0b08d3", 400);
}

export function labelForAutopartsCategory(slug: string): string {
  return AUTOPARTS_CATEGORY_VISUALS.find((c) => c.slug === slug)?.labelEn ?? slug;
}

export const AUTOPARTS_HOME_CATEGORY_SLUGS = AUTOPARTS_CATEGORY_VISUALS.filter(
  (c) => c.homeOrder != null,
)
  .sort((a, b) => (a.homeOrder ?? 99) - (b.homeOrder ?? 99))
  .map((c) => c.slug);

/** Promotional banner slides — automotive product photography only. */
export const AUTOPARTS_BANNER_SLIDES = [
  {
    id: "parts-hero",
    image: u("photo-1486262715619-67b85e0b08d3", 1200),
    headlineKey: "autoparts_bannerHeadline",
    headlineFallback: "Find the Right Part for Your Vehicle",
    highlightFallback: "Your Vehicle",
    bodyKey: "autoparts_bannerBody",
    bodyFallback: "Quality auto parts, top brands and trusted sellers.",
    ctaKey: "autoparts_exploreParts",
    ctaFallback: "Explore Parts",
  },
  {
    id: "brakes",
    image: u("photo-1619642751034-765dfdf7c58e", 1200),
    headlineKey: "autoparts_bannerHeadlineBrakes",
    headlineFallback: "Stopping Power You Can Trust",
    highlightFallback: "Trust",
    bodyKey: "autoparts_bannerBodyBrakes",
    bodyFallback: "Brake discs, pads, and calipers from verified sellers.",
    ctaKey: "autoparts_exploreParts",
    ctaFallback: "Explore Parts",
  },
  {
    id: "batteries",
    image: u("photo-1625047509168-a7026f36de04", 1200),
    headlineKey: "autoparts_bannerHeadlineBatt",
    headlineFallback: "Reliable Power for Every Start",
    highlightFallback: "Power",
    bodyKey: "autoparts_bannerBodyBatt",
    bodyFallback: "Automotive batteries and charging essentials.",
    ctaKey: "autoparts_exploreParts",
    ctaFallback: "Explore Parts",
  },
  {
    id: "oils",
    image: u("photo-1617531653332-bd46c24f2068", 1200),
    headlineKey: "autoparts_bannerHeadlineOil",
    headlineFallback: "Oils, Filters & Fluids",
    highlightFallback: "Fluids",
    bodyKey: "autoparts_bannerBodyOil",
    bodyFallback: "Keep engines clean with lubricants and filters.",
    ctaKey: "autoparts_exploreParts",
    ctaFallback: "Explore Parts",
  },
] as const;

export const AUTOPARTS_VEHICLE_IMAGE =
  "https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?auto=format&fit=crop&w=800&q=80";

/** Bundled licensed assets work even on slow or unavailable connections. */
const LOCAL_CATEGORY_IMAGES: Record<string, number> = {
  braking: require("../assets/autoparts/categories/braking.jpg"),
  suspension: require("../assets/autoparts/categories/suspension.jpg"),
  batteries: require("../assets/autoparts/categories/batteries.jpg"),
  lubricants: require("../assets/autoparts/categories/lubricants.jpg"),
  tires: require("../assets/autoparts/categories/tires.jpg"),
  filters: require("../assets/autoparts/categories/filters.jpg"),
  lighting: require("../assets/autoparts/categories/lighting.jpg"),
  electrical: require("../assets/autoparts/categories/electrical.jpg"),
  engine: require("../assets/autoparts/categories/engine.jpg"),
  accessories: require("../assets/autoparts/categories/accessories.jpg"),
  body: require("../assets/autoparts/categories/body.jpg"),
  interior: require("../assets/autoparts/categories/interior.jpg"),
  tools: require("../assets/autoparts/categories/tools.jpg"),
  cooling: require("../assets/autoparts/categories/cooling.jpg"),
  transmission: require("../assets/autoparts/categories/transmission.jpg"),
  exhaust: require("../assets/autoparts/categories/exhaust.jpg"),
  steering: require("../assets/autoparts/categories/steering.jpg"),
  fuel: require("../assets/autoparts/categories/fuel.jpg"),
  wipers: require("../assets/autoparts/categories/wipers.jpg"),
  other: require("../assets/autoparts/categories/other.jpg"),
};
export const localAutopartsCategoryImage = (slug: string) => LOCAL_CATEGORY_IMAGES[slug] ?? LOCAL_CATEGORY_IMAGES.other;
export const LOCAL_AUTOPARTS_VEHICLE = require("../assets/autoparts/hero/vehicle.jpg");
