const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 50;

/** Normalize country labels for strict marketplace matching (Haiti === haiti). */
export function normalizeWholesaleCountry(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return raw.replace(/\s+/g, " ");
}

export function countriesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeWholesaleCountry(a);
  const right = normalizeWholesaleCountry(b);
  if (!left || !right) return false;
  if (left.toLowerCase() === right.toLowerCase()) return true;
  const canon = (value: string) => {
    const input = value.trim().toLowerCase();
    if (["us", "usa", "united states", "united states of america"].includes(input)) return "usa";
    if (["uk", "gb", "united kingdom"].includes(input)) return "united kingdom";
    if (["ht", "haiti", "haïti"].includes(input)) return "haiti";
    if (["do", "dominican republic"].includes(input)) return "dominican republic";
    if (["ca", "canada"].includes(input)) return "canada";
    return input;
  };
  return canon(left) === canon(right);
}

/**
 * Buyer visibility country:
 * - Authenticated buyers: locked to profile country (query cannot spoof).
 * - Guests (no profile): may pass query `country` (shopping-location browse).
 * - Sellers (`mine`) may optionally filter their multi-country depots via query.
 * - Staff who can switch marketplace country (`admin: true`: Super Admin / Admin /
 *   Moderator): honor query `country`, or browse all countries when omitted.
 *   Selected-country staff browse still uses public buyer rules (verified depots).
 */
export function resolveBuyerCountry(opts: {
  queryCountry?: string | null;
  profileCountry?: string | null;
  mine?: boolean;
  /** Staff marketplace-country browse (not buyer spoofing). */
  admin?: boolean;
}): { country: string | null; error?: string; allCountries?: boolean } {
  if (opts.admin) {
    const queried = normalizeWholesaleCountry(opts.queryCountry);
    return { country: queried, allCountries: !queried };
  }
  if (opts.mine) {
    return { country: normalizeWholesaleCountry(opts.queryCountry) };
  }
  const profile = normalizeWholesaleCountry(opts.profileCountry);
  if (profile) {
    return { country: profile };
  }
  const queried = normalizeWholesaleCountry(opts.queryCountry);
  if (queried) {
    return { country: queried };
  }
  return {
    country: null,
    error: "Your account country is required to browse Flexa Wholesale. Update your profile country.",
  };
}

/** Warehouse must be active + verified and match product country + seller ownership. */
export function isWarehouseBuyerVisible(opts: {
  warehouse: {
    sellerId: number;
    country: string;
    verificationStatus: string;
    isActive: boolean;
  } | null | undefined;
  product: { sellerId: number; country: string | null };
  buyerCountry: string;
}): boolean {
  const wh = opts.warehouse;
  if (!wh) return false;
  if (!wh.isActive) return false;
  if (wh.verificationStatus !== "verified") return false;
  if (wh.sellerId !== opts.product.sellerId) return false;
  if (!countriesMatch(wh.country, opts.product.country)) return false;
  if (!countriesMatch(opts.product.country, opts.buyerCountry)) return false;
  return true;
}

export function parsePagination(query: { limit?: unknown; offset?: unknown; page?: unknown }): {
  limit: number;
  offset: number;
} {
  let limit = Math.floor(Number(query.limit ?? DEFAULT_PAGE_LIMIT));
  if (!Number.isFinite(limit) || limit < 1) limit = DEFAULT_PAGE_LIMIT;
  if (limit > MAX_PAGE_LIMIT) limit = MAX_PAGE_LIMIT;

  let offset = Math.floor(Number(query.offset ?? 0));
  if (!Number.isFinite(offset) || offset < 0) offset = 0;

  if (query.offset == null && query.page != null) {
    const page = Math.floor(Number(query.page));
    if (Number.isFinite(page) && page > 1) offset = (page - 1) * limit;
  }

  return { limit, offset };
}
