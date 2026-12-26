import {
  canAdminSelectAllCountries,
  getAdminSelectableCountries,
  isAdminUser,
  isSuperAdminUser,
  type ScopeUser,
} from "@/lib/adminCountryAccess";

export const BEAUTY_BROWSE_COUNTRIES = ["Haiti", "Dominican Republic", "United States"] as const;

export function beautyCountryLabel(country: string): string {
  if (country === "Dominican Republic") return "DR";
  if (country === "United States" || country === "USA") return "United States";
  return country;
}

export function beautyCountryValue(country: string): string {
  if (country === "United States" || country === "USA") return "USA";
  return country;
}

/** Super admin and admins assigned more than one country. */
export function canBrowseAllBeautyCountries(user: ScopeUser): boolean {
  return canAdminSelectAllCountries(user);
}

export function beautySelectableCountries(user: ScopeUser): string[] {
  if (!canBrowseAllBeautyCountries(user)) return [];
  if (isSuperAdminUser(user) || (isAdminUser(user) && getAdminSelectableCountries(user).length === 0)) {
    return [...BEAUTY_BROWSE_COUNTRIES];
  }
  return getAdminSelectableCountries(user);
}

export function defaultBeautyCountry(user: ScopeUser, requested?: string | null): string {
  const requestedCountry = String(requested || "").trim();
  if (canBrowseAllBeautyCountries(user)) {
    if (requestedCountry === "__ALL__") return "__ALL__";
    if (requestedCountry) return requestedCountry;
    return "__ALL__";
  }
  return String(user?.country || requestedCountry || "Haiti").trim() || "Haiti";
}
