/**
 * Canonical Flexa Auto Parts category taxonomy.
 * Seeded into autoparts_categories only — never invents stores or products.
 */

export type AutopartsCategoryDef = {
  slug: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
  sortOrder: number;
};

export const AUTOPARTS_CATEGORIES: AutopartsCategoryDef[] = [
  {
    slug: "braking",
    nameEn: "Braking",
    nameFr: "Freinage",
    nameHt: "Frenaj",
    nameEs: "Frenos",
    sortOrder: 1,
  },
  {
    slug: "suspension",
    nameEn: "Suspension",
    nameFr: "Suspension",
    nameHt: "Sispansyon",
    nameEs: "Suspensión",
    sortOrder: 2,
  },
  {
    slug: "batteries",
    nameEn: "Batteries",
    nameFr: "Batteries",
    nameHt: "Batri",
    nameEs: "Baterías",
    sortOrder: 3,
  },
  {
    slug: "lubricants",
    nameEn: "Lubricants",
    nameFr: "Lubrifiants",
    nameHt: "Lubrifyan",
    nameEs: "Lubricantes",
    sortOrder: 4,
  },
  {
    slug: "lighting",
    nameEn: "Lighting",
    nameFr: "Éclairage",
    nameHt: "Limyè",
    nameEs: "Iluminación",
    sortOrder: 5,
  },
  {
    slug: "tires",
    nameEn: "Tires",
    nameFr: "Pneus",
    nameHt: "Kawotchou",
    nameEs: "Llantas",
    sortOrder: 6,
  },
  {
    slug: "engine",
    nameEn: "Engine",
    nameFr: "Moteur",
    nameHt: "Motè",
    nameEs: "Motor",
    sortOrder: 7,
  },
  {
    slug: "filters",
    nameEn: "Filters",
    nameFr: "Filtres",
    nameHt: "Filtè",
    nameEs: "Filtros",
    sortOrder: 8,
  },
  {
    slug: "electrical",
    nameEn: "Electrical",
    nameFr: "Électricité",
    nameHt: "Elektrik",
    nameEs: "Eléctrico",
    sortOrder: 9,
  },
  {
    slug: "body",
    nameEn: "Body",
    nameFr: "Carrosserie",
    nameHt: "Karosri",
    nameEs: "Carrocería",
    sortOrder: 10,
  },
  {
    slug: "interior",
    nameEn: "Interior",
    nameFr: "Intérieur",
    nameHt: "Entèryè",
    nameEs: "Interior",
    sortOrder: 11,
  },
  {
    slug: "tools",
    nameEn: "Tools",
    nameFr: "Outils",
    nameHt: "Zouti",
    nameEs: "Herramientas",
    sortOrder: 12,
  },
  {
    slug: "accessories",
    nameEn: "Accessories",
    nameFr: "Accessoires",
    nameHt: "Akseswa",
    nameEs: "Accesorios",
    sortOrder: 13,
  },
  {
    slug: "cooling",
    nameEn: "Cooling",
    nameFr: "Refroidissement",
    nameHt: "Refwadisman",
    nameEs: "Enfriamiento",
    sortOrder: 14,
  },
  {
    slug: "transmission",
    nameEn: "Transmission",
    nameFr: "Transmission",
    nameHt: "Transmisyon",
    nameEs: "Transmisión",
    sortOrder: 15,
  },
  {
    slug: "exhaust",
    nameEn: "Exhaust",
    nameFr: "Échappement",
    nameHt: "Echapman",
    nameEs: "Escape",
    sortOrder: 16,
  },
  {
    slug: "steering",
    nameEn: "Steering",
    nameFr: "Direction",
    nameHt: "Direksyon",
    nameEs: "Dirección",
    sortOrder: 17,
  },
  {
    slug: "fuel",
    nameEn: "Fuel",
    nameFr: "Carburant",
    nameHt: "Gazolin",
    nameEs: "Combustible",
    sortOrder: 18,
  },
  {
    slug: "wipers",
    nameEn: "Wipers",
    nameFr: "Essuie-glaces",
    nameHt: "Esuyaj",
    nameEs: "Limpiaparabrisas",
    sortOrder: 19,
  },
  {
    slug: "other",
    nameEn: "Other",
    nameFr: "Autre",
    nameHt: "Lòt",
    nameEs: "Otro",
    sortOrder: 20,
  },
];
