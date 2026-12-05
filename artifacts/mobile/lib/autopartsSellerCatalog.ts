/**
 * Flexa Auto Parts seller onboarding catalogs (specialties, brands, types).
 * Keep slugs stable — stored on autoparts_stores jsonb profile fields.
 */

export type AutopartsBusinessTypeId =
  | "individual_seller"
  | "parts_shop"
  | "distributor"
  | "importer"
  | "authorized_dealer";

export const AUTOPARTS_BUSINESS_TYPES: Array<{
  id: AutopartsBusinessTypeId;
  labelKey: string;
  icon: "user" | "home" | "truck" | "package" | "award";
}> = [
  { id: "individual_seller", labelKey: "autoparts_bizIndividual", icon: "user" },
  { id: "parts_shop", labelKey: "autoparts_bizPartsShop", icon: "home" },
  { id: "distributor", labelKey: "autoparts_bizDistributor", icon: "truck" },
  { id: "importer", labelKey: "autoparts_bizImporter", icon: "package" },
  { id: "authorized_dealer", labelKey: "autoparts_bizAuthorizedDealer", icon: "award" },
];

export const AUTOPARTS_SPECIALTIES: Array<{ slug: string; labelKey: string; icon: string }> = [
  { slug: "engine", labelKey: "autoparts_specEngine", icon: "⚙️" },
  { slug: "transmission", labelKey: "autoparts_specTransmission", icon: "🔧" },
  { slug: "braking", labelKey: "autoparts_specBraking", icon: "🛑" },
  { slug: "suspension", labelKey: "autoparts_specSuspension", icon: "🛞" },
  { slug: "electrical", labelKey: "autoparts_specElectrical", icon: "⚡" },
  { slug: "batteries", labelKey: "autoparts_specBatteries", icon: "🔋" },
  { slug: "tires-wheels", labelKey: "autoparts_specTires", icon: "⭕" },
  { slug: "body", labelKey: "autoparts_specBody", icon: "🚗" },
  { slug: "filters-lubricants", labelKey: "autoparts_specFilters", icon: "🛢️" },
  { slug: "accessories", labelKey: "autoparts_specAccessories", icon: "✨" },
  { slug: "motorcycle", labelKey: "autoparts_specMotorcycle", icon: "🏍️" },
  { slug: "heavy-duty", labelKey: "autoparts_specHeavyDuty", icon: "🚛" },
];

export const AUTOPARTS_VEHICLE_TYPES: Array<{ slug: string; labelKey: string }> = [
  { slug: "passenger", labelKey: "autoparts_vehPassenger" },
  { slug: "suv", labelKey: "autoparts_vehSuv" },
  { slug: "pickup", labelKey: "autoparts_vehPickup" },
  { slug: "van", labelKey: "autoparts_vehVan" },
  { slug: "motorcycle", labelKey: "autoparts_vehMotorcycle" },
  { slug: "truck", labelKey: "autoparts_vehTruck" },
  { slug: "bus", labelKey: "autoparts_vehBus" },
  { slug: "agricultural", labelKey: "autoparts_vehAgricultural" },
];

export const AUTOPARTS_PARTS_CONDITIONS: Array<{ slug: string; labelKey: string }> = [
  { slug: "new", labelKey: "autoparts_condNew" },
  { slug: "used", labelKey: "autoparts_condUsed" },
  { slug: "refurbished", labelKey: "autoparts_condRefurbished" },
  { slug: "oem", labelKey: "autoparts_condOem" },
  { slug: "aftermarket", labelKey: "autoparts_condAftermarket" },
];

/** Common brands for multi-select (searchable). Not an exclusive catalog. */
export const AUTOPARTS_VEHICLE_BRANDS: string[] = [
  "Toyota",
  "Honda",
  "Nissan",
  "Ford",
  "Chevrolet",
  "Hyundai",
  "Kia",
  "Mazda",
  "Mitsubishi",
  "Suzuki",
  "BMW",
  "Mercedes-Benz",
  "Volkswagen",
  "Audi",
  "Jeep",
  "Ram",
  "GMC",
  "Dodge",
  "Lexus",
  "Subaru",
  "Peugeot",
  "Renault",
  "Isuzu",
  "Hino",
  "Volvo",
  "Other",
];

export const AUTOPARTS_REGISTRATION_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "additional_info_required",
  "approved",
  "rejected",
  "suspended",
] as const;

export type AutopartsRegistrationStatus = (typeof AUTOPARTS_REGISTRATION_STATUSES)[number];
