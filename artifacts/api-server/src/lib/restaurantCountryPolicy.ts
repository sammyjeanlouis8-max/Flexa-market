/**
 * Flexa Restaurant regulatory country policy.
 * Default-deny: no country is publicly active until Super Admin sets status=approved + enabled.
 * US and Canada ship as disabled. Haiti is the authorized public launch market.
 */

export const RESTAURANT_COMPLIANCE_STATUSES = [
  "not_reviewed",
  "under_review",
  "approved",
  "restricted",
  "suspended",
] as const;

export type RestaurantComplianceStatus = (typeof RESTAURANT_COMPLIANCE_STATUSES)[number];

export type RestaurantBusinessCategory = "traditional" | "food_truck" | "home_kitchen" | "catering" | "other";

export type RestaurantCountryAvailabilityRow = {
  countryCode: string;
  countryName: string;
  status: RestaurantComplianceStatus;
  enabled: boolean;
  restaurantsEnabled: boolean;
  foodTrucksEnabled: boolean;
  homeKitchensEnabled: boolean;
  cateringEnabled: boolean;
  requiredLicensesNote: string;
  foodSafetyRequirementsNote: string;
  regulatoryReviewNotes: string;
  approvalDocumentUrl: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  suspensionReason: string | null;
  updatedAt?: string | null;
};

/** Canonical ISO-ish codes used in restaurant country policy. */
export function normalizeRestaurantCountryCode(raw: string | null | undefined): string {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  const map: Record<string, string> = {
    us: "US",
    usa: "US",
    "united states": "US",
    "united states of america": "US",
    america: "US",
    "u.s.": "US",
    "u.s.a.": "US",
    "états-unis": "US",
    "peyi azini": "US",
    peyi_azini: "US",
    ca: "CA",
    canada: "CA",
    can: "CA",
    ht: "HT",
    haiti: "HT",
    haïti: "HT",
    ayiti: "HT",
    hti: "HT",
    do: "DO",
    "dominican republic": "DO",
    mx: "MX",
    mexico: "MX",
    br: "BR",
    brazil: "BR",
    jm: "JM",
    jamaica: "JM",
  };
  if (map[s]) return map[s];
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  // Title-case country names → best-effort code from known list
  for (const [k, v] of Object.entries(map)) {
    if (k === s) return v;
  }
  return s.toUpperCase().slice(0, 8);
}

export function countryDisplayName(code: string): string {
  const map: Record<string, string> = {
    US: "United States",
    CA: "Canada",
    HT: "Haiti",
    DO: "Dominican Republic",
    MX: "Mexico",
    BR: "Brazil",
    JM: "Jamaica",
  };
  return map[code] || code;
}

/** Hard-coded seed — never auto-activates. */
export const RESTAURANT_COUNTRY_DEFAULTS: RestaurantCountryAvailabilityRow[] = [
  {
    countryCode: "US",
    countryName: "United States",
    status: "suspended",
    enabled: false,
    restaurantsEnabled: false,
    foodTrucksEnabled: false,
    homeKitchensEnabled: false,
    cateringEnabled: false,
    requiredLicensesNote: "US food-service licensing varies by state/locality. Not authorized for Flexa Restaurant.",
    foodSafetyRequirementsNote: "Not reviewed for Flexa Restaurant public operation.",
    regulatoryReviewNotes: "Default disabled — no regulatory approval recorded.",
    approvalDocumentUrl: null,
    approvedAt: null,
    suspendedAt: null,
    suspensionReason: "Default policy: United States is disabled for Flexa Restaurant.",
  },
  {
    countryCode: "CA",
    countryName: "Canada",
    status: "suspended",
    enabled: false,
    restaurantsEnabled: false,
    foodTrucksEnabled: false,
    homeKitchensEnabled: false,
    cateringEnabled: false,
    requiredLicensesNote: "Canadian food-service licensing varies by province. Not authorized for Flexa Restaurant.",
    foodSafetyRequirementsNote: "Not reviewed for Flexa Restaurant public operation.",
    regulatoryReviewNotes: "Default disabled — no regulatory approval recorded.",
    approvalDocumentUrl: null,
    approvedAt: null,
    suspendedAt: null,
    suspensionReason: "Default policy: Canada is disabled for Flexa Restaurant.",
  },
  {
    countryCode: "HT",
    countryName: "Haiti",
    status: "approved",
    enabled: true,
    restaurantsEnabled: true,
    foodTrucksEnabled: true,
    homeKitchensEnabled: true,
    cateringEnabled: true,
    requiredLicensesNote: "Businesses remain responsible for applicable Haitian food-service / home-kitchen requirements.",
    foodSafetyRequirementsNote: "Identity verified badge is not a food-safety certification by Flexa Market.",
    regulatoryReviewNotes: "Public launch market — activated for Flexa Restaurant discovery.",
    approvalDocumentUrl: null,
    approvedAt: null,
    suspendedAt: null,
    suspensionReason: null,
  },
];

export function defaultCountryRow(countryCodeOrName: string): RestaurantCountryAvailabilityRow {
  const code = normalizeRestaurantCountryCode(countryCodeOrName);
  const seeded = RESTAURANT_COUNTRY_DEFAULTS.find((r) => r.countryCode === code);
  if (seeded) return { ...seeded };
  return {
    countryCode: code || "UNKNOWN",
    countryName: countryDisplayName(code) || String(countryCodeOrName || "Unknown"),
    status: "not_reviewed",
    enabled: false,
    restaurantsEnabled: false,
    foodTrucksEnabled: false,
    homeKitchensEnabled: false,
    cateringEnabled: false,
    requiredLicensesNote: "",
    foodSafetyRequirementsNote: "",
    regulatoryReviewNotes: "Default-deny: no Super Admin regulatory approval recorded.",
    approvalDocumentUrl: null,
    approvedAt: null,
    suspendedAt: null,
    suspensionReason: null,
  };
}

/**
 * Issue #908: only the existing Haiti rollout is eligible for public operation.
 * This is platform policy, NOT a finding that home food is illegal elsewhere.
 * New markets require a separately reviewed compliance release (including
 * state/province, permits and merchant consent); DB flags alone cannot activate.
 */
export function isRestaurantMarketCleared(country: string | null | undefined): boolean {
  return normalizeRestaurantCountryCode(country) === "HT";
}

export function isHomeKitchenBusinessType(type: string | null | undefined): boolean {
  const value = String(type || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ["home", "home_kitchen", "homekitchen", "kitchen_house", "kitchenhouse", "home_kitchens"].includes(value);
}

export function isHomeKitchenMarketAllowed(country: string | null | undefined): boolean {
  return isRestaurantMarketCleared(country);
}

/** Public marketplace activation — requires explicit approved + enabled. */
export function isCountryPubliclyActive(row: RestaurantCountryAvailabilityRow | null | undefined): boolean {
  if (!row) return false;
  return isRestaurantMarketCleared(row.countryCode) && row.enabled === true && row.status === "approved";
}

export function isBusinessCategoryEnabled(
  row: RestaurantCountryAvailabilityRow | null | undefined,
  businessType: string,
): boolean {
  if (!row || !isCountryPubliclyActive(row)) return false;
  const t = String(businessType || "").toLowerCase().replace(/[\s-]+/g, "_");
  if (t === "food_truck" || t === "foodtruck" || t === "truck") return row.foodTrucksEnabled;
  if (isHomeKitchenBusinessType(t)) return isHomeKitchenMarketAllowed(row.countryCode) && row.homeKitchensEnabled;
  if (t === "catering") return row.cateringEnabled;
  return row.restaurantsEnabled;
}

/**
 * Whether a jurisdiction may accept new registrations / publications / orders
 * for the general public (not Super Admin preview bypass).
 */
export function assertCountryAllowsPublicOps(
  row: RestaurantCountryAvailabilityRow | null | undefined,
  opts?: { businessType?: string },
): { ok: true } | { ok: false; error: string; code: string } {
  const effective = row || defaultCountryRow("");
  if (!isRestaurantMarketCleared(effective.countryCode)) {
    return { ok: false, code: effective.status === "suspended" ? "COUNTRY_DISABLED" : "COUNTRY_NOT_REVIEWED", error: `Flexa Restaurant is not cleared for public operations in ${effective.countryName}.` };
  }
  if (effective.status === "suspended" || (!effective.enabled && effective.status !== "approved")) {
    return {
      ok: false,
      code: "COUNTRY_DISABLED",
      error: `Flexa Restaurant is not available in ${effective.countryName}. Regulatory approval has not been granted.`,
    };
  }
  if (effective.status !== "approved" || !effective.enabled) {
    return {
      ok: false,
      code: "COUNTRY_PENDING",
      error: `Flexa Restaurant is pending regulatory approval in ${effective.countryName} and is not publicly available.`,
    };
  }
  if (opts?.businessType && !isBusinessCategoryEnabled(effective, opts.businessType)) {
    return {
      ok: false,
      code: "CATEGORY_DISABLED",
      error: `This business category is not enabled for Flexa Restaurant in ${effective.countryName}.`,
    };
  }
  return { ok: true };
}

/** Merge DB row over defaults (DB wins when present). */
export function mergeCountryRow(
  dbRow: Partial<RestaurantCountryAvailabilityRow> & { countryCode: string },
): RestaurantCountryAvailabilityRow {
  const base = defaultCountryRow(dbRow.countryCode);
  return {
    ...base,
    ...dbRow,
    countryCode: normalizeRestaurantCountryCode(dbRow.countryCode || base.countryCode),
    countryName: dbRow.countryName || base.countryName,
    status: (dbRow.status as RestaurantComplianceStatus) || base.status,
    enabled: dbRow.enabled ?? base.enabled,
    restaurantsEnabled: dbRow.restaurantsEnabled ?? base.restaurantsEnabled,
    foodTrucksEnabled: dbRow.foodTrucksEnabled ?? base.foodTrucksEnabled,
    homeKitchensEnabled: isHomeKitchenMarketAllowed(base.countryCode) && (dbRow.homeKitchensEnabled ?? base.homeKitchensEnabled),
    cateringEnabled: dbRow.cateringEnabled ?? base.cateringEnabled,
  };
}

/** A status string alone is not evidence of a reviewed mandatory document. */
export function isVerifiedComplianceDocument(
  doc: { status: string; storageKey: string; verifiedAt: Date | null; verifiedBy: number | null; expiresAt: Date | null },
  now = Date.now(),
): boolean {
  return doc.status === "verified" && !!doc.storageKey.trim()
    && Number.isInteger(doc.verifiedBy) && Number(doc.verifiedBy) > 0
    && !!doc.verifiedAt && Number.isFinite(doc.verifiedAt.getTime())
    && doc.verifiedAt.getTime() <= now
    && (!doc.expiresAt || doc.expiresAt.getTime() > now);
}
