/**
 * Canonical Séduire Beauty marketplace categories (12 primary).
 * Keep in sync with api-server/src/lib/beautyCategoriesCatalog.ts
 */

export type BeautyPrimaryCategoryDef = {
  slug: string;
  id: string;
  labelKey: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
  icon: string;
  mobileDelivery?: boolean;
};

export const BEAUTY_PRIMARY_CATEGORIES: BeautyPrimaryCategoryDef[] = [
  {
    slug: "beauty-studio",
    id: "beauty_studio",
    labelKey: "beauty.catBeautyStudio",
    href: "/beauty/c/beauty-studio",
    photo:
      "/images/beauty/categories/beauty-studio.jpg",
    featuredOnHome: true,
    icon: "scissors",
  },
  {
    slug: "barbershop",
    id: "barbershop",
    labelKey: "beauty.catBarbershop",
    href: "/beauty/c/barbershop",
    photo:
      "/images/beauty/categories/barbershop.jpg",
    featuredOnHome: true,
    icon: "barber",
  },
  {
    slug: "nail-studio",
    id: "nail_studio",
    labelKey: "beauty.catNailStudio",
    href: "/beauty/c/nail-studio",
    photo:
      "/images/beauty/categories/nail-studio.jpg",
    featuredOnHome: true,
    icon: "nail",
  },
  {
    slug: "makeup-studio",
    id: "makeup_studio",
    labelKey: "beauty.catMakeupStudio",
    href: "/beauty/c/makeup-studio",
    photo:
      "/images/beauty/categories/makeup-studio.jpg",
    featuredOnHome: true,
    icon: "makeup",
  },
  {
    slug: "braids-locs",
    id: "braids_locs",
    labelKey: "beauty.catBraidsLocs",
    href: "/beauty/c/braids-locs",
    photo:
      "/images/beauty/categories/braids-locs.jpg",
    featuredOnHome: true,
    icon: "braids",
  },
  {
    slug: "spa-massage",
    id: "spa_massage",
    labelKey: "beauty.catSpaMassage",
    href: "/beauty/c/spa-massage",
    photo:
      "/images/beauty/categories/spa-massage.jpg",
    featuredOnHome: true,
    icon: "spa",
  },
  {
    slug: "lashes-brows",
    id: "lashes_brows",
    labelKey: "beauty.catLashesBrows",
    href: "/beauty/c/lashes-brows",
    photo:
      "/images/beauty/categories/lashes-brows.jpg",
    featuredOnHome: false,
    icon: "lashes",
  },
  {
    slug: "skin-care",
    id: "skin_care",
    labelKey: "beauty.catSkinCare",
    href: "/beauty/c/skin-care",
    photo:
      "/images/beauty/categories/skin-care.jpg",
    featuredOnHome: false,
    icon: "skin",
  },
  {
    slug: "wigs-extensions",
    id: "wigs_extensions",
    labelKey: "beauty.catWigsExtensions",
    href: "/beauty/c/wigs-extensions",
    photo:
      "/images/beauty/categories/wigs-extensions.jpg",
    featuredOnHome: false,
    icon: "wig",
  },
  {
    slug: "bridal-beauty",
    id: "bridal_beauty",
    labelKey: "beauty.catBridalBeauty",
    href: "/beauty/c/bridal-beauty",
    photo:
      "/images/beauty/categories/bridal-beauty.jpg",
    featuredOnHome: false,
    icon: "bridal",
  },
  {
    slug: "waxing-studio",
    id: "waxing_studio",
    labelKey: "beauty.catWaxingStudio",
    href: "/beauty/c/waxing-studio",
    photo:
      "/images/beauty/categories/waxing-studio.jpg",
    featuredOnHome: false,
    icon: "wax",
  },
  {
    slug: "mobile-beauty",
    id: "mobile_beauty",
    labelKey: "beauty.catMobileBeauty",
    href: "/beauty/c/mobile-beauty",
    photo:
      "/images/beauty/categories/mobile-beauty.jpg",
    featuredOnHome: false,
    icon: "mobile",
    mobileDelivery: true,
  },
];

export const BEAUTY_HOME_CATEGORIES = BEAUTY_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

export function beautyCategoryBySlug(slug: string): BeautyPrimaryCategoryDef | undefined {
  return BEAUTY_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
