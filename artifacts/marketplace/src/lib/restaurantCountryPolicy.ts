/** Client-side helpers mirroring api-server restaurantCountryPolicy (default-deny). */

export function normalizeRestaurantCountryCode(raw: string | null | undefined): string {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return "";
  const map: Record<string, string> = {
    us: "US",
    usa: "US",
    "united states": "US",
    "united states of america": "US",
    america: "US",
    "u.s.": "US",
    "u.s.a.": "US",
    "états-unis": "US",
    ca: "CA",
    canada: "CA",
    can: "CA",
    ht: "HT",
    haiti: "HT",
    haïti: "HT",
    ayiti: "HT",
    hti: "HT",
  };
  if (map[s]) return map[s];
  if (/^[a-z]{2}$/i.test(s)) return s.toUpperCase();
  return s.toUpperCase().slice(0, 8);
}

/** Countries blocked by default policy until Super Admin explicitly approves. */
export function isRestaurantCountryHardDisabled(country: string): boolean {
  const code = normalizeRestaurantCountryCode(country);
  return code === "US" || code === "CA";
}

/** Registration dropdown: exclude hard-disabled markets. */
export function restaurantRegistrationCountries(all: string[]): string[] {
  return all.filter((c) => !isRestaurantCountryHardDisabled(c));
}


/** #908: mirrors the server's conservative rollout, not a statement of local law. */
export function isHomeKitchenAvailable(country: string | null | undefined): boolean {
  return normalizeRestaurantCountryCode(country) === "HT";
}

export function canRegisterHomeKitchen(country: string | null | undefined, profileCountry: string | null | undefined): boolean {
  return isHomeKitchenAvailable(country) && isHomeKitchenAvailable(profileCountry);
}
