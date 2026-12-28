/**
 * Flexa Wholesale — hybrid warehouse verification + public privacy helpers.
 * Evidence is always server-side. Clients cannot forge verification status.
 */
import { eq, sql } from "drizzle-orm";
import {
  db,
  usersTable,
  sellerIdentityProfilesTable,
  wholesaleWarehousesTable,
} from "@workspace/db";

export const WAREHOUSE_TYPES = ["commercial", "private"] as const;
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number];

export const ADDRESS_VISIBILITY = ["public", "private"] as const;
export type AddressVisibility = (typeof ADDRESS_VISIBILITY)[number];

/** Canonical statuses (lowercase). Legacy `under_review` maps to `manual_review`. */
export const WAREHOUSE_VERIFICATION_STATUSES = [
  "pending",
  "auto_review",
  "manual_review",
  "needs_information",
  "verified",
  "rejected",
  "suspended",
  // legacy alias kept for existing rows / clients
  "under_review",
] as const;

export type WarehouseVerificationStatus = (typeof WAREHOUSE_VERIFICATION_STATUSES)[number];

export type VerificationEvidence = {
  identityVerified: boolean;
  addressValidated: boolean;
  warehouseEvidenceVerified: boolean;
  ownershipOrUsageVerified: boolean;
  stockEvidenceVerified: boolean;
  duplicateConflict: boolean;
  fraudDetected: boolean;
  automatedChecksAvailable: boolean;
};

export type EvaluationResult = {
  status: WarehouseVerificationStatus;
  method: "automatic" | "manual";
  reason: string;
};

/** Country → allowed listing currencies (always includes USD). */
export const WAREHOUSE_COUNTRY_CURRENCIES: Record<string, string[]> = {
  haiti: ["USD", "HTG"],
  ht: ["USD", "HTG"],
  "dominican republic": ["USD", "DOP"],
  do: ["USD", "DOP"],
  "united states": ["USD"],
  us: ["USD"],
  usa: ["USD"],
  france: ["USD", "EUR"],
  fr: ["USD", "EUR"],
  canada: ["USD", "CAD"],
  ca: ["USD", "CAD"],
};

export function normalizeWarehouseStatus(raw: string | null | undefined): WarehouseVerificationStatus {
  const s = String(raw || "pending").toLowerCase().trim();
  if (s === "under_review") return "manual_review";
  if ((WAREHOUSE_VERIFICATION_STATUSES as readonly string[]).includes(s)) {
    return s as WarehouseVerificationStatus;
  }
  return "pending";
}

export function isWarehouseVerifiedForPublish(status: string | null | undefined, isActive = true): boolean {
  return isActive && normalizeWarehouseStatus(status) === "verified";
}

export function evaluateWarehouse(evidence: VerificationEvidence): EvaluationResult {
  if (evidence.fraudDetected || evidence.duplicateConflict) {
    return { status: "manual_review", method: "manual", reason: "RISK_DETECTED" };
  }
  if (!evidence.identityVerified) {
    return { status: "needs_information", method: "manual", reason: "IDENTITY_REQUIRED" };
  }
  if (!evidence.automatedChecksAvailable) {
    return { status: "manual_review", method: "manual", reason: "AUTOMATION_UNAVAILABLE" };
  }
  const eligible =
    evidence.addressValidated
    && evidence.warehouseEvidenceVerified
    && evidence.ownershipOrUsageVerified
    && evidence.stockEvidenceVerified;
  if (eligible) {
    return { status: "verified", method: "automatic", reason: "ALL_CHECKS_PASSED" };
  }
  return { status: "manual_review", method: "manual", reason: "ADDITIONAL_REVIEW_REQUIRED" };
}

/**
 * Depot create/update gate. Form completeness never self-verifies.
 * Identity + complete form → auto_review (sweep / admin). Otherwise manual_review.
 */
export function decideWarehouseCreateStatus(input: {
  complete: boolean;
  identityVerified?: boolean;
  fraudDetected?: boolean;
  duplicateConflict?: boolean;
}): EvaluationResult {
  if (input.fraudDetected || input.duplicateConflict) {
    return { status: "manual_review", method: "manual", reason: "RISK_DETECTED" };
  }
  if (input.complete && input.identityVerified) {
    return { status: "auto_review", method: "automatic", reason: "COMPLETE_PENDING_SWEEP" };
  }
  if (input.complete) {
    return { status: "manual_review", method: "manual", reason: "IDENTITY_OR_ADMIN_REQUIRED" };
  }
  return { status: "manual_review", method: "manual", reason: "INCOMPLETE_WAREHOUSE" };
}

export function emptyEvidence(partial?: Partial<VerificationEvidence>): VerificationEvidence {
  return {
    identityVerified: false,
    addressValidated: false,
    warehouseEvidenceVerified: false,
    ownershipOrUsageVerified: false,
    stockEvidenceVerified: false,
    duplicateConflict: false,
    fraudDetected: false,
    // No third-party address/ownership provider wired yet — force manual path.
    automatedChecksAvailable: false,
    ...partial,
  };
}

/** Server-side identity signal for warehouse evidence (Market KYC or seller IDV). */
export async function loadSellerIdentityVerified(userId: number): Promise<boolean> {
  const [user] = await db
    .select({ kycStatus: sql<string>`kyc_status` })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  if (String(user?.kycStatus || "").toLowerCase() === "approved") return true;

  try {
    const [seller] = await db
      .select({ identityStatus: sellerIdentityProfilesTable.identityStatus })
      .from(sellerIdentityProfilesTable)
      .where(eq(sellerIdentityProfilesTable.userId, userId))
      .limit(1);
    const st = String(seller?.identityStatus || "").toLowerCase();
    return st === "verified" || st === "approved";
  } catch {
    return false;
  }
}

export async function detectDuplicateWarehouse(input: {
  sellerId: number;
  country: string;
  city: string;
  address: string;
  excludeId?: number;
}): Promise<boolean> {
  const country = input.country.trim().toLowerCase();
  const city = input.city.trim().toLowerCase();
  const address = input.address.trim().toLowerCase();
  if (!country || !city || address.length < 3) return false;
  const rows = await db
    .select({ id: wholesaleWarehousesTable.id, sellerId: wholesaleWarehousesTable.sellerId })
    .from(wholesaleWarehousesTable)
    .where(sql`
      lower(${wholesaleWarehousesTable.country}) = ${country}
      AND lower(${wholesaleWarehousesTable.city}) = ${city}
      AND lower(${wholesaleWarehousesTable.address}) = ${address}
      AND ${wholesaleWarehousesTable.verificationStatus} IN ('verified', 'manual_review', 'under_review', 'auto_review', 'pending')
    `)
    .limit(5);
  return rows.some((r) => r.id !== input.excludeId && r.sellerId !== input.sellerId);
}

export function currenciesForWarehouseCountry(country: string): string[] {
  const key = country.trim().toLowerCase();
  if (WAREHOUSE_COUNTRY_CURRENCIES[key]) return WAREHOUSE_COUNTRY_CURRENCIES[key];
  if (["us", "united states", "united states of america"].includes(key)) return ["USD"];
  if (["ht", "haiti"].includes(key)) return ["USD", "HTG"];
  if (["ca", "canada"].includes(key)) return ["USD", "CAD"];
  if (["do", "dominican republic"].includes(key)) return ["USD", "DOP"];
  return ["USD"];
}

export function isCurrencyAllowedForCountry(country: string, currency: string): boolean {
  const allowed = currenciesForWarehouseCountry(country);
  return allowed.includes(String(currency || "").toUpperCase());
}

export function validateWholesalePublicationGate(input: {
  authenticatedSellerId: number;
  warehouseOwnerId: number;
  warehouseActive: boolean;
  warehouseStatus: string;
  inventoryWarehouseId: number;
  warehouseId: number;
  minimumOrderQuantity: number;
  stockQuantity: number;
  unitPriceMinorOrMajor: number;
}): { warehouseId: number; marketCountryOk: true } {
  if (input.warehouseOwnerId !== input.authenticatedSellerId) {
    throw Object.assign(new Error("ACCESS_DENIED"), { code: "ACCESS_DENIED", status: 403 });
  }
  if (!isWarehouseVerifiedForPublish(input.warehouseStatus, input.warehouseActive)) {
    throw Object.assign(new Error("WAREHOUSE_NOT_VERIFIED"), { code: "WAREHOUSE_NOT_VERIFIED", status: 400 });
  }
  if (input.inventoryWarehouseId !== input.warehouseId) {
    throw Object.assign(new Error("INVALID_WAREHOUSE"), { code: "INVALID_WAREHOUSE", status: 400 });
  }
  if (!Number.isSafeInteger(input.minimumOrderQuantity) || input.minimumOrderQuantity < 2) {
    throw Object.assign(new Error("INVALID_MINIMUM_QUANTITY"), { code: "INVALID_MINIMUM_QUANTITY", status: 400 });
  }
  if (!Number.isSafeInteger(input.stockQuantity) || input.stockQuantity < input.minimumOrderQuantity) {
    throw Object.assign(new Error("INSUFFICIENT_STOCK"), { code: "INSUFFICIENT_STOCK", status: 400 });
  }
  if (!(input.unitPriceMinorOrMajor > 0)) {
    throw Object.assign(new Error("INVALID_PRICE"), { code: "INVALID_PRICE", status: 400 });
  }
  return { warehouseId: input.warehouseId, marketCountryOk: true };
}

export function canDisplayWholesaleProduct(input: {
  buyerMarketCountry: string;
  warehouseCountry: string;
  warehouseActive: boolean;
  warehouseStatus: string;
  inventoryWarehouseId: number;
  warehouseId: number;
  minimumOrderQuantity: number;
  stockQuantity: number;
}): boolean {
  return (
    input.warehouseActive
    && normalizeWarehouseStatus(input.warehouseStatus) === "verified"
    && input.inventoryWarehouseId === input.warehouseId
    && input.warehouseCountry.trim().toLowerCase() === input.buyerMarketCountry.trim().toLowerCase()
    && input.minimumOrderQuantity >= 2
    && input.stockQuantity >= input.minimumOrderQuantity
  );
}

type WarehouseRow = typeof wholesaleWarehousesTable.$inferSelect;

/**
 * Public buyer serialization — never leak private street / GPS / docs.
 * Commercial + PUBLIC visibility may expose street + postal.
 */
export function serializePublicWarehouse(
  warehouse: WarehouseRow,
  sellerName?: string | null,
): Record<string, unknown> | null {
  const status = normalizeWarehouseStatus(warehouse.verificationStatus);
  if (!warehouse.isActive || status !== "verified") return null;

  const type = String((warehouse as any).warehouseType || "private").toLowerCase();
  const visibility = String((warehouse as any).addressVisibility || "private").toLowerCase();
  const exposeAddress = type === "commercial" && visibility === "public";

  const base: Record<string, unknown> = {
    id: warehouse.id,
    sellerId: warehouse.sellerId,
    sellerName: sellerName ?? null,
    name: warehouse.name,
    logoUrl: (warehouse as any).logoUrl ?? null,
    coverImageUrl: (warehouse as any).coverImageUrl ?? null,
    description: (warehouse as any).description ?? null,
    // Public catalog never exposes seller contact — chat / owner APIs only.
    email: null,
    phone: null,
    country: warehouse.country,
    region: warehouse.region,
    city: warehouse.city,
    acceptsCustomers: !!(warehouse as any).acceptsCustomers,
    warehouseType: type,
    addressVisibility: visibility,
    verificationStatus: "verified",
    isActive: true,
    photos: Array.isArray(warehouse.photos) ? warehouse.photos : [],
    // Never public:
    latitude: null,
    longitude: null,
    documents: [],
    verificationEvidence: null,
  };

  if (exposeAddress) {
    base.address = warehouse.address;
    base.postalCode = (warehouse as any).postalCode ?? null;
  } else {
    base.address = null;
    base.postalCode = null;
  }

  return base;
}

/** Owner/admin full payload (confidential). */
export function serializeOwnerWarehouse(
  warehouse: WarehouseRow,
  sellerName?: string | null,
  extras?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    id: warehouse.id,
    sellerId: warehouse.sellerId,
    sellerName: sellerName ?? null,
    name: warehouse.name,
    country: warehouse.country,
    region: warehouse.region,
    city: warehouse.city,
    address: warehouse.address,
    postalCode: (warehouse as any).postalCode ?? null,
    placeId: (warehouse as any).placeId ?? null,
    addressSource: (warehouse as any).addressSource ?? "manual",
    email: (warehouse as any).email ?? null,
    phone: (warehouse as any).phone ?? null,
    coverImageUrl: (warehouse as any).coverImageUrl ?? null,
    description: (warehouse as any).description ?? null,
    latitude: warehouse.latitude,
    longitude: warehouse.longitude,
    photos: Array.isArray(warehouse.photos) ? warehouse.photos : [],
    logoUrl: (warehouse as any).logoUrl ?? null,
    warehouseType: String((warehouse as any).warehouseType || "private"),
    addressVisibility: String((warehouse as any).addressVisibility || "private"),
    acceptsCustomers: !!(warehouse as any).acceptsCustomers,
    documents: Array.isArray((warehouse as any).documents) ? (warehouse as any).documents : [],
    verificationStatus: normalizeWarehouseStatus(warehouse.verificationStatus),
    verificationMethod: (warehouse as any).verificationMethod ?? null,
    verificationReason: (warehouse as any).verificationReason ?? null,
    verificationEvidence: (warehouse as any).verificationEvidence ?? null,
    verifiedAt: warehouse.verifiedAt?.toISOString() ?? null,
    isActive: warehouse.isActive,
    rejectionReason: warehouse.rejectionReason,
    createdAt: warehouse.createdAt.toISOString(),
    updatedAt: warehouse.updatedAt.toISOString(),
    ...extras,
  };
}

export function parseWarehouseType(raw: unknown): WarehouseType {
  const v = String(raw || "private").toLowerCase();
  return v === "commercial" ? "commercial" : "private";
}

export function parseAddressVisibility(raw: unknown): AddressVisibility {
  const v = String(raw || "private").toLowerCase();
  return v === "public" ? "public" : "private";
}

/** Round GPS for public map pins — never expose exact street-level coords. */
export function roundMapCoord(value: number, places = 3): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

/**
 * Approximate city centroids for map fallback when a depot has address but no GPS.
 * Used only by map-pins — not by serializePublicWarehouse.
 */
const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  "haiti|port-au-prince": { lat: 18.5944, lng: -72.3074 },
  "haiti|port au prince": { lat: 18.5944, lng: -72.3074 },
  "haiti|potoprens": { lat: 18.5944, lng: -72.3074 },
  "haiti|delmas": { lat: 18.5435, lng: -72.3 },
  "haiti|petion-ville": { lat: 18.5125, lng: -72.2853 },
  "haiti|pétion-ville": { lat: 18.5125, lng: -72.2853 },
  "haiti|petionville": { lat: 18.5125, lng: -72.2853 },
  "haiti|carrefour": { lat: 18.541, lng: -72.399 },
  "haiti|cap-haitien": { lat: 19.7596, lng: -72.2042 },
  "haiti|cap haitien": { lat: 19.7596, lng: -72.2042 },
  "dominican republic|santo domingo": { lat: 18.4861, lng: -69.9312 },
  "usa|miami": { lat: 25.7617, lng: -80.1918 },
  "united states|miami": { lat: 25.7617, lng: -80.1918 },
};

function canonMapKey(country: string, city: string): string {
  const c = String(country || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const cityKey = String(city || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const countryKey =
    c === "ht" || c === "haiti"
      ? "haiti"
      : ["do", "dom", "dominican republic", "republica dominicana", "dominicana"].includes(c)
        ? "dominican republic"
        : ["us", "usa", "united states"].includes(c)
          ? "usa"
          : c;
  return `${countryKey}|${cityKey}`;
}

function jitterFromId(id: number): { dLat: number; dLng: number } {
  // ~±0.01° (~1 km) so same-city pins do not stack exactly.
  const a = ((id * 9301 + 49297) % 233280) / 233280;
  const b = ((id * 49297 + 9301) % 233280) / 233280;
  return { dLat: (a - 0.5) * 0.02, dLng: (b - 0.5) * 0.02 };
}

/**
 * Map-only public pin — rounded GPS when stored, else city centroid + jitter.
 * Never includes street, docs, or exact unrounded coords.
 */
export function serializeMapPin(
  warehouse: WarehouseRow,
  sellerName?: string | null,
): Record<string, unknown> | null {
  const status = normalizeWarehouseStatus(warehouse.verificationStatus);
  if (!warehouse.isActive || status !== "verified") return null;

  let lat =
    typeof warehouse.latitude === "number" && Number.isFinite(warehouse.latitude)
      ? warehouse.latitude
      : null;
  let lng =
    typeof warehouse.longitude === "number" && Number.isFinite(warehouse.longitude)
      ? warehouse.longitude
      : null;
  let approx = false;

  const privatePin =
    String(warehouse.warehouseType || "").toLowerCase() === "private"
    || String(warehouse.addressVisibility || "").toLowerCase() !== "public";

  if (privatePin || lat == null || lng == null) {
    const centroid = CITY_CENTROIDS[canonMapKey(warehouse.country, warehouse.city)];
    if (!centroid) {
      if (lat == null || lng == null) return null;
      const j = jitterFromId(warehouse.id);
      lat = lat + j.dLat;
      lng = lng + j.dLng;
      approx = true;
    } else {
      const j = jitterFromId(warehouse.id);
      lat = centroid.lat + j.dLat;
      lng = centroid.lng + j.dLng;
      approx = true;
    }
  }

  return {
    id: warehouse.id,
    sellerId: warehouse.sellerId,
    sellerName: sellerName ?? null,
    name: warehouse.name,
    country: warehouse.country,
    city: warehouse.city,
    latitude: roundMapCoord(lat),
    longitude: roundMapCoord(lng),
    approximate: approx,
  };
}
