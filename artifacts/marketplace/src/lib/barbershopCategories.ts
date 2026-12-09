/** Barbershop service categories — sync with api-server / mobile. */

export const BARBERSHOP_CATEGORIES = [
  {
    id: "haircuts",
    subcategories: [
      "classic-cut", "low-fade", "mid-fade", "high-fade", "skin-fade", "taper-fade",
      "burst-fade", "drop-fade", "buzz-cut", "crew-cut", "afro-cut", "mohawk",
      "faux-hawk", "french-crop", "flat-top", "undercut", "pompadour", "slick-back",
      "side-part", "curly-haircut", "long-haircut", "kids-haircut", "senior-haircut",
      "scissor-cut", "head-shave",
    ],
  },
  {
    id: "beard-shaving",
    subcategories: [
      "beard-trim", "beard-sculpting", "beard-fade", "beard-lineup", "mustache-trim",
      "hot-towel-shave", "razor-shave", "beard-coloring", "beard-treatment", "goatee-styling",
    ],
  },
  {
    id: "hair-design",
    subcategories: [
      "hair-tattoo", "custom-lines", "freestyle-design", "geometric-design",
      "hair-art", "custom-pattern", "hairline-enhancement",
    ],
  },
  {
    id: "hair-coloring",
    subcategories: [
      "full-color", "highlights", "bleaching", "gray-coverage",
      "creative-color", "color-correction", "temporary-color",
    ],
  },
  {
    id: "braids-locs",
    subcategories: [
      "cornrows", "box-braids", "two-strand-twists", "starter-locs", "loc-retwist",
      "loc-maintenance", "loc-styling", "loc-repair", "braid-removal", "braid-styling",
    ],
  },
  {
    id: "hair-scalp-care",
    subcategories: [
      "hair-wash", "deep-conditioning", "scalp-treatment", "hair-hydration",
      "scalp-massage", "hair-styling", "dandruff-care", "hair-mask",
      "hair-relaxing", "hair-straightening",
    ],
  },
  {
    id: "facial-grooming",
    subcategories: [
      "facial-treatment", "facial-cleansing", "black-mask", "eyebrow-grooming",
      "hot-towel-treatment", "facial-massage", "facial-exfoliation",
      "ear-grooming", "nose-grooming",
    ],
  },
  {
    id: "packages-vip",
    subcategories: [
      "haircut-beard", "haircut-facial", "full-grooming", "vip-experience",
      "groom-package", "father-son", "premium-package", "custom-package",
    ],
  },
  { id: "custom-service", subcategories: ["other"] },
] as const;

export const BARBERSHOP_FILTER_CHIPS = [
  { id: "all", labelKey: "beauty.filterAll" },
  { id: "haircuts", labelKey: "beauty.barberCat.haircuts" },
  { id: "beard-shaving", labelKey: "beauty.barberCat.beardShaving" },
  { id: "hair-scalp-care", labelKey: "beauty.barberCat.hairScalpCare" },
  { id: "packages-vip", labelKey: "beauty.barberCat.packagesVip" },
] as const;
