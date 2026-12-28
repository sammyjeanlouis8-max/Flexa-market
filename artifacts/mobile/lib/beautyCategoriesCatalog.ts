/**
 * Canonical Séduire Beauty marketplace categories (12 primary).
 * Keep in sync with api-server + marketplace catalogs.
 */

export type BeautyPrimaryCategoryDef = {
  slug: string;
  labelKey: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
  /** Feather / emoji-friendly glyph for the label pill */
  glyph: string;
  mobileDelivery?: boolean;
};

export const BEAUTY_PRIMARY_CATEGORIES: BeautyPrimaryCategoryDef[] = [
  {
    slug: "beauty-studio",
    labelKey: "beauty_catBeautyStudio",
    href: "/beauty/c/beauty-studio",
    photo:
      "https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "✂",
  },
  {
    slug: "barbershop",
    labelKey: "beauty_catBarbershop",
    href: "/beauty/c/barbershop",
    photo:
      "https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "💈",
  },
  {
    slug: "nail-studio",
    labelKey: "beauty_catNailStudio",
    href: "/beauty/c/nail-studio",
    photo:
      "https://images.unsplash.com/photo-1604654894610-df63bc536371?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "💅",
  },
  {
    slug: "makeup-studio",
    labelKey: "beauty_catMakeupStudio",
    href: "/beauty/c/makeup-studio",
    photo:
      "https://images.unsplash.com/photo-1487412947147-5cebf100ffc2?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "💄",
  },
  {
    slug: "braids-locs",
    labelKey: "beauty_catBraidsLocs",
    href: "/beauty/c/braids-locs",
    photo:
      "https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "🪢",
  },
  {
    slug: "spa-massage",
    labelKey: "beauty_catSpaMassage",
    href: "/beauty/c/spa-massage",
    photo:
      "https://images.unsplash.com/photo-1544161515-4ab6ce6db874?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: true,
    glyph: "🪨",
  },
  {
    slug: "lashes-brows",
    labelKey: "beauty_catLashesBrows",
    href: "/beauty/c/lashes-brows",
    photo:
      "https://images.unsplash.com/photo-1583001931096-959e9a1a6223?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "👁",
  },
  {
    slug: "skin-care",
    labelKey: "beauty_catSkinCare",
    href: "/beauty/c/skin-care",
    photo:
      "https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "✨",
  },
  {
    slug: "wigs-extensions",
    labelKey: "beauty_catWigsExtensions",
    href: "/beauty/c/wigs-extensions",
    photo:
      "https://images.unsplash.com/photo-1522336572468-97b06e8ef143?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "💇",
  },
  {
    slug: "bridal-beauty",
    labelKey: "beauty_catBridalBeauty",
    href: "/beauty/c/bridal-beauty",
    photo:
      "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "👰",
  },
  {
    slug: "waxing-studio",
    labelKey: "beauty_catWaxingStudio",
    href: "/beauty/c/waxing-studio",
    photo:
      "https://images.unsplash.com/photo-1516975080664-ed2fc6a32937?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "🕯",
  },
  {
    slug: "mobile-beauty",
    labelKey: "beauty_catMobileBeauty",
    href: "/beauty/c/mobile-beauty",
    photo:
      "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=900&q=80",
    featuredOnHome: false,
    glyph: "🚗",
    mobileDelivery: true,
  },
];

export const BEAUTY_HOME_CATEGORIES = BEAUTY_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

/** English fallbacks when i18n keys are missing (prevents blank-looking tiles). */
export const BEAUTY_CATEGORY_LABELS: Record<string, string> = {
  beauty_catBeautyStudio: "Beauty Studio",
  beauty_catBarbershop: "Barbershop",
  beauty_catNailStudio: "Nail Studio",
  beauty_catMakeupStudio: "Makeup Studio",
  beauty_catBraidsLocs: "Braids & Locs",
  beauty_catSpaMassage: "Spa & Massage",
  beauty_catLashesBrows: "Lashes & Brows",
  beauty_catSkinCare: "Skin Care",
  beauty_catWigsExtensions: "Wigs & Extensions",
  beauty_catBridalBeauty: "Bridal Beauty",
  beauty_catWaxingStudio: "Waxing Studio",
  beauty_catMobileBeauty: "Mobile Beauty",
  beauty_catHairStyling: "Hair Styling",
  beauty_catBraids: "Braids",
  beauty_catNails: "Nails",
  beauty_catPedicure: "Pedicure",
  beauty_catMakeup: "Makeup",
  beauty_catEyelashes: "Eyelashes",
  beauty_catEyebrows: "Eyebrows",
  beauty_catFacial: "Facial Treatments",
  beauty_catMassage: "Massage",
};

/**
 * Hub display tiles — existing primary slugs + curated service slugs (no new IDs).
 * Service tiles deep-link into primary discover filtered by category slug.
 */
export type BeautyHubTile = {
  slug: string;
  labelKey: string;
  href: string;
  photo: string;
  glyph: string;
};

const PHOTO = {
  studio: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "beauty-studio")!.photo,
  barber: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "barbershop")!.photo,
  nails: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "nail-studio")!.photo,
  makeup: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "makeup-studio")!.photo,
  braids: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "braids-locs")!.photo,
  spa: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "spa-massage")!.photo,
  lashes: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "lashes-brows")!.photo,
  skin: BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === "skin-care")!.photo,
};

export const BEAUTY_HUB_DISPLAY_CATEGORIES: BeautyHubTile[] = [
  { slug: "barbershop", labelKey: "beauty_catBarbershop", href: "/beauty/c/barbershop", photo: PHOTO.barber, glyph: "💈" },
  { slug: "hair_styling", labelKey: "beauty_catHairStyling", href: "/beauty/c/beauty-studio", photo: PHOTO.studio, glyph: "💇" },
  { slug: "braids", labelKey: "beauty_catBraids", href: "/beauty/c/braids-locs", photo: PHOTO.braids, glyph: "🪢" },
  { slug: "nail-studio", labelKey: "beauty_catNails", href: "/beauty/c/nail-studio", photo: PHOTO.nails, glyph: "💅" },
  { slug: "pedicure", labelKey: "beauty_catPedicure", href: "/beauty/c/nail-studio", photo: PHOTO.nails, glyph: "🦶" },
  { slug: "makeup", labelKey: "beauty_catMakeup", href: "/beauty/c/makeup-studio", photo: PHOTO.makeup, glyph: "💄" },
  { slug: "eyelashes", labelKey: "beauty_catEyelashes", href: "/beauty/c/lashes-brows", photo: PHOTO.lashes, glyph: "👁" },
  { slug: "eyebrows", labelKey: "beauty_catEyebrows", href: "/beauty/c/lashes-brows", photo: PHOTO.lashes, glyph: "✨" },
  { slug: "skin-care", labelKey: "beauty_catSkinCare", href: "/beauty/c/skin-care", photo: PHOTO.skin, glyph: "🧖" },
  { slug: "facial_treatments", labelKey: "beauty_catFacial", href: "/beauty/c/skin-care", photo: PHOTO.skin, glyph: "🌿" },
  { slug: "spa-massage", labelKey: "beauty_catMassage", href: "/beauty/c/spa-massage", photo: PHOTO.spa, glyph: "🪨" },
  { slug: "beauty-studio", labelKey: "beauty_catBeautyStudio", href: "/beauty/c/beauty-studio", photo: PHOTO.studio, glyph: "✂" },
];

export function beautyCategoryBySlug(slug: string): BeautyPrimaryCategoryDef | undefined {
  return BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}

/** Public business-type ids used on the Séduire Beauty onboarding form. */
export type BeautyOnboardingBusinessType = "beauty_studio" | "barbershop" | "independent_beauty";

/**
 * Default establishment type when registering from a category discover screen.
 * Barbershop stays barbershop; every other service category defaults to salon.
 */
export function beautyDefaultBusinessTypeForCategory(slug: string): BeautyOnboardingBusinessType {
  if (slug === "barbershop") return "barbershop";
  return "beauty_studio";
}

/**
 * Types still offered when the user already opened Add from a category.
 * Barbershop is fixed; other categories allow salon vs independent only.
 */
export function beautyBusinessTypesForLockedCategory(slug: string): BeautyOnboardingBusinessType[] {
  if (slug === "barbershop") return ["barbershop"];
  return ["beauty_studio", "independent_beauty"];
}

/** True when onboarding should lock category from a discover deep-link. */
export function isBeautyOnboardingCategoryLock(slug: string): boolean {
  const cat = beautyCategoryBySlug(slug);
  return Boolean(cat && !cat.mobileDelivery);
}
