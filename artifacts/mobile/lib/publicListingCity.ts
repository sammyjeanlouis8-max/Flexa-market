/** Buyer-facing place is city-level. Street-like legacy location stays hidden. */
export function publicListingCity(listing: {
  city?: string | null;
  location?: string | null;
  country?: string | null;
}): string {
  const city = listing.city?.trim();
  if (city) return city;
  // Free-form legacy locations can contain unnumbered streets.
  return listing.country?.trim() || "—";
}
