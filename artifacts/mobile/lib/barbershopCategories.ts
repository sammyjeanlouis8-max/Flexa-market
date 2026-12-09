/**
 * Barbershop service categories — keep in sync with api-server barbershopCategories.
 * Labels via i18n: beauty_barberCat_<id> / beauty_barberSub_<slug>
 */

export const BARBERSHOP_CATEGORIES = [
  {
    id: "haircuts",
    icon: "cut-outline" as const,
    subcategories: [
      "classic-cut",
      "low-fade",
      "mid-fade",
      "high-fade",
      "skin-fade",
      "taper-fade",
      "burst-fade",
      "drop-fade",
      "buzz-cut",
      "crew-cut",
      "afro-cut",
      "mohawk",
      "faux-hawk",
      "french-crop",
      "flat-top",
      "undercut",
      "pompadour",
      "slick-back",
      "side-part",
      "curly-haircut",
      "long-haircut",
      "kids-haircut",
      "senior-haircut",
      "scissor-cut",
      "head-shave",
    ],
  },
  {
    id: "beard-shaving",
    icon: "cut-outline" as const,
    subcategories: [
      "beard-trim",
      "beard-sculpting",
      "beard-fade",
      "beard-lineup",
      "mustache-trim",
      "hot-towel-shave",
      "razor-shave",
      "beard-coloring",
      "beard-treatment",
      "goatee-styling",
    ],
  },
  {
    id: "hair-design",
    icon: "brush-outline" as const,
    subcategories: [
      "hair-tattoo",
      "custom-lines",
      "freestyle-design",
      "geometric-design",
      "hair-art",
      "custom-pattern",
      "hairline-enhancement",
    ],
  },
  {
    id: "hair-coloring",
    icon: "color-palette-outline" as const,
    subcategories: [
      "full-color",
      "highlights",
      "bleaching",
      "gray-coverage",
      "creative-color",
      "color-correction",
      "temporary-color",
    ],
  },
  {
    id: "braids-locs",
    icon: "person-outline" as const,
    subcategories: [
      "cornrows",
      "box-braids",
      "two-strand-twists",
      "starter-locs",
      "loc-retwist",
      "loc-maintenance",
      "loc-styling",
      "loc-repair",
      "braid-removal",
      "braid-styling",
    ],
  },
  {
    id: "hair-scalp-care",
    icon: "leaf-outline" as const,
    subcategories: [
      "hair-wash",
      "deep-conditioning",
      "scalp-treatment",
      "hair-hydration",
      "scalp-massage",
      "hair-styling",
      "dandruff-care",
      "hair-mask",
      "hair-relaxing",
      "hair-straightening",
    ],
  },
  {
    id: "facial-grooming",
    icon: "sparkles-outline" as const,
    subcategories: [
      "facial-treatment",
      "facial-cleansing",
      "black-mask",
      "eyebrow-grooming",
      "hot-towel-treatment",
      "facial-massage",
      "facial-exfoliation",
      "ear-grooming",
      "nose-grooming",
    ],
  },
  {
    id: "packages-vip",
    icon: "diamond-outline" as const,
    subcategories: [
      "haircut-beard",
      "haircut-facial",
      "full-grooming",
      "vip-experience",
      "groom-package",
      "father-son",
      "premium-package",
      "custom-package",
    ],
  },
  {
    id: "custom-service",
    icon: "add-circle-outline" as const,
    subcategories: ["other"],
  },
] as const;

export const BARBERSHOP_FILTER_CHIPS = [
  { id: "all", icon: "apps-outline" as const, labelKey: "beauty_filterAll" },
  { id: "haircuts", icon: "cut-outline" as const, labelKey: "beauty_barberCat_haircuts" },
  { id: "beard-shaving", icon: "cut-outline" as const, labelKey: "beauty_barberCat_beard-shaving" },
  { id: "hair-scalp-care", icon: "leaf-outline" as const, labelKey: "beauty_barberCat_hair-scalp-care" },
  { id: "packages-vip", icon: "gift-outline" as const, labelKey: "beauty_barberCat_packages-vip" },
] as const;

export function barbershopCategoryLabelKey(id: string): string {
  return `beauty_barberCat_${id}`;
}

export function barbershopSubcategoryLabelKey(id: string): string {
  return `beauty_barberSub_${id}`;
}
