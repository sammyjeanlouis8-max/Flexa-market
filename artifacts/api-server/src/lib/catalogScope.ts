import {
  canonicalizeMarketplaceCountry,
  getMarketplaceCountryAliases,
  marketplaceCountrySqlCondition,
} from "./marketplaceCountryEligibility";
import { db } from "@workspace/db";
import { or, sql, type SQL } from "drizzle-orm";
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
      if (!Array.isArray(list) || !list.every((v) => typeof v === "string" && v.trim())) return [];
      if (list.length) return list.map((v) => canonicalizeMarketplaceCountry(v)!);
    } catch {
      return [];
    }
  }
  return single ? [canonicalizeMarketplaceCountry(single)!] : null;
}

/** A country selector can narrow existing staff scope, never expand it. */
export function selectedCatalogCountries(user: Staff, requested: unknown): string[] | null {
  const allowed = catalogCountries(user);
  const value = typeof requested === "string" ? requested.trim() : "";
  if (!value || value.toLowerCase() === "all") return allowed;
  const country = canonicalizeMarketplaceCountry(value);
  if (!country) return [];
  return matchesCatalogCountry(allowed, country) ? [country] : [];
}

const entities = {
  beauty_businesses: ["beauty"],
  beauty_services: ["beauty", "beauty_businesses", "business_id"],
  services_businesses: ["services"],
  services_offerings: ["services", "services_businesses", "business_id"],
  digital_service_listings: ["services", "users", "seller_id"],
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
  const country =
    parent && fk
      ? sql`(select p.country from ${sql.identifier(parent)} p where p.id = ${target}.${sql.identifier(fk)})`
      : sql`${target}.country`;
  return scopedCountry(country, countries);
}

export async function mayManageCatalog(user: Staff, module: string, name: string, id: number, requestedCountry?: unknown) {
  if (!Object.hasOwn(entities, name) || !Number.isSafeInteger(id) || id < 1) return false;
  const table = name as CatalogTable;
  if (entities[table][0] !== module) return false;
  const countries = selectedCatalogCountries(user, requestedCountry);
  if (countries && !countries.length) return false;
  const where = catalogFilter(table, countries);
  if (!where) return true;
  const rows = await db.execute(sql`select id from ${sql.identifier(table)} where id = ${id} and ${where}`);
  return rows.rows.length === 1;
}

export function matchesCatalogCountry(countries: string[] | null, value: string | null) {
  const aliases = getMarketplaceCountryAliases(value);
  return (
    countries === null || countries.some((c) => getMarketplaceCountryAliases(c).some((a) => aliases.includes(a)))
  );
}

function scopedCountry(column: SQL, countries: string[]) {
  return or(...countries.map((c) => marketplaceCountrySqlCondition(column, c))) ?? sql`false`;
}

// A report may identify its business through a review, appointment or portfolio.
// Never let a second, unrelated in-scope reference authorize a mixed report.
export function beautyReportFilter(countries: string[] | null) {
  if (!countries) return undefined;
  return sql`(select bool_and(${scopedCountry(sql`b.country`, countries)})
    from (values (beauty_reports.business_id),
      ((select business_id from beauty_professionals where id = beauty_reports.professional_id)),
      ((select business_id from beauty_reviews where id = beauty_reports.review_id)),
      ((select business_id from beauty_portfolio_items where id = beauty_reports.portfolio_item_id)),
      ((select business_id from beauty_appointments where id = beauty_reports.appointment_id))
    ) refs(id) join beauty_businesses b on b.id = refs.id)`;
}

/** Commercial service data follows the provider's registered country. */
export function serviceBookingFilter(countries: string[] | null) {
  if (!countries) return undefined;
  return sql`exists (select 1 from services_businesses
    where services_businesses.id = services_bookings.business_id
      and ${catalogFilter("services_businesses", countries)})`;
}

export function serviceAlertFilter(countries: string[] | null) {
  if (!countries) return undefined;
  return sql`exists (select 1 from services_bookings
    where services_bookings.id = services_safety_alerts.booking_id
      and ${serviceBookingFilter(countries)})`;
}

export function serviceReportFilter(countries: string[] | null) {
  if (!countries) return undefined;
  return sql`(select bool_and(${scopedCountry(sql`b.country`, countries)})
    from (values (services_reports.business_id),
      ((select business_id from services_staff where id = services_reports.staff_id)),
      ((select business_id from services_reviews where id = services_reports.review_id)),
      ((select business_id from services_portfolio_items where id = services_reports.portfolio_item_id)),
      ((select business_id from services_bookings where id = services_reports.booking_id))
    ) refs(id) join services_businesses b on b.id = refs.id)`;
}

export function autoCatalogFilter(countries: string[] | null) {
  if (!countries) return undefined;
  return sql`exists (select 1 from autoparts_listings l
    where l.catalog_product_id = autoparts_catalog_products.id
      and ${scopedCountry(sql`l.country`, countries)})`;
}

// Scope commercial records through the actual products, never a seller's residence.
// Unlinked and mixed-region records are only visible to global staff.
export function wholesaleRecordFilter(
  kind: "chat" | "quote" | "payment" | "order" | "dispute" | "report",
  countries: string[] | null,
) {
  if (!countries) return undefined;
  const productScope = scopedCountry(sql`p.country`, countries);
  if (kind === "chat") {
    return sql`(select bool_and(${productScope}) from wholesale_inquiries i
      left join wholesale_products p on p.id = i.product_id
      where i.conversation_id = conversations.id)`;
  }
  const quote = {
    quote: sql`wholesale_quotations.id`,
    payment: sql`wholesale_payment_requests.quotation_id`,
    order: sql`wholesale_orders.quotation_id`,
    dispute: sql`(select quotation_id from wholesale_orders where id = wholesale_disputes.order_id)`,
    report: sql`(select quotation_id from wholesale_orders where id = wholesale_reports.order_id)`,
  }[kind];
  const refs = sql`select product_id from wholesale_quotation_items where quotation_id = ${quote}
    union all select i.product_id from wholesale_quotations q
      join wholesale_inquiries i on i.id = q.inquiry_id where q.id = ${quote}`;
  const targets =
    kind === "report"
      ? sql`${refs}
    union all select wholesale_reports.product_id where wholesale_reports.product_id is not null
    union all select product_id from wholesale_reviews where id = wholesale_reports.review_id
    union all select country_product.id from wholesale_products country_product
      where country_product.seller_id = wholesale_reports.seller_id
      and wholesale_reports.product_id is null and wholesale_reports.order_id is null
      and wholesale_reports.review_id is null`
      : refs;
  return sql`(select bool_and(${productScope}) from (${targets}) links
    left join wholesale_products p on p.id = links.product_id)`;
}
