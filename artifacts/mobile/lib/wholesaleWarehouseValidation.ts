/**
 * Shared Flexa Wholesale warehouse create/update validation (mobile mirror).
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

export function normalizeWarehousePhone(raw: unknown): string {
  return String(raw ?? "").replace(/[\s()-]/g, "");
}

function normalizeWarehousePostal(country: string, postalCode: string): string {
  const postal = postalCode.trim();
  if (/^(haiti|haïti|ht)$/i.test(country.trim())) {
    return postal.replace(/^HT[\s-]*/i, "").replace(/[\s-]/g, "");
  }
  return postal;
}

function warehousePostalInvalid(country: string, postal: string): boolean {
  const key = country.trim().toLowerCase();
  if ((key === "haiti" || key === "haïti" || key === "ht") && !/^\d{4}$/.test(postal)) return true;
  if ((key === "usa" || key === "united states" || key === "us") && !/^\d{5}(-\d{4})?$/.test(postal)) return true;
  return !/^[A-Za-z0-9][A-Za-z0-9 \-]{0,19}$/.test(postal);
}

export function validateWarehouse(
  body: Record<string, unknown>,
  opts?: { requireContact?: boolean },
): WarehouseValidationResult {
  const requireContact = opts?.requireContact !== false;
  const data = {
    name: String(body.name ?? "").trim(),
    country: String(body.country ?? "").trim(),
    city: String(body.city ?? "").trim(),
    address: String(body.address ?? "").trim(),
    email: String(body.email ?? "").trim().toLowerCase(),
    phone: normalizeWarehousePhone(body.phone),
  };

  const errors: Record<string, string> = {};

  if (data.name.length < 2 || data.name.length > 120) errors.name = "INVALID_NAME";
  if (!data.country || data.country.length > 80) errors.country = "INVALID_COUNTRY";
  if (data.city.length > 80) errors.city = "INVALID_CITY";
  if (!data.address || data.address.length < 5 || data.address.length > 300) errors.address = "INVALID_ADDRESS";
  const postal = normalizeWarehousePostal(data.country, String(body.postalCode ?? ""));
  if (postal.length > 20) errors.postalCode = "INVALID_POSTAL_CODE";
  else if (postal && warehousePostalInvalid(data.country, postal)) errors.postalCode = "INVALID_POSTAL_CODE";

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
