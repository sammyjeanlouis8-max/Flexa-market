import { db } from "@workspace/db";
import { sql, type SQL } from "drizzle-orm";
import { getRole } from "../middlewares/auth";

type Staff = NonNullable<Parameters<typeof getRole>[0]> & {
  adminScopeCountry?: string | null;
  adminScopeCountries?: string | null;
};

// null is global. A malformed assignment must never broaden a regional role.
export function catalogCountries(user: Staff): string[] | null {
  if (getRole(user) === "superadmin") return null;
  const single = user.adminScopeCountry?.trim();
  if (user.adminScopeCountries) {
    try {
      const list: unknown = JSON.parse(user.adminScopeCountries);
      if (!Array.isArray(list) || !list.every(v => typeof v === "string" && v.trim())) return [];
      if (list.length) return list.map(v => v.trim());
    } catch { return []; }
  }
  return single ? [single] : null;
}

const entities = {
  beauty_businesses: ["beauty"],
  beauty_services: ["beauty", "beauty_businesses", "business_id"],
  services_businesses: ["services"],
  services_offerings: ["services", "services_businesses", "business_id"],
  restaurants: ["restaurant"],
  restaurant_dish_models: ["restaurant", "restaurants", "restaurant_id"],
  restaurant_daily_menu_items: ["restaurant", "restaurants", "restaurant_id"],
  wholesale_products: ["wholesale"],
  wholesale_warehouses: ["wholesale"],
  autoparts_stores: ["autoparts"],
  autoparts_listings: ["autoparts"],
} as const;

export type CatalogTable = keyof typeof entities;
export function catalogFilter(table: CatalogTable, countries?: string[] | null): SQL | undefined {
  if (!countries) return undefined;
  if (!countries.length) return sql`false`;
  const [, parent, fk] = entities[table];
  const target = sql.identifier(table);
  const country = parent && fk
    ? sql`(select p.country from ${sql.identifier(parent)} p where p.id = ${target}.${sql.identifier(fk)})`
    : sql`${target}.country`;
  return sql`${country} in (${sql.join(countries.map(v => sql`${v}`), sql`, `)})`;
}

export async function mayManageCatalog(user: Staff, module: string, name: string, id: number) {
  if (!Object.hasOwn(entities, name) || !Number.isSafeInteger(id) || id < 1) return false;
  const table = name as CatalogTable;
  if (entities[table][0] !== module) return false;
  const where = catalogFilter(table, catalogCountries(user));
  if (!where) return true;
  const rows = await db.execute(sql`select id from ${sql.identifier(table)} where id = ${id} and ${where}`);
  return rows.rows.length === 1;
}
