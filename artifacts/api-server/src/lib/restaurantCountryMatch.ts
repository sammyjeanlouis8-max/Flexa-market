import { sql, type SQL } from "drizzle-orm";
import { normalizeRestaurantCountryCode } from "./restaurantCountryPolicy";

const ALIASES: Record<string, string[]> = {
  HT: ["ht", "hti", "haiti", "haïti", "ayiti"],
  US: ["us", "usa", "united states", "united states of america", "america"],
  CA: ["ca", "canada"],
  DO: ["do", "dominican republic", "république dominicaine", "republique dominicaine"],
};

/** Lowercase stored values that mean the same restaurant country. */
export function restaurantCountryAliases(raw: string | null | undefined): string[] {
  const trimmed = String(raw || "").trim().toLowerCase();
  if (!trimmed) return [];
  const code = normalizeRestaurantCountryCode(raw);
  const known = ALIASES[code];
  if (known) return [...new Set([trimmed, code.toLowerCase(), ...known])];
  return [...new Set([trimmed, code.toLowerCase()].filter(Boolean))];
}

export function sameRestaurantCountryValue(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = normalizeRestaurantCountryCode(left);
  const b = normalizeRestaurantCountryCode(right);
  return !!a && !!b && a === b;
}

/** Match restaurants.country stored as either ISO code or display name. */
export function restaurantCountryEqualsSql(column: unknown, raw: string): SQL {
  const aliases = restaurantCountryAliases(raw);
  if (!aliases.length) return sql`false`;
  return sql`lower(btrim(coalesce(${column}, ''))) IN (${sql.join(aliases.map((a) => sql`${a}`), sql`, `)})`;
}
