/**
 * Shared Flexa Wholesale warehouse create/update validation.
 * Mirrored in mobile + marketplace clients for client-side checks.
 */

export interface WarehouseInput {
  name: string;
  country: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  description?: string;
  photos?: string[];
}

export type WarehouseValidationResult = {
  valid: boolean;
  data: {
    name: string;
    country: string;
    city: string;
    address: string;
    email: string;
    phone: string;
  };
  errors: Record<string, string>;
};

export const WAREHOUSE_COUNTRY_ISO: Record<string, string> = {
  Haiti: "HT",
  USA: "US",
  "Dominican Republic": "DO",
  Canada: "CA",
  Mexico: "MX",
  Brazil: "BR",
  Chile: "CL",
  "United Kingdom": "GB",
  Germany: "DE",
  "South Africa": "ZA",
  India: "IN",
  Philippines: "PH",
  Australia: "AU",
  Jamaica: "JM",
  Italy: "IT",
  Netherlands: "NL",
  Belgium: "BE",
  Switzerland: "CH",
  Portugal: "PT",
  Sweden: "SE",
  Norway: "NO",
  "United Arab Emirates": "AE",
  "Saudi Arabia": "SA",
  Japan: "JP",
  "South Korea": "KR",
  Kenya: "KE",
  Ghana: "GH",
  Bahamas: "BS",
  "Trinidad and Tobago": "TT",
  Barbados: "BB",
  "Puerto Rico": "PR",
};

const POSTAL_REQUIRED = new Set(["USA", "Canada", "United Kingdom", "Germany", "Australia"]);

export function normalizeWarehouseCountry(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim().toLowerCase();
  if (!input) return null;

  const aliases: Record<string, string> = {
    "united states": "USA",
    "united states of america": "USA",
    us: "USA",
    usa: "USA",
    uk: "United Kingdom",
    gb: "United Kingdom",
    ht: "Haiti",
    haiti: "Haiti",
    "haïti": "Haiti",
    do: "Dominican Republic",
    ca: "Canada",
  };

  if (aliases[input]) return aliases[input];

  const match = Object.entries(WAREHOUSE_COUNTRY_ISO).find(
    ([name, iso]) => name.toLowerCase() === input || iso.toLowerCase() === input,
  );

  return match?.[0] ?? null;
}

export function validateCoordinates(
  latitude: number | null,
  longitude: number | null,
): boolean {
  if (latitude === null && longitude === null) {
    return true;
  }

  return (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function postalRequiredForCountry(country: string): boolean {
  const normalized = normalizeWarehouseCountry(country) || country;
  return POSTAL_REQUIRED.has(normalized);
}

const POSTAL_PATTERNS: Record<string, RegExp> = {
  USA: /^\d{5}(-\d{4})?$/,
  Canada: /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z][ -]?\d[ABCEGHJ-NPRSTV-Z]\d$/i,
  "United Kingdom": /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i,
  Germany: /^\d{5}$/,
  Australia: /^\d{4}$/,
  Haiti: /^\d{4}$/,
  France: /^\d{5}$/,
};

export function normalizePostalForCountry(country: string, postalCode: string): string {
  const postal = String(postalCode ?? "").trim();
  if (!postal) return "";
  if (normalizeWarehouseCountry(country) === "Haiti") {
    return postal.replace(/^HT[\s-]*/i, "").replace(/[\s-]/g, "");
  }
  return postal;
}

export function postalCodeError(country: string, postalCode: string): string | null {
  const postal = normalizePostalForCountry(country, postalCode);
  if (postal.length > 20) return "INVALID_POSTAL_CODE";
  if (!postal) return null;

  const normalizedCountry = normalizeWarehouseCountry(country);
  if (!normalizedCountry) {
    return "INVALID_COUNTRY";
  }

  const pattern = POSTAL_PATTERNS[normalizedCountry];
  if (pattern && !pattern.test(postal)) return "INVALID_POSTAL_CODE";
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-]{0,19}$/.test(postal)) return "INVALID_POSTAL_CODE";
  return null;
}

export function validateWarehouseAddress(input: Record<string, unknown>) {
  const countryRaw = typeof input.country === "string" ? input.country.trim() : "";
  const country = countryRaw.toUpperCase();
  const address = typeof input.address === "string" ? input.address.trim() : "";
  const postalCode = typeof input.postalCode === "string" ? input.postalCode.trim() : "";
  const errors: Record<string, string> = {};

  const normalizedCountry = normalizeWarehouseCountry(countryRaw);
  const isoOk = /^[A-Z]{2}$/.test(country);

  if (!normalizedCountry) {
    errors.country = "INVALID_COUNTRY";
  }

  if (address.length < 5 || address.length > 300) {
    errors.address = "INVALID_ADDRESS";
  }

  const postalCountry = normalizedCountry || countryRaw;
  const postalErr = postalCodeError(postalCountry, postalCode);
  if (postalErr) errors.postalCode = postalErr;

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    data: {
      country: normalizedCountry || countryRaw,
      address,
      postalCode,
    },
  };
}

/** Normalize international phone: strip spaces/dashes/parens; keep leading +. */
export function normalizeWarehousePhone(raw: unknown): string {
  return String(raw ?? "").replace(/[\s()-]/g, "");
}

export function validateWarehouse(
  body: Record<string, unknown>,
  opts?: { requireContact?: boolean },
): WarehouseValidationResult {
  const requireContact = opts?.requireContact !== false;
  const rawCountry = String(body.country ?? "").trim();
  const data = {
    name: String(body.name ?? "").trim(),
    country: normalizeWarehouseCountry(rawCountry) || rawCountry,
    city: String(body.city ?? "").trim(),
    address: String(body.address ?? "").trim(),
    email: String(body.email ?? "").trim().toLowerCase(),
    phone: normalizeWarehousePhone(body.phone),
  };

  const errors: Record<string, string> = {};

  if (data.name.length < 2 || data.name.length > 120) {
    errors.name = "INVALID_NAME";
  }

  if (!normalizeWarehouseCountry(rawCountry)) {
    errors.country = "INVALID_COUNTRY";
  }

  if (data.city.length > 80) {
    errors.city = "INVALID_CITY";
  }

  if (!data.address || data.address.length < 5 || data.address.length > 300) {
    errors.address = "INVALID_ADDRESS";
  }

  // Missing postal is allowed until address resolution can fill it.
  const postalErr = postalCodeError(data.country, String(body.postalCode ?? ""));
  if (postalErr) errors.postalCode = postalErr;

  if (requireContact) {
    if (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      errors.email = "INVALID_EMAIL";
    }
    if (!/^\+[1-9]\d{7,14}$/.test(data.phone)) {
      errors.phone = "INVALID_PHONE";
    }
  } else {
    if (data.email && (data.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email))) {
      errors.email = "INVALID_EMAIL";
    }
    if (data.phone && !/^\+[1-9]\d{7,14}$/.test(data.phone)) {
      errors.phone = "INVALID_PHONE";
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    data,
    errors,
  };
}

/** Incomplete new warehouses must not auto-verify. */
export function isWarehouseCompleteForAutoApprove(row: {
  name?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
}): boolean {
  const city = String(row.city ?? "").trim();
  if (!city) return false;
  const check = validateWarehouse(
    {
      name: row.name ?? "",
      country: row.country ?? "",
      city,
      address: row.address ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
    },
    { requireContact: true },
  );
  return check.valid;
}
