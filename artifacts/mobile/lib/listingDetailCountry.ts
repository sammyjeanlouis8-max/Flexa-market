import { isMarketplaceAllCountries } from "@/context/MarketplaceContext";

/**
 * GET /listings/:id requires a real marketplace country.
 * Staff "All Countries" (`__ALL__`) is a browse sentinel, not a listing country —
 * sending it makes the API answer LISTING_COUNTRY_MISMATCH for every product.
 */
export function listingDetailCountryParam(
  marketCountry: string | null | undefined,
  profileCountry: string | null | undefined,
  fallback = "Haiti",
): string {
  const market = String(marketCountry || "").trim();
  if (market && !isMarketplaceAllCountries(market)) return market;
  const profile = String(profileCountry || "").trim();
  if (profile && !isMarketplaceAllCountries(profile)) return profile;
  return fallback;
}
