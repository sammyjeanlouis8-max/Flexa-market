/** Buyer-facing place is city-level. Street-like legacy location stays hidden. */
export function publicListingCity(listing: {
  city?: string | null;
  location?: string | null;
  country?: string | null;
}): string {
  const city = listing.city?.trim();
  if (city) return city;
  const location = listing.location?.trim() ?? "";
  if (location && !/\d/.test(location) && !location.includes(",") && location.length <= 48) {
    return location;
  }
  return listing.country?.trim() || "—";
}
