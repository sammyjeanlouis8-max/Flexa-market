/**
 * Flexa Auto Parts marketplace category helpers.
 * Keep slugs in sync with api-server/src/lib/autopartsCategoriesCatalog.ts.
 * Photos are local bundled assets (no remote Unsplash URLs at runtime).
 */

export type AutopartsPrimaryCategoryDef = {
  slug: string;
  id: string;
  labelKey: string;
  href: string;
  photo: string;
  fallback: string;
};

export function autopartsCategoryImagePath(slug: string): string {
  return `/autoparts/categories/${slug}.jpg`;
}

/** All 20 canonical categories with unique local photographs. */
export const AUTOPARTS_PRIMARY_CATEGORIES: AutopartsPrimaryCategoryDef[] = [
  { slug: "braking", id: "braking", labelKey: "autoparts.catBrakes", href: "/autoparts/categories?c=braking", photo: autopartsCategoryImagePath("braking"), fallback: "Brakes" },
  { slug: "suspension", id: "suspension", labelKey: "autoparts.catSuspension", href: "/autoparts/categories?c=suspension", photo: autopartsCategoryImagePath("suspension"), fallback: "Suspension" },
  { slug: "batteries", id: "batteries", labelKey: "autoparts.catBatteries", href: "/autoparts/categories?c=batteries", photo: autopartsCategoryImagePath("batteries"), fallback: "Batteries" },
  { slug: "lubricants", id: "lubricants", labelKey: "autoparts.catLubricants", href: "/autoparts/categories?c=lubricants", photo: autopartsCategoryImagePath("lubricants"), fallback: "Lubricants" },
  { slug: "tires", id: "tires", labelKey: "autoparts.catTires", href: "/autoparts/categories?c=tires", photo: autopartsCategoryImagePath("tires"), fallback: "Tires & Wheels" },
  { slug: "filters", id: "filters", labelKey: "autoparts.catFilters", href: "/autoparts/categories?c=filters", photo: autopartsCategoryImagePath("filters"), fallback: "Filters" },
  { slug: "lighting", id: "lighting", labelKey: "autoparts.catLighting", href: "/autoparts/categories?c=lighting", photo: autopartsCategoryImagePath("lighting"), fallback: "Lighting" },
  { slug: "electrical", id: "electrical", labelKey: "autoparts.catElectrical", href: "/autoparts/categories?c=electrical", photo: autopartsCategoryImagePath("electrical"), fallback: "Electrical" },
  { slug: "engine", id: "engine", labelKey: "autoparts.catEngine", href: "/autoparts/categories?c=engine", photo: autopartsCategoryImagePath("engine"), fallback: "Engine Parts" },
  { slug: "accessories", id: "accessories", labelKey: "autoparts.catAccessories", href: "/autoparts/categories?c=accessories", photo: autopartsCategoryImagePath("accessories"), fallback: "Accessories" },
  { slug: "body", id: "body", labelKey: "autoparts.catBody", href: "/autoparts/categories?c=body", photo: autopartsCategoryImagePath("body"), fallback: "Body Parts" },
  { slug: "interior", id: "interior", labelKey: "autoparts.catInterior", href: "/autoparts/categories?c=interior", photo: autopartsCategoryImagePath("interior"), fallback: "Interior" },
  { slug: "tools", id: "tools", labelKey: "autoparts.catTools", href: "/autoparts/categories?c=tools", photo: autopartsCategoryImagePath("tools"), fallback: "Tools" },
  { slug: "cooling", id: "cooling", labelKey: "autoparts.catCooling", href: "/autoparts/categories?c=cooling", photo: autopartsCategoryImagePath("cooling"), fallback: "Cooling System" },
  { slug: "transmission", id: "transmission", labelKey: "autoparts.catTransmission", href: "/autoparts/categories?c=transmission", photo: autopartsCategoryImagePath("transmission"), fallback: "Transmission" },
  { slug: "exhaust", id: "exhaust", labelKey: "autoparts.catExhaust", href: "/autoparts/categories?c=exhaust", photo: autopartsCategoryImagePath("exhaust"), fallback: "Exhaust" },
  { slug: "steering", id: "steering", labelKey: "autoparts.catSteering", href: "/autoparts/categories?c=steering", photo: autopartsCategoryImagePath("steering"), fallback: "Steering" },
  { slug: "fuel", id: "fuel", labelKey: "autoparts.catFuel", href: "/autoparts/categories?c=fuel", photo: autopartsCategoryImagePath("fuel"), fallback: "Fuel System" },
  { slug: "wipers", id: "wipers", labelKey: "autoparts.catWipers", href: "/autoparts/categories?c=wipers", photo: autopartsCategoryImagePath("wipers"), fallback: "Wipers" },
  { slug: "other", id: "other", labelKey: "autoparts.catOther", href: "/autoparts/categories?c=other", photo: autopartsCategoryImagePath("other"), fallback: "Other" },
];

/** Featured grid on hub (first 10). */
export const AUTOPARTS_HOME_CATEGORIES = AUTOPARTS_PRIMARY_CATEGORIES.slice(0, 10);

export const AUTOPARTS_DRAWER_COLLAGE = [
  autopartsCategoryImagePath("braking"),
  autopartsCategoryImagePath("engine"),
  autopartsCategoryImagePath("tires"),
  autopartsCategoryImagePath("filters"),
];

export const AUTOPARTS_HERO_BANNER = "/autoparts/hero/parts-banner.jpg";
export const AUTOPARTS_VEHICLE_PHOTO = "/autoparts/hero/vehicle.jpg";

export function autopartsCategoryBySlug(slug: string): AutopartsPrimaryCategoryDef | undefined {
  return AUTOPARTS_PRIMARY_CATEGORIES.find((c) => c.slug === slug);
}
