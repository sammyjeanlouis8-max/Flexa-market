/** Public listing place is city-level only. Street addresses stay private. */
export function publicListingPlace(listing: {
  city?: string | null;
  country?: string | null;
  location?: string | null;
}): string {
  const city = listing.city?.trim();
  if (city) return city;
  const location = listing.location?.trim() ?? "";
  // A street usually has a house number or a comma. City-only legacy values can stay.
  if (location && !/\d/.test(location) && !location.includes(",") && location.length <= 48) {
    return location;
  }
  return listing.country?.trim() || "";
}

export function publicListingPlaceFields(
  listing: {
    city?: string | null;
    country?: string | null;
    location?: string | null;
    neighborhood?: string | null;
    latitude?: number | null;
    longitude?: number | null;
  },
  revealExactPlace: boolean,
) {
  if (revealExactPlace) {
    return {
      location: listing.location ?? "",
      city: listing.city ?? null,
      neighborhood: listing.neighborhood ?? null,
      latitude: listing.latitude ?? null,
      longitude: listing.longitude ?? null,
    };
  }
  return {
    location: publicListingPlace(listing),
    city: listing.city ?? (publicListingPlace(listing) || null),
    neighborhood: null,
    latitude: null,
    longitude: null,
  };
}
