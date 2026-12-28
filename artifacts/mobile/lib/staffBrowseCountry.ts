/**
 * Super Admin / Moderator marketplace country browse.
 * Shoppers stay on profile country; staff may pick a market or All Countries
 * via MarketplaceContext (`__ALL__`).
 */
import {
  isMarketplaceAllCountries,
  MARKETPLACE_ALL_COUNTRIES,
} from "@/context/MarketplaceContext";
import { hasMinRole, type StaffishUser } from "@/lib/adminAccess";

export { MARKETPLACE_ALL_COUNTRIES, isMarketplaceAllCountries };

export type StaffBrowseCountry = {
  /** Single-country filter for API calls; undefined when All Countries. */
  country: string | undefined;
  /** Pass allCountries=1 on APIs that support staff worldwide browse. */
  allCountries: boolean;
  /** Moderator+ may override profile country. */
  staffBrowse: boolean;
};

export function resolveStaffBrowseCountry(opts: {
  user: StaffishUser;
  marketCountry?: string | null;
}): StaffBrowseCountry {
  const staffBrowse = hasMinRole(opts.user, "moderator");
  const market = String(opts.marketCountry || "").trim();
  const profile = String(opts.user?.country || "").trim();

  if (staffBrowse && isMarketplaceAllCountries(market)) {
    return { country: undefined, allCountries: true, staffBrowse: true };
  }

  if (staffBrowse) {
    const country = (market && !isMarketplaceAllCountries(market) ? market : profile) || undefined;
    return { country, allCountries: false, staffBrowse: true };
  }

  const country = (profile || (market && !isMarketplaceAllCountries(market) ? market : "")) || undefined;
  return { country, allCountries: false, staffBrowse: false };
}

export function staffBrowseCountryLabel(browse: StaffBrowseCountry, fallback = "All Countries"): string {
  if (browse.allCountries || !browse.country) return fallback;
  return browse.country;
}
