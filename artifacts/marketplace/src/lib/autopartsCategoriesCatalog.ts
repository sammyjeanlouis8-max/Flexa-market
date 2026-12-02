/**
 * Autoparts home category tiles (navigation only).
 * Store / product / rating data always comes from the API — never invent listings here.
 */

export type AutopartsCategoryTile = {
  slug: string;
  labelKey: string;
  fallback: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
};

export const AUTOPARTS_PRIMARY_CATEGORIES: AutopartsCategoryTile[] = [
  {
    slug: "brakes",
    labelKey: "autoparts.catBrakes",
    fallback: "Freins",
    href: "/autoparts/categories?c=brakes",
    photo: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "filters",
    labelKey: "autoparts.catFilters",
    fallback: "Filtres",
    href: "/autoparts/categories?c=filters",
    photo: "https://images.unsplash.com/photo-1635784182410-5f5f1a1c1f8f?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "oils-fluids",
    labelKey: "autoparts.catOils",
    fallback: "Huiles",
    href: "/autoparts/categories?c=oils-fluids",
    photo: "https://images.unsplash.com/photo-1635784182410-5f5f1a1c1f8f?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "ignition",
    labelKey: "autoparts.catIgnition",
    fallback: "Allumage",
    href: "/autoparts/categories?c=ignition",
    photo: "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "suspension",
    labelKey: "autoparts.catSuspension",
    fallback: "Suspension",
    href: "/autoparts/categories?c=suspension",
    photo: "https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "electrical",
    labelKey: "autoparts.catElectrical",
    fallback: "Électricité",
    href: "/autoparts/categories?c=electrical",
    photo: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "body",
    labelKey: "autoparts.catBody",
    fallback: "Carrosserie",
    href: "/autoparts/categories?c=body",
    photo: "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
  {
    slug: "accessories",
    labelKey: "autoparts.catAccessories",
    fallback: "Accessoires",
    href: "/autoparts/categories?c=accessories",
    photo: "https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=600&q=80",
    featuredOnHome: true,
  },
];

export const AUTOPARTS_HOME_CATEGORIES = AUTOPARTS_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

/** Featured drawer collage — brake disc / oil filter / oil / spark plug. */
export const AUTOPARTS_DRAWER_COLLAGE = [
  "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=200&q=80",
  "https://images.unsplash.com/photo-1635784182410-5f5f1a1c1f8f?auto=format&fit=crop&w=200&q=80",
  "https://images.unsplash.com/photo-1625047509168-a7026f36de04?auto=format&fit=crop&w=200&q=80",
  "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=200&q=80",
] as const;
