import type { usersTable } from "@workspace/db";
import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { getRole, isAdminAccessSuspended } from "../middlewares/auth";
import { validSearchScope } from "./adminAccessPolicy";
import { SCOPE_OPTIONS, getAdminScopeCountries, hasGlobalCountryAdminScope } from "./adminScope";

type Admin = typeof usersTable.$inferSelect;
type Zone = { country: string; cities: readonly string[] | null };
type Scope = { kind: "denied" | "global" } | { kind: "zones"; zones: Zone[] };

/** Geography follows assigned staff scope, never personal profile country.
 * A country/department pair is retained independently when multiple countries
 * are assigned. Unknown or malformed assignments are denied, not widened. */
export function operationalScope(admin: Admin | null | undefined): Scope {
  const role = getRole(admin);
  if (!admin || (role !== "admin" && role !== "superadmin") || isAdminAccessSuspended(admin)) return { kind: "denied" };
  if (role === "superadmin") return { kind: "global" };
  if (!validSearchScope(admin)) return { kind: "denied" };
  if (hasGlobalCountryAdminScope(admin)) return { kind: "global" };
  const zones = getAdminScopeCountries(admin).flatMap((country): Zone[] => {
    if (!country.trim()) return [];
    const cities = admin.adminScopeCity ? [admin.adminScopeCity] :
      admin.adminScopeDepartment ? SCOPE_OPTIONS[country]?.citiesByDept[admin.adminScopeDepartment] ?? [] : null;
    return cities?.length === 0 ? [] : [{ country, cities }];
  });
  return zones.length ? { kind: "zones", zones } : { kind: "denied" };
}

export function operationalTargetAllowed(admin: Admin | null | undefined, country: string | null | undefined, city: string | null | undefined): boolean {
  const scope = operationalScope(admin);
  if (scope.kind === "global") return true;
  if (scope.kind !== "zones") return false;
  return scope.zones.some(zone => country === zone.country && (zone.cities === null || (!!city && zone.cities.includes(city))));
}

/** Same scope for SQL list reads and detail/action checks. Always parameterized. */
export function operationalScopeWhere(admin: Admin | null | undefined, countryColumn: SQLWrapper, cityColumn: SQLWrapper): SQL {
  const scope = operationalScope(admin);
  if (scope.kind === "global") return sql`true`;
  if (scope.kind !== "zones") return sql`false`;
  const clauses = scope.zones.map(({country, cities}) => {
    const countryFilter = sql`${countryColumn} = ${country}`;
    return cities === null ? countryFilter :
      sql`(${countryFilter} AND ${cityColumn} IN (${sql.join(cities.map(city => sql`${city}`), sql`, `)}))`;
  });
  return sql`(${sql.join(clauses, sql` OR `)})`;
}
