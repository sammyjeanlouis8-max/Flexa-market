/**
 * Autoparts category tiles — navigation only.
 * Store / product / rating data always comes from the API — never invent listings here.
 * Slugs MUST match api-server AUTOPARTS_CATEGORIES (production ID stability).
 */

export type AutopartsCategoryTile = {
  slug: string;
  labelKey: string;
  fallback: string;
  href: string;
  photo: string;
  featuredOnHome: boolean;
};

export function autopartsCategoryPhoto(slug: string): string {
  return `/images/autoparts/categories/${slug}.jpg`;
}

/** Alias used by hub tiles when remote API imageUrl is missing. */
export function autopartsCategoryImagePath(slug: string): string {
  return autopartsCategoryPhoto(slug);
}

export const AUTOPARTS_HERO_BANNER = "/autoparts/hero/parts-banner.jpg";
export const AUTOPARTS_VEHICLE_PHOTO = "/autoparts/hero/vehicle.jpg";

export const AUTOPARTS_PRIMARY_CATEGORIES: AutopartsCategoryTile[] = [
  {
    slug: "braking",
    labelKey: "autoparts.catBraking",
    fallback: "Braking",
    href: "/autoparts/categories?c=braking",
    photo: autopartsCategoryPhoto("braking"),
    featuredOnHome: true,
  },
  {
    slug: "filters",
    labelKey: "autoparts.catFilters",
    fallback: "Filters",
    href: "/autoparts/categories?c=filters",
    photo: autopartsCategoryPhoto("filters"),
    featuredOnHome: true,
  },
  {
    slug: "lubricants",
    labelKey: "autoparts.catLubricants",
    fallback: "Lubricants",
    href: "/autoparts/categories?c=lubricants",
    photo: autopartsCategoryPhoto("lubricants"),
    featuredOnHome: true,
  },
  {
    slug: "suspension",
    labelKey: "autoparts.catSuspension",
    fallback: "Suspension",
    href: "/autoparts/categories?c=suspension",
    photo: autopartsCategoryPhoto("suspension"),
    featuredOnHome: true,
  },
  {
    slug: "batteries",
    labelKey: "autoparts.catBatteries",
    fallback: "Batteries",
    href: "/autoparts/categories?c=batteries",
    photo: autopartsCategoryPhoto("batteries"),
    featuredOnHome: true,
  },
  {
    slug: "lighting",
    labelKey: "autoparts.catLighting",
    fallback: "Lighting",
    href: "/autoparts/categories?c=lighting",
    photo: autopartsCategoryPhoto("lighting"),
    featuredOnHome: true,
  },
  {
    slug: "tires",
    labelKey: "autoparts.catTires",
    fallback: "Tires",
    href: "/autoparts/categories?c=tires",
    photo: autopartsCategoryPhoto("tires"),
    featuredOnHome: true,
  },
  {
    slug: "accessories",
    labelKey: "autoparts.catAccessories",
    fallback: "Accessories",
    href: "/autoparts/categories?c=accessories",
    photo: autopartsCategoryPhoto("accessories"),
    featuredOnHome: true,
  },
  {
    slug: "engine",
    labelKey: "autoparts.catEngine",
    fallback: "Engine",
    href: "/autoparts/categories?c=engine",
    photo: autopartsCategoryPhoto("engine"),
    featuredOnHome: false,
  },
  {
    slug: "electrical",
    labelKey: "autoparts.catElectrical",
    fallback: "Electrical",
    href: "/autoparts/categories?c=electrical",
    photo: autopartsCategoryPhoto("electrical"),
    featuredOnHome: false,
  },
  {
    slug: "body",
    labelKey: "autoparts.catBody",
    fallback: "Body",
    href: "/autoparts/categories?c=body",
    photo: autopartsCategoryPhoto("body"),
    featuredOnHome: false,
  },
  {
    slug: "interior",
    labelKey: "autoparts.catInterior",
    fallback: "Interior",
    href: "/autoparts/categories?c=interior",
    photo: autopartsCategoryPhoto("interior"),
    featuredOnHome: false,
  },
  {
    slug: "tools",
    labelKey: "autoparts.catTools",
    fallback: "Tools",
    href: "/autoparts/categories?c=tools",
    photo: autopartsCategoryPhoto("tools"),
    featuredOnHome: false,
  },
  {
    slug: "cooling",
    labelKey: "autoparts.catCooling",
    fallback: "Cooling",
    href: "/autoparts/categories?c=cooling",
    photo: autopartsCategoryPhoto("cooling"),
    featuredOnHome: false,
  },
  {
    slug: "transmission",
    labelKey: "autoparts.catTransmission",
    fallback: "Transmission",
    href: "/autoparts/categories?c=transmission",
    photo: autopartsCategoryPhoto("transmission"),
    featuredOnHome: false,
  },
  {
    slug: "exhaust",
    labelKey: "autoparts.catExhaust",
    fallback: "Exhaust",
    href: "/autoparts/categories?c=exhaust",
    photo: autopartsCategoryPhoto("exhaust"),
    featuredOnHome: false,
  },
  {
    slug: "steering",
    labelKey: "autoparts.catSteering",
    fallback: "Steering",
    href: "/autoparts/categories?c=steering",
    photo: autopartsCategoryPhoto("steering"),
    featuredOnHome: false,
  },
  {
    slug: "fuel",
    labelKey: "autoparts.catFuel",
    fallback: "Fuel",
    href: "/autoparts/categories?c=fuel",
    photo: autopartsCategoryPhoto("fuel"),
    featuredOnHome: false,
  },
  {
    slug: "wipers",
    labelKey: "autoparts.catWipers",
    fallback: "Wipers",
    href: "/autoparts/categories?c=wipers",
    photo: autopartsCategoryPhoto("wipers"),
    featuredOnHome: false,
  },
  {
    slug: "other",
    labelKey: "autoparts.catOther",
    fallback: "Other",
    href: "/autoparts/categories?c=other",
    photo: autopartsCategoryPhoto("other"),
    featuredOnHome: false,
  },
];

export const AUTOPARTS_HOME_CATEGORIES = AUTOPARTS_PRIMARY_CATEGORIES.filter((c) => c.featuredOnHome);

/** Featured drawer collage — unique local assets (no remote Unsplash). */
export const AUTOPARTS_DRAWER_COLLAGE = [
  autopartsCategoryPhoto("braking"),
  autopartsCategoryPhoto("filters"),
  autopartsCategoryPhoto("lubricants"),
  autopartsCategoryPhoto("electrical"),
] as const;
