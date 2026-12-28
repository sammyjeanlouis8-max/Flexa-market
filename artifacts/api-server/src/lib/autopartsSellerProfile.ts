/** Allowlists for autoparts seller onboarding profile fields (server-side). */

const SPECIALTIES = new Set([
  "engine",
  "transmission",
  "braking",
  "suspension",
  "electrical",
  "batteries",
  "tires-wheels",
  "body",
  "filters-lubricants",
  "accessories",
  "motorcycle",
  "heavy-duty",
]);

const VEHICLE_TYPES = new Set([
  "passenger",
  "suv",
  "pickup",
  "van",
  "motorcycle",
  "truck",
  "bus",
  "agricultural",
]);

const PARTS_CONDITIONS = new Set(["new", "used", "refurbished", "oem", "aftermarket"]);

const BUSINESS_TYPES = new Set([
  "individual_seller",
  "parts_shop",
  "distributor",
  "importer",
  "authorized_dealer",
]);

export function sanitizeStringList(raw: unknown, max = 40, maxLen = 60): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const s = String(item || "").trim().slice(0, maxLen);
    if (!s || seen.has(s.toLowerCase())) continue;
    seen.add(s.toLowerCase());
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizeSpecialtySlugs(raw: unknown): string[] {
  return sanitizeStringList(raw, 12, 40).filter((s) => SPECIALTIES.has(s));
}

export function sanitizeVehicleTypes(raw: unknown): string[] {
  return sanitizeStringList(raw, 12, 40).filter((s) => VEHICLE_TYPES.has(s));
}

export function sanitizePartsConditions(raw: unknown): string[] {
  return sanitizeStringList(raw, 8, 40).filter((s) => PARTS_CONDITIONS.has(s));
}

export function sanitizeVehicleBrands(raw: unknown): string[] {
  return sanitizeStringList(raw, 40, 60);
}

export function sanitizeBusinessType(raw: unknown, fallback = "parts_shop"): string {
  const s = String(raw || "").trim().slice(0, 40);
  return BUSINESS_TYPES.has(s) ? s : fallback;
}

export const AUTOPARTS_SUBSCRIPTION = {
  freeTrialDays: 30,
  paymentGraceDays: 7,
  freeTrialStartsOn: "first_eligible_listing_publish" as const,
};
