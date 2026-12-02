/**
 * Canonical Flexa Auto Parts category taxonomy.
 * Seeded into autoparts_categories only — never invents stores or products.
 * Preserve slug identity so production category IDs stay stable across reseeds.
 */

export type AutopartsCategoryDef = {
  slug: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
  sortOrder: number;
  /** Public path under marketplace /images or absolute URL. */
  imageUrl: string;
};

/** Local bundled professional category photos (unique per slug). */
export function autopartsCategoryImagePath(slug: string): string {
  return `/images/autoparts/categories/${slug}.jpg`;
}

export const AUTOPARTS_CATEGORIES: AutopartsCategoryDef[] = [
  {
    slug: "braking",
    nameEn: "Braking",
    nameFr: "Freinage",
    nameHt: "Frenaj",
    nameEs: "Frenos",
    sortOrder: 1,
    imageUrl: autopartsCategoryImagePath("braking"),
  },
  {
    slug: "suspension",
    nameEn: "Suspension",
    nameFr: "Suspension",
    nameHt: "Sispansyon",
    nameEs: "Suspensión",
    sortOrder: 2,
    imageUrl: autopartsCategoryImagePath("suspension"),
  },
  {
    slug: "batteries",
    nameEn: "Batteries",
    nameFr: "Batteries",
    nameHt: "Batri",
    nameEs: "Baterías",
    sortOrder: 3,
    imageUrl: autopartsCategoryImagePath("batteries"),
  },
  {
    slug: "lubricants",
    nameEn: "Lubricants",
    nameFr: "Lubrifiants",
    nameHt: "Lubrifyan",
    nameEs: "Lubricantes",
    sortOrder: 4,
    imageUrl: autopartsCategoryImagePath("lubricants"),
  },
  {
    slug: "lighting",
    nameEn: "Lighting",
    nameFr: "Éclairage",
    nameHt: "Limyè",
    nameEs: "Iluminación",
    sortOrder: 5,
    imageUrl: autopartsCategoryImagePath("lighting"),
  },
  {
    slug: "tires",
    nameEn: "Tires",
    nameFr: "Pneus",
    nameHt: "Kawotchou",
    nameEs: "Llantas",
    sortOrder: 6,
    imageUrl: autopartsCategoryImagePath("tires"),
  },
  {
    slug: "engine",
    nameEn: "Engine",
    nameFr: "Moteur",
    nameHt: "Motè",
    nameEs: "Motor",
    sortOrder: 7,
    imageUrl: autopartsCategoryImagePath("engine"),
  },
  {
    slug: "filters",
    nameEn: "Filters",
    nameFr: "Filtres",
    nameHt: "Filtè",
    nameEs: "Filtros",
    sortOrder: 8,
    imageUrl: autopartsCategoryImagePath("filters"),
  },
  {
    slug: "electrical",
    nameEn: "Electrical",
    nameFr: "Électricité",
    nameHt: "Elektrik",
    nameEs: "Eléctrico",
    sortOrder: 9,
    imageUrl: autopartsCategoryImagePath("electrical"),
  },
  {
    slug: "body",
    nameEn: "Body",
    nameFr: "Carrosserie",
    nameHt: "Karosri",
    nameEs: "Carrocería",
    sortOrder: 10,
    imageUrl: autopartsCategoryImagePath("body"),
  },
  {
    slug: "interior",
    nameEn: "Interior",
    nameFr: "Intérieur",
    nameHt: "Entèryè",
    nameEs: "Interior",
    sortOrder: 11,
    imageUrl: autopartsCategoryImagePath("interior"),
  },
  {
    slug: "tools",
    nameEn: "Tools",
    nameFr: "Outils",
    nameHt: "Zouti",
    nameEs: "Herramientas",
    sortOrder: 12,
    imageUrl: autopartsCategoryImagePath("tools"),
  },
  {
    slug: "accessories",
    nameEn: "Accessories",
    nameFr: "Accessoires",
    nameHt: "Akseswa",
    nameEs: "Accesorios",
    sortOrder: 13,
    imageUrl: autopartsCategoryImagePath("accessories"),
  },
  {
    slug: "cooling",
    nameEn: "Cooling",
    nameFr: "Refroidissement",
    nameHt: "Refwadisman",
    nameEs: "Enfriamiento",
    sortOrder: 14,
    imageUrl: autopartsCategoryImagePath("cooling"),
  },
  {
    slug: "transmission",
    nameEn: "Transmission",
    nameFr: "Transmission",
    nameHt: "Transmisyon",
    nameEs: "Transmisión",
    sortOrder: 15,
    imageUrl: autopartsCategoryImagePath("transmission"),
  },
  {
    slug: "exhaust",
    nameEn: "Exhaust",
    nameFr: "Échappement",
    nameHt: "Echapman",
    nameEs: "Escape",
    sortOrder: 16,
    imageUrl: autopartsCategoryImagePath("exhaust"),
  },
  {
    slug: "steering",
    nameEn: "Steering",
    nameFr: "Direction",
    nameHt: "Direksyon",
    nameEs: "Dirección",
    sortOrder: 17,
    imageUrl: autopartsCategoryImagePath("steering"),
  },
  {
    slug: "fuel",
    nameEn: "Fuel",
    nameFr: "Carburant",
    nameHt: "Gazolin",
    nameEs: "Combustible",
    sortOrder: 18,
    imageUrl: autopartsCategoryImagePath("fuel"),
  },
  {
    slug: "wipers",
    nameEn: "Wipers",
    nameFr: "Essuie-glaces",
    nameHt: "Esuyaj",
    nameEs: "Limpiaparabrisas",
    sortOrder: 19,
    imageUrl: autopartsCategoryImagePath("wipers"),
  },
  {
    slug: "other",
    nameEn: "Other",
    nameFr: "Autre",
    nameHt: "Lòt",
    nameEs: "Otro",
    sortOrder: 20,
    imageUrl: autopartsCategoryImagePath("other"),
  },
];
