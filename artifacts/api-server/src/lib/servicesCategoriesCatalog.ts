/**
 * Canonical Flexa Services marketplace categories (20 primary).
 * Seeded into services_categories; used for hub tiles and discovery.
 */

export type ServicesPrimaryCategoryDef = {
  slug: string;
  kind: string;
  nameEn: string;
  nameFr: string;
  nameHt: string;
  nameEs: string;
  descriptionEn: string;
  imageUrl: string;
  glyph: string;
  color: string;
  requiresLicense: boolean;
  /** Featured on the hub homepage (first 6). */
  featuredOnHome: boolean;
  sortOrder: number;
  /** Optional businessType values that also match this category in discovery. */
  businessTypes?: string[];
  /** When true, also match homeServiceAvailable / mobile delivery. */
  mobileDelivery?: boolean;
};

/** Full-color professional photography — no B&W or heavy overlays. */
export const SERVICES_PRIMARY_CATEGORIES: ServicesPrimaryCategoryDef[] = [
  {
    slug: "plumbing",
    kind: "primary",
    nameEn: "Plumbing",
    nameFr: "Plomberie",
    nameHt: "Plonbri",
    nameEs: "Plomería",
    descriptionEn: "Pipes, leaks, drains, and water systems.",
    imageUrl:
      "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80",
    glyph: "droplet",
    color: "#0EA5E9",
    requiresLicense: true,
    featuredOnHome: true,
    sortOrder: 1,
  },
  {
    slug: "electrical",
    kind: "primary",
    nameEn: "Electrical",
    nameFr: "Électricité",
    nameHt: "Elektrisyen",
    nameEs: "Electricidad",
    descriptionEn: "Wiring, outlets, panels, and electrical repairs.",
    imageUrl:
      "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=900&q=80",
    glyph: "zap",
    color: "#F59E0B",
    requiresLicense: true,
    featuredOnHome: true,
    sortOrder: 2,
  },
  {
    slug: "auto-repair",
    kind: "primary",
    nameEn: "Auto Repair",
    nameFr: "Réparation auto",
    nameHt: "Reparasyon machin",
    nameEs: "Reparación de autos",
    descriptionEn: "Mechanics, diagnostics, and vehicle maintenance.",
    imageUrl:
      "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=900&q=80",
    glyph: "tool",
    color: "#EF4444",
    requiresLicense: true,
    featuredOnHome: true,
    sortOrder: 3,
  },
  {
    slug: "construction",
    kind: "primary",
    nameEn: "Construction",
    nameFr: "Construction",
    nameHt: "Konstriksyon",
    nameEs: "Construcción",
    descriptionEn: "Building, remodeling, and structural work.",
    imageUrl:
      "https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=900&q=80",
    glyph: "hard-hat",
    color: "#F97316",
    requiresLicense: true,
    featuredOnHome: true,
    sortOrder: 4,
  },
  {
    slug: "masonry",
    kind: "primary",
    nameEn: "Masonry",
    nameFr: "Maçonnerie",
    nameHt: "Masonri",
    nameEs: "Albañilería",
    descriptionEn: "Brick, block, concrete, and stone work.",
    imageUrl:
      "https://images.unsplash.com/photo-1590496793929-36417d31186e?auto=format&fit=crop&w=900&q=80",
    glyph: "layers",
    color: "#78716C",
    requiresLicense: true,
    featuredOnHome: true,
    sortOrder: 5,
  },
  {
    slug: "carpentry",
    kind: "primary",
    nameEn: "Carpentry",
    nameFr: "Menuiserie",
    nameHt: "Bwadè",
    nameEs: "Carpintería",
    descriptionEn: "Woodwork, framing, cabinets, and custom builds.",
    imageUrl:
      "https://images.unsplash.com/photo-1504148455328-c376907d081c?auto=format&fit=crop&w=900&q=80",
    glyph: "hammer",
    color: "#A16207",
    requiresLicense: false,
    featuredOnHome: true,
    sortOrder: 6,
  },
  {
    slug: "painting",
    kind: "primary",
    nameEn: "Painting",
    nameFr: "Peinture",
    nameHt: "Penti",
    nameEs: "Pintura",
    descriptionEn: "Interior and exterior painting and finishing.",
    imageUrl:
      "https://images.unsplash.com/photo-1562259949-e8e7689d7828?auto=format&fit=crop&w=900&q=80",
    glyph: "paintbrush",
    color: "#8B5CF6",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 7,
  },
  {
    slug: "cleaning",
    kind: "primary",
    nameEn: "Cleaning",
    nameFr: "Nettoyage",
    nameHt: "Netwayaj",
    nameEs: "Limpieza",
    descriptionEn: "Home, office, and deep-cleaning services.",
    imageUrl:
      "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80",
    glyph: "sparkles",
    color: "#14B8A6",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 8,
  },
  {
    slug: "appliance-repair",
    kind: "primary",
    nameEn: "Appliance Repair",
    nameFr: "Réparation d’appareils",
    nameHt: "Reparasyon aparèy",
    nameEs: "Reparación de electrodomésticos",
    descriptionEn: "Washers, fridges, ovens, and household appliances.",
    imageUrl:
      "https://images.unsplash.com/photo-1556911220-bff31c875db4?auto=format&fit=crop&w=900&q=80",
    glyph: "settings",
    color: "#64748B",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 9,
  },
  {
    slug: "air-conditioning",
    kind: "primary",
    nameEn: "Air Conditioning",
    nameFr: "Climatisation",
    nameHt: "Èkondisyone",
    nameEs: "Aire acondicionado",
    descriptionEn: "AC install, service, and refrigerant work.",
    imageUrl:
      "https://images.unsplash.com/photo-1631545806609-1c6c0f0e0f0e?auto=format&fit=crop&w=900&q=80",
    glyph: "wind",
    color: "#06B6D4",
    requiresLicense: true,
    featuredOnHome: false,
    sortOrder: 10,
  },
  {
    slug: "gardening",
    kind: "primary",
    nameEn: "Gardening",
    nameFr: "Jardinage",
    nameHt: "Jardinaj",
    nameEs: "Jardinería",
    descriptionEn: "Landscaping, lawn care, and outdoor maintenance.",
    imageUrl:
      "https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=900&q=80",
    glyph: "leaf",
    color: "#22C55E",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 11,
  },
  {
    slug: "moving",
    kind: "primary",
    nameEn: "Moving",
    nameFr: "Déménagement",
    nameHt: "Demenajman",
    nameEs: "Mudanzas",
    descriptionEn: "Local moves, packing, and heavy lifting.",
    imageUrl:
      "https://images.unsplash.com/photo-1600518464441-9154a4dea21b?auto=format&fit=crop&w=900&q=80",
    glyph: "truck",
    color: "#3B82F6",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 12,
    businessTypes: ["mobile"],
    mobileDelivery: true,
  },
  {
    slug: "welding",
    kind: "primary",
    nameEn: "Welding",
    nameFr: "Soudure",
    nameHt: "Soudaj",
    nameEs: "Soldadura",
    descriptionEn: "Metal fabrication, gates, and structural welding.",
    imageUrl:
      "https://images.unsplash.com/photo-1504328345606-18bbc8c9d7d1?auto=format&fit=crop&w=900&q=80",
    glyph: "flame",
    color: "#EA580C",
    requiresLicense: true,
    featuredOnHome: false,
    sortOrder: 13,
  },
  {
    slug: "computer-repair",
    kind: "primary",
    nameEn: "Computer Repair",
    nameFr: "Réparation informatique",
    nameHt: "Reparasyon òdinatè",
    nameEs: "Reparación de computadoras",
    descriptionEn: "PCs, laptops, networks, and data recovery.",
    imageUrl:
      "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=900&q=80",
    glyph: "monitor",
    color: "#6366F1",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 14,
  },
  {
    slug: "phone-repair",
    kind: "primary",
    nameEn: "Phone Repair",
    nameFr: "Réparation téléphone",
    nameHt: "Reparasyon telefòn",
    nameEs: "Reparación de teléfonos",
    descriptionEn: "Screens, batteries, and mobile device fixes.",
    imageUrl:
      "https://images.unsplash.com/photo-1511707171634-5f897ff02aa9?auto=format&fit=crop&w=900&q=80",
    glyph: "smartphone",
    color: "#EC4899",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 15,
  },
  {
    slug: "handyman",
    kind: "primary",
    nameEn: "Handyman",
    nameFr: "Homme à tout faire",
    nameHt: "Travayè jeneral",
    nameEs: "Manitas",
    descriptionEn: "General home repairs and odd jobs.",
    imageUrl:
      "https://images.unsplash.com/photo-1581578731548-c64695cc6952?auto=format&fit=crop&w=900&q=80",
    glyph: "wrench",
    color: "#0D9488",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 16,
    businessTypes: ["independent", "mobile"],
  },
  {
    slug: "locksmith",
    kind: "primary",
    nameEn: "Locksmith",
    nameFr: "Serrurier",
    nameHt: "Serrurye",
    nameEs: "Cerrajero",
    descriptionEn: "Locks, keys, and emergency entry.",
    imageUrl:
      "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=900&q=80",
    glyph: "key",
    color: "#CA8A04",
    requiresLicense: true,
    featuredOnHome: false,
    sortOrder: 17,
  },
  {
    slug: "roofing",
    kind: "primary",
    nameEn: "Roofing",
    nameFr: "Toiture",
    nameHt: "Twatir",
    nameEs: "Techado",
    descriptionEn: "Roof repair, replacement, and waterproofing.",
    imageUrl:
      "https://images.unsplash.com/photo-1632759145351-1d592919f022?auto=format&fit=crop&w=900&q=80",
    glyph: "home",
    color: "#B45309",
    requiresLicense: true,
    featuredOnHome: false,
    sortOrder: 18,
  },
  {
    slug: "pest-control",
    kind: "primary",
    nameEn: "Pest Control",
    nameFr: "Contrôle des nuisibles",
    nameHt: "Kontwòl ensèk",
    nameEs: "Control de plagas",
    descriptionEn: "Extermination and pest prevention.",
    imageUrl:
      "https://images.unsplash.com/photo-1563453392212-326f5e854473?auto=format&fit=crop&w=900&q=80",
    glyph: "bug",
    color: "#65A30D",
    requiresLicense: true,
    featuredOnHome: false,
    sortOrder: 19,
  },
  {
    slug: "other-services",
    kind: "primary",
    nameEn: "Other Services",
    nameFr: "Autres services",
    nameHt: "Lòt sèvis",
    nameEs: "Otros servicios",
    descriptionEn: "Professional services that do not fit another category.",
    imageUrl:
      "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=900&q=80",
    glyph: "more-horizontal",
    color: "#475569",
    requiresLicense: false,
    featuredOnHome: false,
    sortOrder: 20,
  },
];

export const SERVICES_HOME_CATEGORY_SLUGS = SERVICES_PRIMARY_CATEGORIES
  .filter((c) => c.featuredOnHome)
  .map((c) => c.slug);

export function servicesCategoryBySlug(slug: string): ServicesPrimaryCategoryDef | undefined {
  return SERVICES_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
