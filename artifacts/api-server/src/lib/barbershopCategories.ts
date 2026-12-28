/**
 * Barbershop service categories — stable IDs for PostgreSQL / API.
 * Labels resolve via i18n (never store translated labels as identifiers).
 * Kept separate from Beauty Studio / Nails / Makeup primary marketplace categories.
 */

export const BARBERSHOP_CATEGORIES = [
  {
    id: "haircuts",
    icon: "cut-outline",
    label: "Haircuts",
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
    icon: "cut-outline",
    label: "Beard & Shaving",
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
    icon: "brush-outline",
    label: "Hair Design",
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
    icon: "color-palette-outline",
    label: "Hair Coloring",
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
    icon: "person-outline",
    label: "Braids & Locs",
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
    icon: "leaf-outline",
    label: "Hair & Scalp Care",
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
    icon: "sparkles-outline",
    label: "Facial & Grooming",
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
    icon: "diamond-outline",
    label: "Packages & VIP",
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
    icon: "add-circle-outline",
    label: "Custom Service",
    subcategories: ["other"],
  },
] as const;

export type BarbershopCategoryId = (typeof BARBERSHOP_CATEGORIES)[number]["id"];

const CATEGORY_IDS = new Set(BARBERSHOP_CATEGORIES.map((c) => c.id));
const SUBCATEGORY_BY_CATEGORY = new Map(
  BARBERSHOP_CATEGORIES.map((c) => [c.id, new Set(c.subcategories as readonly string[])]),
);

export function isBarbershopCategoryId(id: string): boolean {
  return CATEGORY_IDS.has(id as BarbershopCategoryId);
}

export function isBarbershopSubcategory(categoryId: string, subcategoryId: string): boolean {
  const set = SUBCATEGORY_BY_CATEGORY.get(categoryId as BarbershopCategoryId);
  return !!set?.has(subcategoryId);
}

/** Compact customer-facing filter chips (reference UI). */
export const BARBERSHOP_FILTER_CHIPS = [
  { id: "all", categoryIds: [] as string[], icon: "grid-outline" },
  { id: "haircuts", categoryIds: ["haircuts"], icon: "cut-outline" },
  { id: "beard-shaving", categoryIds: ["beard-shaving"], icon: "cut-outline" },
  { id: "hair-scalp-care", categoryIds: ["hair-scalp-care"], icon: "leaf-outline" },
  { id: "packages-vip", categoryIds: ["packages-vip"], icon: "gift-outline" },
] as const;
