/**
 * Bundled Auto Parts category photographs for native (Expo).
 * Slugs must stay aligned with api-server autopartsCategoriesCatalog.
 */

export type AutopartsCategoryTile = {
  slug: string;
  labelKey: string;
  fallback: string;
  photo: number;
};

export const AUTOPARTS_CATEGORY_PHOTOS: Record<string, number> = {
  braking: require("../assets/autoparts/categories/braking.jpg"),
  suspension: require("../assets/autoparts/categories/suspension.jpg"),
  batteries: require("../assets/autoparts/categories/batteries.jpg"),
  lubricants: require("../assets/autoparts/categories/lubricants.jpg"),
  tires: require("../assets/autoparts/categories/tires.jpg"),
  filters: require("../assets/autoparts/categories/filters.jpg"),
  lighting: require("../assets/autoparts/categories/lighting.jpg"),
  electrical: require("../assets/autoparts/categories/electrical.jpg"),
  engine: require("../assets/autoparts/categories/engine.jpg"),
  accessories: require("../assets/autoparts/categories/accessories.jpg"),
  body: require("../assets/autoparts/categories/body.jpg"),
  interior: require("../assets/autoparts/categories/interior.jpg"),
  tools: require("../assets/autoparts/categories/tools.jpg"),
  cooling: require("../assets/autoparts/categories/cooling.jpg"),
  transmission: require("../assets/autoparts/categories/transmission.jpg"),
  exhaust: require("../assets/autoparts/categories/exhaust.jpg"),
  steering: require("../assets/autoparts/categories/steering.jpg"),
  fuel: require("../assets/autoparts/categories/fuel.jpg"),
  wipers: require("../assets/autoparts/categories/wipers.jpg"),
  other: require("../assets/autoparts/categories/other.jpg"),
};

export const AUTOPARTS_HERO_BANNER = require("../assets/autoparts/hero/parts-banner.jpg");
export const AUTOPARTS_VEHICLE_PHOTO = require("../assets/autoparts/hero/vehicle.jpg");

export const AUTOPARTS_PRIMARY_CATEGORIES: AutopartsCategoryTile[] = [
  { slug: "braking", labelKey: "autoparts_catBrakes", fallback: "Brakes", photo: AUTOPARTS_CATEGORY_PHOTOS.braking },
  { slug: "suspension", labelKey: "autoparts_catSuspension", fallback: "Suspension", photo: AUTOPARTS_CATEGORY_PHOTOS.suspension },
  { slug: "batteries", labelKey: "autoparts_catBatteries", fallback: "Batteries", photo: AUTOPARTS_CATEGORY_PHOTOS.batteries },
  { slug: "lubricants", labelKey: "autoparts_catLubricants", fallback: "Lubricants", photo: AUTOPARTS_CATEGORY_PHOTOS.lubricants },
  { slug: "tires", labelKey: "autoparts_catTires", fallback: "Tires & Wheels", photo: AUTOPARTS_CATEGORY_PHOTOS.tires },
  { slug: "filters", labelKey: "autoparts_catFilters", fallback: "Filters", photo: AUTOPARTS_CATEGORY_PHOTOS.filters },
  { slug: "lighting", labelKey: "autoparts_catLighting", fallback: "Lighting", photo: AUTOPARTS_CATEGORY_PHOTOS.lighting },
  { slug: "electrical", labelKey: "autoparts_catElectrical", fallback: "Electrical", photo: AUTOPARTS_CATEGORY_PHOTOS.electrical },
  { slug: "engine", labelKey: "autoparts_catEngine", fallback: "Engine Parts", photo: AUTOPARTS_CATEGORY_PHOTOS.engine },
  { slug: "accessories", labelKey: "autoparts_catAccessories", fallback: "Accessories", photo: AUTOPARTS_CATEGORY_PHOTOS.accessories },
  { slug: "body", labelKey: "autoparts_catBody", fallback: "Body Parts", photo: AUTOPARTS_CATEGORY_PHOTOS.body },
  { slug: "interior", labelKey: "autoparts_catInterior", fallback: "Interior", photo: AUTOPARTS_CATEGORY_PHOTOS.interior },
  { slug: "tools", labelKey: "autoparts_catTools", fallback: "Tools", photo: AUTOPARTS_CATEGORY_PHOTOS.tools },
  { slug: "cooling", labelKey: "autoparts_catCooling", fallback: "Cooling System", photo: AUTOPARTS_CATEGORY_PHOTOS.cooling },
  { slug: "transmission", labelKey: "autoparts_catTransmission", fallback: "Transmission", photo: AUTOPARTS_CATEGORY_PHOTOS.transmission },
  { slug: "exhaust", labelKey: "autoparts_catExhaust", fallback: "Exhaust", photo: AUTOPARTS_CATEGORY_PHOTOS.exhaust },
  { slug: "steering", labelKey: "autoparts_catSteering", fallback: "Steering", photo: AUTOPARTS_CATEGORY_PHOTOS.steering },
  { slug: "fuel", labelKey: "autoparts_catFuel", fallback: "Fuel System", photo: AUTOPARTS_CATEGORY_PHOTOS.fuel },
  { slug: "wipers", labelKey: "autoparts_catWipers", fallback: "Wipers", photo: AUTOPARTS_CATEGORY_PHOTOS.wipers },
  { slug: "other", labelKey: "autoparts_catOther", fallback: "Other", photo: AUTOPARTS_CATEGORY_PHOTOS.other },
];

export const AUTOPARTS_HOME_CATEGORIES = AUTOPARTS_PRIMARY_CATEGORIES.slice(0, 10);
