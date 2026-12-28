/**
 * Séduire Beauty country browse.
 * Shoppers and single-country staff stay inside one marketplace country.
 * Only Super Admin, global-country admins, and admins assigned more than one
 * country may open All Countries or switch markets.
 */
import { getRole, hasRole } from "../middlewares/auth";
import {
  getAdminScopeCountries,
  hasGlobalCountryAdminScope,
} from "./adminScope";
import { canonicalizeMarketplaceCountry } from "./marketplaceCountryEligibility";

export type BeautyBrowseUser = {
  isSuperAdmin?: boolean | null;
  isAdmin?: boolean | null;
  role?: string | null;
  country?: string | null;
  adminScopeCountry?: string | null;
  adminScopeCountries?: string | null;
  adminScopeDepartment?: string | null;
  adminScopeCity?: string | null;
} | null | undefined;

export type BeautyBrowseScope = {
  /** Canonical country filter. Empty when the viewer may see every country. */
  country: string;
  /** Countries a multi-country admin may see when All is selected. */
  countries: string[];
  allCountries: boolean;
  canSelectAllCountries: boolean;
};

function isAdminRole(user: BeautyBrowseUser): boolean {
  const role = getRole(user as any);
  return role === "admin" || role === "superadmin";
}

export function canSelectAllBeautyCountries(user: BeautyBrowseUser): boolean {
  if (!user || !isAdminRole(user)) return false;
  if (getRole(user as any) === "superadmin" || user.isSuperAdmin) return true;
  if (hasGlobalCountryAdminScope(user as any)) return true;
  return getAdminScopeCountries(user as any).length > 1;
}

function canonical(raw: string | null | undefined): string {
  return canonicalizeMarketplaceCountry(raw) || String(raw || "").trim();
}

function sameCountry(a: string, b: string): boolean {
  return canonical(a).toLowerCase() === canonical(b).toLowerCase();
}

export function resolveBeautyBrowseScope(
  user: BeautyBrowseUser,
  query: { country?: string | null; allCountries?: boolean },
): BeautyBrowseScope | { error: string; status: number } {
  const requested = String(query.country || "").trim();
  const wantsAll = !!query.allCountries;
  const profile = canonical(user?.country);
  const canAll = canSelectAllBeautyCountries(user);

  if (canAll) {
    const superOrGlobal =
      getRole(user as any) === "superadmin"
      || !!user?.isSuperAdmin
      || hasGlobalCountryAdminScope(user as any);
    const assigned = superOrGlobal ? [] : getAdminScopeCountries(user as any).map(canonical).filter(Boolean);

    if (wantsAll || (!requested && superOrGlobal)) {
      if (superOrGlobal) {
        return { country: "", countries: [], allCountries: true, canSelectAllCountries: true };
      }
      return { country: "", countries: assigned, allCountries: true, canSelectAllCountries: true };
    }

    const chosen = canonical(requested || assigned[0] || profile);
    if (!superOrGlobal && chosen && !assigned.some((country) => sameCountry(country, chosen))) {
      return { error: "Cannot browse beauty businesses outside your assigned countries", status: 403 };
    }
    return {
      country: chosen,
      countries: chosen ? [chosen] : assigned,
      allCountries: false,
      canSelectAllCountries: true,
    };
  }

  // Single-country admin stays on the assigned country. Everyone else stays on profile country.
  const admin = isAdminRole(user) || hasRole(user as any, "admin");
  const assigned = admin ? getAdminScopeCountries(user as any).map(canonical).filter(Boolean) : [];
  const locked = assigned[0] || profile || canonical(requested);

  if (wantsAll && user) {
    return { error: "Cannot browse beauty businesses in every country", status: 403 };
  }
  if (requested && locked && !sameCountry(requested, locked)) {
    return { error: "Cannot browse beauty businesses outside your selected country", status: 403 };
  }

  return {
    country: locked,
    countries: locked ? [locked] : [],
    allCountries: false,
    canSelectAllCountries: false,
  };
}
