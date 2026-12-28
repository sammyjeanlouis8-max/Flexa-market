/**
 * Database-backed admin action queue helpers.
 * Geographic scope and filters are applied in SQL before pagination.
 */
import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, or, sql, count } from "drizzle-orm";
import { db, listingsTable, reportsTable, supportThreadsTable, usersTable } from "@workspace/db";
import { getAdminScopeCities, getAdminScopeCountries, hasGlobalCountryAdminScope, userInAdminScope } from "./adminScope";
import { queuePriority } from "./adminOperationsHelpers";

type Staff = typeof usersTable.$inferSelect;

export function adminCountrySqlFilter(admin: Staff, countryCol: any, cityCol: any) {
  if (admin.isSuperAdmin || hasGlobalCountryAdminScope(admin)) return null;
  const countries = getAdminScopeCountries(admin);
  if (countries.length === 0) return sql`false`;
  const conds: any[] = [countries.length === 1 ? eq(countryCol, countries[0]) : inArray(countryCol, countries)];
  const cities = getAdminScopeCities(admin);
  if (admin.adminScopeCity) {
    conds.push(eq(cityCol, admin.adminScopeCity));
  } else if (admin.adminScopeDepartment) {
    if (cities.length === 0) return sql`false`;
    conds.push(inArray(cityCol, cities));
  }
  return and(...conds);
}

export type QueueItem = {
  id: number;
  type: "report" | "listing" | "user" | "support";
  priority: string;
  assignment: number | null;
  country: string | null;
  city: string | null;
  risk: string | null;
  createdAt: Date;
  data: Record<string, unknown>;
};

export async function loadScopedListings(
  admin: Staff,
  opts: { country?: string; city?: string; risk?: string; q?: string; dateFrom?: Date; dateTo?: Date; limit: number },
): Promise<QueueItem[]> {
  const conds: any[] = [inArray(listingsTable.moderationStatus, ["pending", "flagged"])];
  const scope = adminCountrySqlFilter(admin, listingsTable.country, listingsTable.city);
  if (scope) conds.push(scope);
  if (opts.country) conds.push(eq(listingsTable.country, opts.country));
  if (opts.city) conds.push(eq(listingsTable.city, opts.city));
  if (opts.risk) conds.push(eq(listingsTable.moderationRiskLevel, opts.risk));
  if (opts.q) conds.push(ilike(listingsTable.title, `%${opts.q}%`));
  if (opts.dateFrom) conds.push(gte(listingsTable.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(listingsTable.createdAt, opts.dateTo));

  const rows = await db
    .select({
      id: listingsTable.id,
      title: listingsTable.title,
      country: listingsTable.country,
      city: listingsTable.city,
      risk: listingsTable.moderationRiskLevel,
      moderationReason: listingsTable.moderationReason,
      createdAt: listingsTable.createdAt,
    })
    .from(listingsTable)
    .where(and(...conds))
    .orderBy(desc(listingsTable.createdAt))
    .limit(opts.limit);

  return rows.map((l: typeof rows[number]) => ({
    id: l.id,
    type: "listing" as const,
    priority: l.risk === "high" ? "high" : "normal",
    assignment: null,
    country: l.country,
    city: l.city,
    risk: l.risk,
    createdAt: l.createdAt,
    data: { title: l.title, moderationReason: l.moderationReason },
  }));
}

export async function loadScopedFlaggedUsers(
  admin: Staff,
  opts: { country?: string; city?: string; q?: string; dateFrom?: Date; dateTo?: Date; limit: number },
): Promise<QueueItem[]> {
  const conds: any[] = [eq(usersTable.isFlagged, true)];
  const scope = adminCountrySqlFilter(admin, usersTable.country, usersTable.location);
  if (scope) conds.push(scope);
  if (opts.country) conds.push(eq(usersTable.country, opts.country));
  if (opts.city) conds.push(eq(usersTable.location, opts.city));
  if (opts.q) conds.push(or(ilike(usersTable.name, `%${opts.q}%`), ilike(usersTable.email, `%${opts.q}%`)));
  if (opts.dateFrom) conds.push(gte(usersTable.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(usersTable.createdAt, opts.dateTo));

  const rows = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      country: usersTable.country,
      city: usersTable.location,
      flagReason: usersTable.flagReason,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .where(and(...conds))
    .orderBy(desc(usersTable.createdAt))
    .limit(opts.limit);

  return rows.map((u: typeof rows[number]) => ({
    id: u.id,
    type: "user" as const,
    priority: "high",
    assignment: null,
    country: u.country,
    city: u.city,
    risk: "high",
    createdAt: u.createdAt,
    data: { name: u.name, flagReason: u.flagReason },
  }));
}

export async function loadScopedSupport(
  admin: Staff,
  opts: {
    country?: string;
    city?: string;
    assignment?: string;
    actorId?: number;
    q?: string;
    dateFrom?: Date;
    dateTo?: Date;
    limit: number;
  },
): Promise<QueueItem[]> {
  const conds: any[] = [eq(supportThreadsTable.status, "open")];
  const scope = adminCountrySqlFilter(admin, supportThreadsTable.country, usersTable.location);
  // Join owner for city scope / search
  if (opts.country) conds.push(eq(supportThreadsTable.country, opts.country));
  if (opts.assignment === "me" && opts.actorId) conds.push(eq(supportThreadsTable.assignedAdminId, opts.actorId));
  if (opts.assignment === "unassigned") conds.push(isNull(supportThreadsTable.assignedAdminId));
  if (opts.assignment === "assigned") conds.push(isNotNull(supportThreadsTable.assignedAdminId));
  if (opts.q) conds.push(ilike(supportThreadsTable.subject, `%${opts.q}%`));
  if (opts.dateFrom) conds.push(gte(supportThreadsTable.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(supportThreadsTable.createdAt, opts.dateTo));

  const rows = await db
    .select({
      id: supportThreadsTable.id,
      subject: supportThreadsTable.subject,
      lastMessage: supportThreadsTable.lastMessage,
      country: supportThreadsTable.country,
      assignment: supportThreadsTable.assignedAdminId,
      createdAt: supportThreadsTable.createdAt,
      lastMessageAt: supportThreadsTable.lastMessageAt,
      ownerId: usersTable.id,
      ownerCountry: usersTable.country,
      ownerCity: usersTable.location,
    })
    .from(supportThreadsTable)
    .innerJoin(usersTable, eq(supportThreadsTable.userId, usersTable.id))
    .where(and(...conds, ...(scope ? [scope] : []), ...(opts.city ? [eq(usersTable.location, opts.city)] : [])))
    .orderBy(desc(supportThreadsTable.lastMessageAt))
    .limit(opts.limit);

  return rows
    .filter((t: typeof rows[number]) => admin.isSuperAdmin || hasGlobalCountryAdminScope(admin) || userInAdminScope(admin, {
      ...admin,
      id: t.ownerId,
      country: t.ownerCountry,
      location: t.ownerCity,
    } as Staff))
    .map((t: typeof rows[number]) => ({
      id: t.id,
      type: "support" as const,
      priority: "normal",
      assignment: t.assignment,
      country: t.country ?? t.ownerCountry,
      city: t.ownerCity,
      risk: null,
      createdAt: t.lastMessageAt ?? t.createdAt,
      data: { subject: t.subject, lastMessage: t.lastMessage?.slice(0, 280) },
    }));
}

/**
 * Reports: join target listing/user for geo scope in SQL where possible.
 * Fetches a larger SQL page then filters orphan/historical reports.
 */
export async function loadScopedReports(
  admin: Staff,
  opts: {
    country?: string;
    city?: string;
    risk?: string;
    assignment?: string;
    actorId?: number;
    q?: string;
    dateFrom?: Date;
    dateTo?: Date;
    limit: number;
  },
): Promise<QueueItem[]> {
  const conds: any[] = [eq(reportsTable.status, "pending")];
  if (opts.assignment === "me" && opts.actorId) conds.push(eq(reportsTable.assignedAdminId, opts.actorId));
  if (opts.assignment === "unassigned") conds.push(isNull(reportsTable.assignedAdminId));
  if (opts.assignment === "assigned") conds.push(isNotNull(reportsTable.assignedAdminId));
  if (opts.q) conds.push(ilike(reportsTable.reason, `%${opts.q}%`));
  if (opts.dateFrom) conds.push(gte(reportsTable.createdAt, opts.dateFrom));
  if (opts.dateTo) conds.push(lte(reportsTable.createdAt, opts.dateTo));

  // Prefer listing-targeted reports with SQL country filter.
  const listingScope = adminCountrySqlFilter(admin, listingsTable.country, listingsTable.city);
  const listingConds = [...conds, eq(reportsTable.targetType, "listing"), ...(listingScope ? [listingScope] : [])];
  if (opts.country) listingConds.push(eq(listingsTable.country, opts.country));
  if (opts.city) listingConds.push(eq(listingsTable.city, opts.city));
  if (opts.risk) listingConds.push(eq(listingsTable.moderationRiskLevel, opts.risk));

  const listingReports = await db
    .select({
      id: reportsTable.id,
      reason: reportsTable.reason,
      priority: reportsTable.priority,
      assignment: reportsTable.assignedAdminId,
      targetType: reportsTable.targetType,
      targetId: reportsTable.targetId,
      createdAt: reportsTable.createdAt,
      country: listingsTable.country,
      city: listingsTable.city,
      risk: listingsTable.moderationRiskLevel,
      title: listingsTable.title,
    })
    .from(reportsTable)
    .innerJoin(listingsTable, eq(reportsTable.targetId, listingsTable.id))
    .where(and(...listingConds))
    .orderBy(desc(reportsTable.createdAt))
    .limit(opts.limit);

  const userScope = adminCountrySqlFilter(admin, usersTable.country, usersTable.location);
  const userConds = [...conds, eq(reportsTable.targetType, "user"), ...(userScope ? [userScope] : [])];
  if (opts.country) userConds.push(eq(usersTable.country, opts.country));
  if (opts.city) userConds.push(eq(usersTable.location, opts.city));

  const userReports = await db
    .select({
      id: reportsTable.id,
      reason: reportsTable.reason,
      priority: reportsTable.priority,
      assignment: reportsTable.assignedAdminId,
      targetType: reportsTable.targetType,
      targetId: reportsTable.targetId,
      createdAt: reportsTable.createdAt,
      country: usersTable.country,
      city: usersTable.location,
      name: usersTable.name,
    })
    .from(reportsTable)
    .innerJoin(usersTable, eq(reportsTable.targetId, usersTable.id))
    .where(and(...userConds))
    .orderBy(desc(reportsTable.createdAt))
    .limit(opts.limit);

  const items: QueueItem[] = [
    ...listingReports.map((r: typeof listingReports[number]) => ({
      id: r.id,
      type: "report" as const,
      priority: r.priority ?? "normal",
      assignment: r.assignment,
      country: r.country,
      city: r.city,
      risk: r.risk,
      createdAt: r.createdAt,
      data: {
        reason: r.reason,
        targetType: r.targetType,
        targetId: r.targetId,
        target: { label: r.title ?? "Listing" },
      },
    })),
    ...userReports.map((r: typeof userReports[number]) => ({
      id: r.id,
      type: "report" as const,
      priority: r.priority ?? "normal",
      assignment: r.assignment,
      country: r.country,
      city: r.city,
      risk: null as string | null,
      createdAt: r.createdAt,
      data: {
        reason: r.reason,
        targetType: r.targetType,
        targetId: r.targetId,
        target: { label: r.name ?? "User" },
      },
    })),
  ];

  return items;
}

export function sortQueueItems(items: QueueItem[]): QueueItem[] {
  return items.sort(
    (a, b) =>
      queuePriority(a.priority) - queuePriority(b.priority) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      a.type.localeCompare(b.type) ||
      a.id - b.id,
  );
}

export async function countPendingByType(admin: Staff): Promise<{
  reports: number;
  listings: number;
  users: number;
  support: number;
}> {
  const listingScope = adminCountrySqlFilter(admin, listingsTable.country, listingsTable.city);
  const userScope = adminCountrySqlFilter(admin, usersTable.country, usersTable.location);
  const supportScope = adminCountrySqlFilter(admin, supportThreadsTable.country, usersTable.location);

  const [[listings], [users], [support]] = await Promise.all([
    db.select({ count: count() }).from(listingsTable).where(and(
      inArray(listingsTable.moderationStatus, ["pending", "flagged"]),
      ...(listingScope ? [listingScope] : []),
    )),
    db.select({ count: count() }).from(usersTable).where(and(
      eq(usersTable.isFlagged, true),
      ...(userScope ? [userScope] : []),
    )),
    db.select({ count: count() }).from(supportThreadsTable)
      .innerJoin(usersTable, eq(supportThreadsTable.userId, usersTable.id))
      .where(and(
        eq(supportThreadsTable.status, "open"),
        ...(supportScope ? [supportScope] : []),
      )),
  ]);

  // Reports: approximate with listing+user targeted counts under scope
  const listingReportScope = adminCountrySqlFilter(admin, listingsTable.country, listingsTable.city);
  const userReportScope = adminCountrySqlFilter(admin, usersTable.country, usersTable.location);
  const [[listingReports], [userReports]] = await Promise.all([
    db.select({ count: count() }).from(reportsTable)
      .innerJoin(listingsTable, eq(reportsTable.targetId, listingsTable.id))
      .where(and(
        eq(reportsTable.status, "pending"),
        eq(reportsTable.targetType, "listing"),
        ...(listingReportScope ? [listingReportScope] : []),
      )),
    db.select({ count: count() }).from(reportsTable)
      .innerJoin(usersTable, eq(reportsTable.targetId, usersTable.id))
      .where(and(
        eq(reportsTable.status, "pending"),
        eq(reportsTable.targetType, "user"),
        ...(userReportScope ? [userReportScope] : []),
      )),
  ]);

  return {
    reports: Number(listingReports.count) + Number(userReports.count),
    listings: Number(listings.count),
    users: Number(users.count),
    support: Number(support.count),
  };
}
