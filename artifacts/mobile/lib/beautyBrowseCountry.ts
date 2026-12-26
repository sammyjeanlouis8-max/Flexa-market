import {
  canAdminSelectAllCountries,
  getAdminSelectableCountries,
  isAdminUser,
  isSuperAdminUser,
  type ScopeUser,
} from "@/lib/adminCountryAccess";
import { isMarketplaceAllCountries, MARKETPLACE_ALL_COUNTRIES } from "@/context/MarketplaceContext";

export const BEAUTY_BROWSE_COUNTRIES = ["Haiti", "Dominican Republic", "United States"] as const;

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

export function resolveBeautyBrowseCountry(opts: {
  user: ScopeUser;
  marketCountry?: string | null;
}): { country: string | undefined; allCountries: boolean } {
  const market = String(opts.marketCountry || "").trim();
  const profile = String(opts.user?.country || "").trim();

  if (canBrowseAllBeautyCountries(opts.user)) {
    if (isMarketplaceAllCountries(market) || !market) {
      return { country: undefined, allCountries: true };
    }
    const allowed = beautySelectableCountries(opts.user);
    const match = allowed.find((country) => country.toLowerCase() === market.toLowerCase()
      || (country === "United States" && market.toUpperCase() === "USA")
      || (country === "USA" && market.toLowerCase() === "united states"));
    if (match || isSuperAdminUser(opts.user) || getAdminSelectableCountries(opts.user).length === 0) {
      return { country: market === "United States" ? "USA" : market, allCountries: false };
    }
    return { country: undefined, allCountries: true };
  }

  const locked = profile || (market && !isMarketplaceAllCountries(market) ? market : "") || "Haiti";
  return { country: locked, allCountries: false };
}

export { MARKETPLACE_ALL_COUNTRIES };
