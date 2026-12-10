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

/** Normalize international phone: strip spaces/dashes/parens; keep leading +. */
export function normalizeWarehousePhone(raw: unknown): string {
  return String(raw ?? "").replace(/[\s()-]/g, "");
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

  if (data.name.length < 2 || data.name.length > 120) {
    errors.name = "INVALID_NAME";
  }

  if (!data.country || data.country.length > 80) {
    errors.country = "INVALID_COUNTRY";
  }

  if (!data.city || data.city.length > 80) {
    errors.city = "INVALID_CITY";
  }

  if (!data.address || data.address.length > 240) {
    errors.address = "INVALID_ADDRESS";
  }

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
  const check = validateWarehouse(
    {
      name: row.name ?? "",
      country: row.country ?? "",
      city: row.city ?? "",
      address: row.address ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
    },
    { requireContact: true },
  );
  return check.valid;
}
