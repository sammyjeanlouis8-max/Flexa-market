/**
 * Service-style taxonomies per Séduire Beauty primary category.
 * Stable IDs for API / PostgreSQL — never store translated labels as identifiers.
 * Barbershop styles keep the legacy IDs from barbershopCategories.ts.
 */
import { BARBERSHOP_CATEGORIES } from "@/lib/barbershopCategories";

export type BeautyServiceStyleCategory = {
  id: string;
  icon?: string;
  label: string;
  subcategories: readonly string[];
};

const HAIR_SALON_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "salon-cuts",
    label: "Cuts & Styling",
    subcategories: [
      "women-haircut",
      "men-salon-cut",
      "kids-salon-cut",
      "blowout",
      "silk-press",
      "wash-and-style",
      "updo",
      "event-styling",
    ],
  },
  {
    id: "salon-color",
    label: "Color",
    subcategories: [
      "full-color",
      "highlights",
      "balayage",
      "ombre",
      "root-touch-up",
      "bleach",
      "color-correction",
      "toner",
    ],
  },
  {
    id: "salon-treatments",
    label: "Treatments",
    subcategories: [
      "deep-conditioning",
      "keratin",
      "scalp-treatment",
      "protein-treatment",
      "hot-oil",
    ],
  },
  {
    id: "salon-extensions",
    label: "Extensions & Wigs",
    subcategories: [
      "clip-in-extensions",
      "sew-in",
      "tape-in",
      "wig-install",
      "wig-styling",
      "closure-install",
    ],
  },
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const BRAIDS_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "braids-styles",
    label: "Braids",
    subcategories: [
      "box-braids",
      "knotless-braids",
      "cornrows",
      "fulani-braids",
      "goddess-braids",
      "feed-in-braids",
      "lemonade-braids",
      "braid-removal",
    ],
  },
  {
    id: "twists-locs",
    label: "Twists & Locs",
    subcategories: [
      "two-strand-twists",
      "passion-twists",
      "starter-locs",
      "loc-retwist",
      "loc-styling",
      "loc-repair",
    ],
  },
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const NAIL_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "manicure",
    label: "Manicure",
    subcategories: [
      "classic-manicure",
      "gel-manicure",
      "acrylic-full-set",
      "acrylic-fill",
      "dip-powder",
      "nail-repair",
      "nail-removal",
    ],
  },
  {
    id: "pedicure",
    label: "Pedicure",
    subcategories: [
      "classic-pedicure",
      "gel-pedicure",
      "spa-pedicure",
      "callus-treatment",
    ],
  },
  {
    id: "nail-art",
    label: "Nail Art",
    subcategories: [
      "simple-art",
      "custom-design",
      "chrome",
      "french-tips",
      "3d-art",
    ],
  },
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const MAKEUP_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "makeup-looks",
    label: "Makeup",
    subcategories: [
      "everyday-makeup",
      "glam-makeup",
      "bridal-makeup",
      "editorial-makeup",
      "photoshoot-makeup",
      "makeup-lesson",
    ],
  },
  {
    id: "makeup-special",
    label: "Special Services",
    subcategories: [
      "airbrush",
      "false-lashes-apply",
      "touch-up",
      "group-makeup",
    ],
  },
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const LASHES_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "lash-extensions",
    label: "Lash Extensions",
    subcategories: [
      "classic-lashes",
      "hybrid-lashes",
      "volume-lashes",
      "mega-volume",
      "lash-fill",
      "lash-removal",
    ],
  },
  {
    id: "brows",
    label: "Brows",
    subcategories: [
      "brow-wax",
      "brow-tint",
      "brow-lamination",
      "microblading-touchup",
      "brow-shaping",
    ],
  },
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const GENERIC_STYLES: BeautyServiceStyleCategory[] = [
  {
    id: "custom-service",
    label: "Custom Service",
    subcategories: ["other"],
  },
];

const BARBER_STYLES: BeautyServiceStyleCategory[] = BARBERSHOP_CATEGORIES.map((c) => ({
  id: c.id,
  icon: (c as { icon?: string }).icon,
  label: (c as { label?: string }).label || c.id,
  subcategories: c.subcategories,
}));

/** Primary marketplace slug → service style list. */
export const BEAUTY_SERVICE_STYLES_BY_PRIMARY: Record<string, BeautyServiceStyleCategory[]> = {
  barbershop: BARBER_STYLES,
  "beauty-studio": HAIR_SALON_STYLES,
  "braids-locs": BRAIDS_STYLES,
  "nail-studio": NAIL_STYLES,
  "makeup-studio": MAKEUP_STYLES,
  "lashes-brows": LASHES_STYLES,
  "spa-massage": GENERIC_STYLES,
  "skin-care": GENERIC_STYLES,
  "wigs-extensions": HAIR_SALON_STYLES.filter((c) =>
    ["salon-extensions", "custom-service"].includes(c.id),
  ),
  "bridal-beauty": MAKEUP_STYLES,
  "waxing-studio": GENERIC_STYLES,
  "mobile-beauty": GENERIC_STYLES,
};

function allStyleCategories(): BeautyServiceStyleCategory[] {
  const byId = new Map<string, BeautyServiceStyleCategory>();
  for (const list of Object.values(BEAUTY_SERVICE_STYLES_BY_PRIMARY)) {
    for (const cat of list) {
      const existing = byId.get(cat.id);
      if (!existing) {
        byId.set(cat.id, cat);
        continue;
      }
      // Merge subcategory sets when the same style id appears in multiple primaries.
      const merged = new Set([...existing.subcategories, ...cat.subcategories]);
      byId.set(cat.id, { ...existing, subcategories: [...merged] });
    }
  }
  return [...byId.values()];
}

const ALL_STYLE_CATEGORIES = allStyleCategories();
const STYLE_CATEGORY_IDS = new Set(ALL_STYLE_CATEGORIES.map((c) => c.id));
const SUBS_BY_STYLE = new Map(
  ALL_STYLE_CATEGORIES.map((c) => [c.id, new Set(c.subcategories)]),
);

/** Map businessType / hub alias → primary catalog slug. */
export function resolveBeautyPrimarySlug(
  input?: string | null,
  categorySlugs?: string[] | null,
): string {
  if (categorySlugs?.length) {
    for (const slug of categorySlugs) {
      if (slug && BEAUTY_SERVICE_STYLES_BY_PRIMARY[slug]) return slug;
    }
  }
  const raw = String(input || "").trim().toLowerCase().replace(/\s+/g, "_");
  if (!raw) return "beauty-studio";
  if (BEAUTY_SERVICE_STYLES_BY_PRIMARY[raw]) return raw;
  const aliases: Record<string, string> = {
    barbershop: "barbershop",
    independent_barber: "barbershop",
    mobile_barber: "barbershop",
    beauty_studio: "beauty-studio",
    independent_beauty: "beauty-studio",
    hair_styling: "beauty-studio",
    salon: "beauty-studio",
    nails: "nail-studio",
    nail: "nail-studio",
    makeup: "makeup-studio",
    braids: "braids-locs",
    lashes: "lashes-brows",
    brows: "lashes-brows",
  };
  return aliases[raw] || "beauty-studio";
}

export function stylesForPrimaryCategory(primarySlug?: string | null): BeautyServiceStyleCategory[] {
  const key = resolveBeautyPrimarySlug(primarySlug);
  return BEAUTY_SERVICE_STYLES_BY_PRIMARY[key] || GENERIC_STYLES;
}

/** Merge style categories for studios belonging to multiple Beauty verticals. */
export function stylesForPrimaryCategories(
  businessType?: string | null,
  categorySlugs?: string[] | null,
): BeautyServiceStyleCategory[] {
  const validSlugs = (categorySlugs || [])
    .map((s) => String(s || "").trim())
    .filter((s) => !!BEAUTY_SERVICE_STYLES_BY_PRIMARY[s]);
  if (validSlugs.length <= 1) {
    const primary = resolveBeautyPrimarySlug(businessType, validSlugs);
    return stylesForPrimaryCategory(primary);
  }
  const byId = new Map<string, BeautyServiceStyleCategory>();
  for (const slug of validSlugs) {
    for (const cat of BEAUTY_SERVICE_STYLES_BY_PRIMARY[slug] || []) {
      if (cat.id === "custom-service") continue;
      const existing = byId.get(cat.id);
      if (!existing) {
        byId.set(cat.id, cat);
      } else {
        const merged = new Set([...existing.subcategories, ...cat.subcategories]);
        byId.set(cat.id, { ...existing, subcategories: [...merged] });
      }
    }
  }
  const custom = GENERIC_STYLES[0];
  return [...byId.values(), custom];
}

/** Human-readable fallback if a dynamic style/sub-style slug lacks a locale key. */
export function formatBeautyStyleSlugLabel(slug: string): string {
  return String(slug || "")
    .trim()
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => (/^\d+[a-z]+$/i.test(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

/** Accept any known style category (legacy barbershop + all verticals). */
export function isBeautyServiceStyleCategoryId(id: string): boolean {
  return STYLE_CATEGORY_IDS.has(id);
}

export function isBeautyServiceStyleSubcategory(categoryId: string, subcategoryId: string): boolean {
  const set = SUBS_BY_STYLE.get(categoryId);
  return !!set?.has(subcategoryId);
}

export function listAllBeautyServiceStyles(): BeautyServiceStyleCategory[] {
  return ALL_STYLE_CATEGORIES;
}
