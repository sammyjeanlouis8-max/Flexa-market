import { readControlPayouts } from "../lib/controlPayouts";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { summarizeAccountSharing } from "../lib/accountSharingPolicy";
import crypto from "node:crypto";
import { db, usersTable, listingsTable, boostsTable, reportsTable, adminLogsTable, adminAuditLogsTable, categoriesTable, loginLogsTable, notificationsTable, transactionsTable, jobsTable, platformSettingsTable, messagesTable, conversationsTable, listingViewsTable, userRestrictionsTable, deliveriesTable, vendorSubscriptionsTable, promoWalletTable, flexCardDebtsTable, siteDailyVisitsTable, adminAppealsTable, walletTransactionsTable } from "@workspace/db";
import { eq, count, sql, desc, asc, and, ilike, or, ne, inArray, gte, lte, like, isNotNull, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireAdmin, requireSuperAdmin, requireRole, requireFinanceAdmin, requireMfaStaff, getRole, hasRole, getOnlineUserCount, hasFinanceAdminAccess } from "../middlewares/auth";
import { countActiveSessions, getVisitorBreakdown } from "./analytics";
import { generateToken, hashPassword } from "../lib/auth";
import { logAdminAction } from "../lib/auditLogger";
import { deleteIdentityFiles, eraseIdentityRecords } from "../lib/identityDocuments";
import { sendEmailBatch, sendEmail } from "../lib/email";
import { parseAccountModerationReason } from "../lib/accountModerationReason";
import { accountRestrictedEmail, broadcastEmail } from "../lib/emailTemplates";
import { verifyAndCanonicalizeBoostVideoUrl } from "../lib/boostVideoAsset";
import { listingAudienceFieldsForActivation } from "../lib/boostDelivery";
import { SCOPE_OPTIONS, userInAdminScope, getAdminScopeCities } from "../lib/adminScope";
import { operationalScopeWhere } from "../lib/adminOperationalScope";
import { DELIVERY_FORCE_REVIEW_TYPE, forceReviewHref, withForceReviewInfo } from "../lib/deliveryForceReview";
import { cleanListingImages, hasUsableListingImage } from "../lib/listingMedia";
import { parseAdminUserSearchQuery } from "../lib/adminUserSearch";
import {
  MESSAGE_SYSTEM_AVATAR,
  MESSAGE_SYSTEM_NAME,
  MESSAGE_SYSTEM_SUBTITLE,
  buildControlPresenceBadge,
  formatLastSeenAgoLabel,
  formatLastSeenExact,
  isMessageSystemAccount,
  parseUserAgentLoose,
} from "../lib/adminUserPresence";
import { getActiveSocketCount, getOnlinePresenceTotals, isUserOnline } from "../lib/socketServer";
import {
  buildDevicesFromLoginLogs,
  formatControlUserDisplayId,
  maskEmail,
  maskPhone,
  resolveControlRoles,
} from "../lib/adminUserProfile";
import { reconcileStripePayment, transactionLooksLikeStripe } from "../lib/adminPaymentVerify";
import { assertCanActivateMarketListing } from "../lib/marketQuota";
import { notifySellerListingModeration } from "../lib/listingModerationNotify";
import {
  assertAdminResetRateLimit,
  buildPasswordResetEmail,
  generateResetToken,
  storeAdminResetToken,
} from "../lib/adminPasswordReset";
import {
  requireAdminMfaIfEnrolled,
  getAdminMfaStatus,
  generateTotpSecret,
  generateRecoveryCodes,
  buildOtpauthUrl,
  upsertPendingMfaSecret,
  enableMfa,
  replaceRecoveryCodes,
  getPendingSecret,
  verifyTotp,
} from "../lib/adminMfa";
import {
  EMERGENCY_KEYS,
  getEmergencyBlock,
  getEmergencyFlags,
  isBoolEmergencyKey,
  setEmergencyFlag,
  type EmergencyKey,
} from "../lib/emergencyControls";
import {
  globalSearchIlikePattern,
  looksLikeIdQuery,
  normalizeGlobalSearchQuery,
  rankSearchHit,
} from "../lib/adminGlobalSearch";
import { isGeminiConfigured } from "../lib/geminiProvider";

import { adminPermissions, adminSearchBuckets, ownActivityOnly, validSearchScope } from "../lib/adminAccessPolicy";
import { aggregateCountryDistribution } from "../lib/adminCountryDistribution";
import { adminVideoMedia } from "../lib/adminBoostVideo";
import { listingPreviews, userPreviews, withDeliveryPreviews } from "../lib/adminPreviews";
import { boostActivationLifecycle, isVideoOnlyBoostListing } from "../lib/boostCheckout";
import { videoThumbnailPath } from "../lib/videoPoster";

const router = Router();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function routeParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return String(value[0] ?? "");
  return String(value ?? "");
}

function formatUser(user: typeof usersTable.$inferSelect) {
  const { passwordHash: _, ...rest } = user;
  return rest;
}

/** Safe Flexa Control user row — no passwords, tokens, or raw device/session ids. */
function formatControlUserListRow(
  user: typeof usersTable.$inferSelect,
  opts?: { isOnline?: boolean; nowMs?: number },
) {
  const isSystem = isMessageSystemAccount(user);
  // Presence: live authenticated socket session only — never invent online from
  // createdAt or automated Message System traffic.
  const isOnline = !isSystem && !!opts?.isOnline;
  const presence = buildControlPresenceBadge({
    isSystemAccount: isSystem,
    isBanned: user.isBanned,
    isRestricted: user.isRestricted,
    isOnline,
    lastSeenAt: isSystem ? null : user.lastSeenAt,
    nowMs: opts?.nowMs,
  });
  return {
    id: user.id,
    name: isSystem ? MESSAGE_SYSTEM_NAME : user.name,
    email: user.email,
    phone: user.phone,
    // Official Flexa Market logo for Message System (same asset as chat).
    avatar: isSystem ? MESSAGE_SYSTEM_AVATAR : user.avatar,
    country: isSystem ? null : user.country,
    location: user.location,
    state: user.state,
    neighborhood: user.neighborhood,
    role: user.role,
    isAdmin: user.isAdmin,
    isSuperAdmin: user.isSuperAdmin,
    isBanned: user.isBanned,
    isRestricted: user.isRestricted,
    restrictedUntil: user.restrictedUntil,
    restrictionReason: user.restrictionReason,
    flagReason: user.flagReason,
    isFlagged: user.isFlagged,
    isVerified: user.isVerified,
    // Verified presence timestamp only (null for system / never-seen humans).
    lastSeenAt: isSystem ? null : user.lastSeenAt,
    createdAt: user.createdAt,
    listingCount: user.listingCount,
    isSystemAccount: isSystem,
    subtitle: isSystem
      ? MESSAGE_SYSTEM_SUBTITLE
      : (user.country?.trim() || "Country not set"),
    isOnline,
    presence,
  };
}

export type RiskLevel = "low" | "medium" | "high";
export interface RiskResult { score: number; level: RiskLevel; factors: string[] }

function computeRisk(
  user: typeof usersTable.$inferSelect,
  linkedByIpCount = 0,
  linkedByDeviceCount = 0,
): RiskResult {
  return summarizeAccountSharing({ ...user, linkedByIpCount, linkedByDeviceCount });
}

async function log(adminId: number, action: string, targetType?: string, targetId?: number, details?: string) {
  await db.insert(adminLogsTable).values({ adminId, action, targetType: targetType ?? null, targetId: targetId ?? null, details: details ?? null });
}

// ─── Hierarchical Scope System ────────────────────────────────────────────────

type AdminUser = typeof usersTable.$inferSelect;

/** Parse adminScopeCountries JSON field into a string array (empty = not set) */
function parseAdminCountries(admin: AdminUser): string[] {
  if (!admin.adminScopeCountries) return [];
  try {
    const countries: unknown = JSON.parse(admin.adminScopeCountries);
    return Array.isArray(countries) ? countries.filter((country): country is string => typeof country === "string") : [];
  } catch { return []; }
}

/** Returns ALL countries this admin has scope over (combines single + multi-country fields). Empty = super/global. */
function getAdminCountryList(admin: AdminUser): string[] {
  const multi = parseAdminCountries(admin);
  if (multi.length > 0) return multi;
  if (admin.adminScopeCountry) return [admin.adminScopeCountry];
  return [];
}

/** Returns true if the given country is within the admin's geographic scope. */
function isCountryInAdminScope(admin: AdminUser, country: string | null | undefined): boolean {
  if (admin.isSuperAdmin) return true;
  const countries = getAdminCountryList(admin);
  if (countries.length === 0) return true; // global admin
  return !!country && countries.includes(country);
}

/** Returns a human-readable scope level label */
export function getScopeLevel(admin: AdminUser): string {
  if (getRole(admin) === "superadmin") return "Super Admin";
  if (!validSearchScope(admin)) return "Invalid scope assignment";
  if (admin.adminScopeCity) return "City Admin";
  if (admin.adminScopeDepartment) return "Department Admin";
  const countries = parseAdminCountries(admin);
  if (countries.length > 1) return "Multi-Country Admin";
  if (countries.length === 1 || admin.adminScopeCountry) return "Country Admin";
  return "Global Admin";
}

/** Builds listing-table WHERE conditions enforcing admin's geographic scope */
function getListingScopeConditions(admin: AdminUser): ReturnType<typeof eq>[] {
  if (getRole(admin) === "superadmin") return [];
  if (!validSearchScope(admin)) return [sql`false` as any];
  const conds: ReturnType<typeof eq>[] = [];
  const countries = parseAdminCountries(admin);
  if (countries.length > 0) conds.push(inArray(listingsTable.country!, countries) as any);
  else if (admin.adminScopeCountry) conds.push(eq(listingsTable.country!, admin.adminScopeCountry));
  if (admin.adminScopeCity) conds.push(eq(listingsTable.city!, admin.adminScopeCity));
  else if (admin.adminScopeDepartment) {
    const cities = getAdminScopeCities(admin);
    conds.push(cities.length ? inArray(listingsTable.city!, cities) as any : sql`false` as any);
  }
  return conds;
}

/** Builds user-table WHERE conditions enforcing admin's geographic scope */
function getUserScopeConditions(admin: AdminUser): ReturnType<typeof eq>[] {
  if (getRole(admin) === "superadmin") return [];
  if (!validSearchScope(admin)) return [sql`false` as any];
  const conds: ReturnType<typeof eq>[] = [];
  const countries = parseAdminCountries(admin);
  if (countries.length > 0) conds.push(inArray(usersTable.country!, countries) as any);
  else if (admin.adminScopeCountry) conds.push(eq(usersTable.country!, admin.adminScopeCountry));
  if (admin.adminScopeCity) conds.push(eq(usersTable.location!, admin.adminScopeCity));
  else if (admin.adminScopeDepartment) {
    const cities = getAdminScopeCities(admin);
    conds.push(cities.length ? inArray(usersTable.location!, cities) as any : sql`false` as any);
  }
  return conds;
}

/**
 * 403-guard for user-scoped actions.
 * Returns an error message if the calling admin is not allowed to act on
 * `target`, or null if the action is permitted.
 */
function assertUserInScope(admin: AdminUser, target: AdminUser): string | null {
  if (userInAdminScope(admin, target)) return null;
  const scope = admin.adminScopeCity
    ?? admin.adminScopeDepartment
    ?? getAdminCountryList(admin).join(", ")
    ?? "assigned scope";
  return `Access denied: this user is outside your scope (${scope || "assigned scope"})`;
}

/**
 * 403-guard for listing-scoped actions.
 * Returns an error message if the calling admin is not allowed to act on
 * `listing`, or null if the action is permitted.
 */
function assertListingInScope(admin: AdminUser, listing: typeof listingsTable.$inferSelect): string | null {
  if (admin.isSuperAdmin) return null;
  const countries = parseAdminCountries(admin);
  if (countries.length > 0) {
    if (!listing.country || !countries.includes(listing.country)) {
      return `Access denied: listing is in "${listing.country ?? "unknown"}" — outside your scope (${countries.join(", ")})`;
    }
  } else if (admin.adminScopeCountry && listing.country !== admin.adminScopeCountry) {
    return `Access denied: listing is in "${listing.country ?? "unknown"}" — outside your scope (${admin.adminScopeCountry})`;
  }
  if (admin.adminScopeCity && listing.city !== admin.adminScopeCity) {
    return `Access denied: listing is in "${listing.city ?? "unknown"}" — outside your city scope (${admin.adminScopeCity})`;
  }
  if (admin.adminScopeDepartment && admin.adminScopeCountry && !admin.adminScopeCity) {
    const deptCities = SCOPE_OPTIONS[admin.adminScopeCountry]?.citiesByDept[admin.adminScopeDepartment] ?? [];
    if (deptCities.length === 0 || !listing.city || !deptCities.includes(listing.city)) {
      return `Access denied: listing is in "${listing.city ?? "unknown"}" — outside your department scope (${admin.adminScopeDepartment})`;
    }
  }
  return null;
}

// ─── Stats ────────────────────────────────────────────────────────────────────

/** Exclude soft-deleted / anonymized tombstone accounts from registered-user totals. */
const LIVE_USER_EMAIL = sql`${usersTable.email} NOT LIKE '%@anonymized.flexamarket.invalid'`;

router.get("/admin/stats/online", requireRole("moderator"), async (req, res): Promise<void> => {
  if (req.query.country || (getRole(req.user) !== "superadmin" && (getRole(req.user) !== "admin" || getAdminCountryList(req.user!).length))) {
    res.json({ onlineUsers: null, trafficRestricted: true });
    return;
  }
  // Lightweight presence-only endpoint for 30s dashboard refresh — no heavy aggregates.
  res.json({
    onlineUsers: getOnlineUserCount(),
    definition: "Authenticated users with an active presence heartbeat (not anonymous visitors)",
    refreshedAt: new Date().toISOString(),
  });
});

router.get("/admin/stats", requireRole("moderator"), async (req, res): Promise<void> => {
  const admin = req.user!;
  const lScope = getListingScopeConditions(admin);
  const uScope = getUserScopeConditions(admin);
  const role = getRole(admin);
  const canSeeFinance = hasFinanceAdminAccess(admin) || role === "superadmin";
  const canSeeGlobalTraffic = role === "superadmin" || (role === "admin" && !admin.adminScopeCountry && parseAdminCountries(admin).length === 0);
  const isSuperAdmin = role === "superadmin" || !!admin.isSuperAdmin;

  // Optional country filter for secondary (filtered) stats — never replaces global registered total for Super Admin.
  const countryFilterRaw = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const countryFilter = countryFilterRaw && countryFilterRaw !== "all" ? countryFilterRaw : null;
  if (countryFilter && !isSuperAdmin && !isCountryInAdminScope(admin, countryFilter)) {
    res.status(403).json({ error: `Access denied: country "${countryFilter}" is outside your scope` });
    return;
  }

  const listingWhere = (extra?: any) => {
    const all = [...lScope, ...(extra ? [extra] : []), ...(countryFilter ? [eq(listingsTable.country!, countryFilter)] : [])];
    return all.length ? and(...all) : undefined;
  };
  const userWhere = (extra?: any) => {
    const all = [
      LIVE_USER_EMAIL as any,
      ...uScope,
      ...(countryFilter ? [eq(usersTable.country!, countryFilter)] : []),
      ...(extra ? [extra] : []),
    ];
    return and(...all);
  };
  const scopedReporterIds = db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(userWhere());

  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7); // YYYY-MM
  const yearPrefix = today.slice(0, 4);  // YYYY
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const startOfTodayUtc = new Date();
  startOfTodayUtc.setUTCHours(0, 0, 0, 0);
  // ISO week start (Monday UTC)
  const startOfWeekUtc = new Date(startOfTodayUtc);
  const day = startOfWeekUtc.getUTCDay(); // 0=Sun
  const diffToMonday = day === 0 ? 6 : day - 1;
  startOfWeekUtc.setUTCDate(startOfWeekUtc.getUTCDate() - diffToMonday);
  const startOfMonthUtc = new Date(Date.UTC(startOfTodayUtc.getUTCFullYear(), startOfTodayUtc.getUTCMonth(), 1));
  const activeSince = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  // Paid promotional revenue only — never SUM(boosts.price) without payment_status filter.
  // Scoped admins only see boost revenue tied to listings in their geography.
  const boostRevenueConds: any[] = [eq(boostsTable.paymentStatus, "completed")];
  const boostCountConds: any[] = [eq(boostsTable.paymentStatus, "completed")];
  if (!admin.isSuperAdmin && lScope.length > 0) {
    // Restrict via listing join countries already encoded in listingWhere scope.
  }

  // Global registered users (unique accounts) — Super Admin always sees unscoped platform total.
  // Scoped admins see the maximum their geographic scope allows (never invent broader totals).
  const globalUserWhere = isSuperAdmin
    ? and(LIVE_USER_EMAIL as any)
    : and(LIVE_USER_EMAIL as any, ...uScope);

  const [
    [totalUsers], [totalListings], [activeListings],
    [boostedListings], [featuredListings], [totalBoosts],
    [pendingReports], [flaggedUsers], [bannedUsers], [adminUsers],
    revenueResult,
    [activeSubscriptions], [graceSubscriptions],
    [visitsToday], [visitsMonth], [visitsYear], [visitsAllTime],
    [verifiedSellers], [pendingListings], [newRegistrations],
    [totalOrders], [completedOrders], [cancelledOrders],
    gmvResult, commissionResult, refundResult,
    [globalTotalRegisteredUsers],
    [newRegistrationsToday], [newRegistrationsThisWeek], [newRegistrationsThisMonth],
    [activeUsers], [registeredSellers], [registeredBuyers], [suspendedAccounts],
    usersByCountryRows,
  ] = await Promise.all([
    db.select({ count: count() }).from(usersTable).where(userWhere()),
    db.select({ count: count() }).from(listingsTable).where(listingWhere()),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(eq(listingsTable.status, "available"))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(eq(listingsTable.isBoosted, true))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(eq(listingsTable.isFeatured, true))),
    admin.isSuperAdmin || lScope.length === 0
      ? db.select({ count: count() }).from(boostsTable).where(and(...boostCountConds))
      : db.select({ count: count() }).from(boostsTable)
          .innerJoin(listingsTable, eq(boostsTable.listingId, listingsTable.id))
          .where(and(...boostCountConds, ...lScope)),
    db.select({ count: count() }).from(reportsTable).where(and(
      eq(reportsTable.status, "pending"),
      inArray(reportsTable.reporterId, scopedReporterIds),
    )),
    db.select({ count: count() }).from(usersTable).where(userWhere(eq(usersTable.isFlagged, true))),
    db.select({ count: count() }).from(usersTable).where(userWhere(eq(usersTable.isBanned, true))),
    db.select({ count: count() }).from(usersTable).where(eq(usersTable.isAdmin, true)),
    admin.isSuperAdmin || lScope.length === 0
      ? db.select({ total: sql<number>`COALESCE(SUM(${boostsTable.price}), 0)`, currency: sql<string>`'USD'` })
          .from(boostsTable).where(and(...boostRevenueConds))
      : db.select({ total: sql<number>`COALESCE(SUM(${boostsTable.price}), 0)`, currency: sql<string>`'USD'` })
          .from(boostsTable)
          .innerJoin(listingsTable, eq(boostsTable.listingId, listingsTable.id))
          .where(and(...boostRevenueConds, ...lScope)),
    db.select({ count: count() }).from(vendorSubscriptionsTable).where(eq(vendorSubscriptionsTable.status, "active")),
    db.select({ count: count() }).from(vendorSubscriptionsTable).where(eq(vendorSubscriptionsTable.status, "grace_period")),
    db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
      .from(siteDailyVisitsTable)
      .where(eq(siteDailyVisitsTable.date, today)),
    db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
      .from(siteDailyVisitsTable)
      .where(like(siteDailyVisitsTable.date, `${monthPrefix}%`)),
    db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
      .from(siteDailyVisitsTable)
      .where(like(siteDailyVisitsTable.date, `${yearPrefix}%`)),
    db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
      .from(siteDailyVisitsTable),
    db.select({ count: count() }).from(usersTable).where(userWhere(eq(usersTable.isVerified, true))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(inArray(listingsTable.moderationStatus, ["pending", "flagged"]))),
    db.select({ count: count() }).from(usersTable).where(userWhere(gte(usersTable.createdAt, sevenDaysAgo))),
    db.select({ count: count() }).from(transactionsTable).where(and(
      eq(transactionsTable.type, "purchase"),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    db.select({ count: count() }).from(transactionsTable).where(and(
      eq(transactionsTable.type, "purchase"),
      inArray(transactionsTable.paymentStatus, ["completed", "paid", "released"]),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    db.select({ count: count() }).from(transactionsTable).where(and(
      eq(transactionsTable.type, "purchase"),
      inArray(transactionsTable.paymentStatus, ["cancelled", "canceled", "refunded"]),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    db.select({
      total: sql<number>`COALESCE(SUM(${transactionsTable.amount}), 0)`,
      currency: sql<string>`COALESCE(MIN(${transactionsTable.currency}), 'USD')`,
    }).from(transactionsTable).where(and(
      eq(transactionsTable.type, "purchase"),
      inArray(transactionsTable.paymentStatus, ["completed", "paid", "released"]),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    db.select({
      total: sql<number>`COALESCE(SUM(${transactionsTable.commissionAmount}), 0)`,
    }).from(transactionsTable).where(and(
      eq(transactionsTable.type, "purchase"),
      inArray(transactionsTable.paymentStatus, ["completed", "paid", "released"]),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    db.select({
      total: sql<number>`COALESCE(SUM(${transactionsTable.amount}), 0)`,
    }).from(transactionsTable).where(and(
      eq(transactionsTable.paymentStatus, "refunded"),
      ...(uScope.length || countryFilter ? [inArray(transactionsTable.userId, scopedReporterIds)] : []),
    )),
    // Unique registered accounts (one row per user across all modules)
    db.select({ count: count() }).from(usersTable).where(globalUserWhere),
    db.select({ count: count() }).from(usersTable).where(userWhere(gte(usersTable.createdAt, startOfTodayUtc))),
    db.select({ count: count() }).from(usersTable).where(userWhere(gte(usersTable.createdAt, startOfWeekUtc))),
    db.select({ count: count() }).from(usersTable).where(userWhere(gte(usersTable.createdAt, startOfMonthUtc))),
    // Active = seen in last 30 days and not banned
    db.select({ count: count() }).from(usersTable).where(userWhere(and(
      gte(usersTable.lastSeenAt, activeSince),
      eq(usersTable.isBanned, false),
    ))),
    // Sellers = users with listing_count > 0 (unique accounts, not per-module)
    db.select({ count: count() }).from(usersTable).where(userWhere(sql`${usersTable.listingCount} > 0`)),
    // Buyers = distinct users with at least one purchase transaction
    db.select({ count: sql<number>`COUNT(DISTINCT ${transactionsTable.userId})` })
      .from(transactionsTable)
      .innerJoin(usersTable, eq(transactionsTable.userId, usersTable.id))
      .where(and(
        eq(transactionsTable.type, "purchase"),
        LIVE_USER_EMAIL as any,
        ...uScope,
        ...(countryFilter ? [eq(usersTable.country!, countryFilter)] : []),
      )),
    // Suspended = banned or restricted
    db.select({ count: count() }).from(usersTable).where(userWhere(or(
      eq(usersTable.isBanned, true),
      eq(usersTable.isRestricted, true),
    ))),
    // Country distribution — scoped for non-SA; platform-wide for Super Admin (ignores countryFilter so breakdown stays complete)
    db.select({
      country: usersTable.country,
      count: count(),
    })
      .from(usersTable)
      .where(and(
        LIVE_USER_EMAIL as any,
        ...(isSuperAdmin ? [] : uScope),
      ))
      .groupBy(usersTable.country)
      .orderBy(sql`COUNT(*) DESC`),
  ]);

  const visitStats = {
    visitsToday: Number(visitsToday?.total ?? 0),
    visitsMonth: Number(visitsMonth?.total ?? 0),
    visitsYear: Number(visitsYear?.total ?? 0),
    visitsAllTime: Number(visitsAllTime?.total ?? 0),
  };

  const promotionalRevenueUsd = Number(revenueResult[0]?.total ?? 0);
  const gmv = Number(gmvResult[0]?.total ?? 0);
  const platformCommissions = Number(commissionResult[0]?.total ?? 0);
  const refunds = Number(refundResult[0]?.total ?? 0);
  // Net platform revenue = confirmed commissions + paid promotional boosts − refunds.
  // Currencies are reported separately; amounts are not FX-converted.
  const netPlatformRevenue = platformCommissions + promotionalRevenueUsd - refunds;

  const globalRegistered = Number(globalTotalRegisteredUsers.count);
  const scopedRegistered = Number(totalUsers.count);
  const usersByCountry = aggregateCountryDistribution(usersByCountryRows);

  const metricDefinitions = {
    globalTotalRegisteredUsers: isSuperAdmin
      ? "Unique registered user accounts across all countries and modules (excludes anonymized deleted accounts). Not module registrations."
      : "Unique registered user accounts within administrator geographic scope (excludes anonymized deleted accounts)",
    totalUsers: "Registered users in current filter/scope (filtered when country query applied)",
    onlineUsers: "Authenticated users with an active presence heartbeat — not anonymous visitors",
    activeUsers: "Registered users with lastSeenAt within the last 30 days and not banned",
    newRegistrations: "Users created in the last 7 days (rolling) within current filter/scope",
    newRegistrationsToday: "Users created since 00:00 UTC today within current filter/scope",
    newRegistrationsThisWeek: "Users created since Monday 00:00 UTC within current filter/scope",
    newRegistrationsThisMonth: "Users created since the 1st of the current UTC month within current filter/scope",
    registeredBuyers: "Distinct users with at least one purchase transaction",
    registeredSellers: "Users with listing_count > 0 (unique accounts)",
    verifiedUsers: "Users with is_verified=true (KYC-backed)",
    verifiedSellers: "Alias of verifiedUsers for backward compatibility",
    suspendedAccounts: "Users with is_banned=true OR is_restricted=true",
    anonymousVisitors: "Not counted in registered/online user metrics — see traffic visits* fields",
    activeListings: "Listings with status=available within scope",
    pendingListings: "Listings with moderation_status in (pending, flagged)",
    totalOrders: "Purchase transactions within scope",
    completedOrders: "Purchases with payment_status in (completed, paid, released)",
    cancelledOrders: "Purchases with payment_status in (cancelled, canceled, refunded)",
    gmv: "Sum of purchase amounts with confirmed payment status — not FX-converted across currencies",
    promotionalRevenue: "SUM(boosts.price) WHERE payment_status='completed' only",
    platformCommissions: "SUM(commission_amount) on confirmed purchases",
    refunds: "SUM(amount) WHERE payment_status='refunded'",
    netPlatformRevenue: "platformCommissions + promotionalRevenue − refunds (same-currency assumption; see currencyNote)",
    totalRevenue: "Deprecated alias of promotionalRevenue for backward compatibility — paid boosts only",
  };

  const userStatsBlock = {
    globalTotalRegisteredUsers: globalRegistered,
    totalUsers: scopedRegistered,
    onlineUsers: canSeeGlobalTraffic && !countryFilter ? getOnlineUserCount() : null,
    activeUsers: Number(activeUsers.count),
    newRegistrations: Number(newRegistrations.count),
    newRegistrationsToday: Number(newRegistrationsToday.count),
    newRegistrationsThisWeek: Number(newRegistrationsThisWeek.count),
    newRegistrationsThisMonth: Number(newRegistrationsThisMonth.count),
    registeredBuyers: Number(registeredBuyers.count),
    registeredSellers: Number(registeredSellers.count),
    verifiedUsers: Number(verifiedSellers.count),
    verifiedSellers: Number(verifiedSellers.count),
    suspendedAccounts: Number(suspendedAccounts.count),
    bannedUsers: Number(bannedUsers.count),
    usersByCountry,
    countryFilter: countryFilter,
    filteredActive: !!countryFilter,
  };

  const safeStats = {
    ...userStatsBlock,
    totalListings: Number(totalListings.count),
    activeListings: Number(activeListings.count),
    pendingListings: Number(pendingListings.count),
    pendingReports: Number(pendingReports.count),
    flaggedUsers: Number(flaggedUsers.count),
    // Scope metadata for the frontend to display
    scopeLevel: getScopeLevel(admin),
    scopeCountry: admin.adminScopeCountry ?? null,
    scopeDepartment: admin.adminScopeDepartment ?? null,
    scopeCity: admin.adminScopeCity ?? null,
    metricDefinitions,
  };
  if (role === "moderator") {
    res.json(safeStats);
    return;
  }

  const payload: Record<string, unknown> = {
    ...safeStats,
    boostedListings: Number(boostedListings.count),
    featuredListings: Number(featuredListings.count),
    totalBoosts: Number(totalBoosts.count),
    adminUsers: Number(adminUsers.count),
    activeSubscriptions: Number(activeSubscriptions.count),
    graceSubscriptions: Number(graceSubscriptions.count),
    totalOrders: Number(totalOrders.count),
    completedOrders: Number(completedOrders.count),
    cancelledOrders: Number(cancelledOrders.count),
  };

  if (canSeeGlobalTraffic && !countryFilter) {
    Object.assign(payload, visitStats);
  } else {
    // Scoped admins must not receive unscoped global traffic aggregates.
    Object.assign(payload, {
      visitsToday: null,
      visitsMonth: null,
      visitsYear: null,
      visitsAllTime: null,
      trafficRestricted: true,
    });
  }

  if (canSeeFinance) {
    Object.assign(payload, {
      // Backward-compatible field — now correctly filtered to paid boosts only.
      totalRevenue: promotionalRevenueUsd,
      promotionalRevenue: promotionalRevenueUsd,
      gmv,
      platformCommissions,
      refunds,
      netPlatformRevenue,
      currencyNote: "Amounts are summed in native recorded currency without FX conversion. Prefer currency-aware finance endpoints for multi-currency reporting.",
      gmvCurrency: gmvResult[0]?.currency ?? "USD",
      promotionalRevenueCurrency: "USD",
    });
  } else {
    Object.assign(payload, {
      totalRevenue: null,
      promotionalRevenue: null,
      gmv: null,
      platformCommissions: null,
      refunds: null,
      netPlatformRevenue: null,
      financeRestricted: true,
    });
  }

  res.json(payload);
});


// ─── Site traffic analytics (real aggregates only) ────────────────────────────

function utcDateOffset(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function utcWeekRange(weeksAgo: number): { start: string; end: string } {
  const endOffset = weeksAgo === 0 ? 0 : -7 * weeksAgo;
  const end = utcDateOffset(endOffset);
  const start = utcDateOffset(endOffset - 6);
  return { start, end };
}

function utcMonthPrefix(monthsAgo: number): string {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - monthsAgo);
  return d.toISOString().slice(0, 7);
}

/**
 * GET /admin/analytics/traffic?days=30|period=today|7d|30d|year
 * Unique site visitors + sessions/pageviews/guest-registered/country/device breakdown.
 * Page refresh does not mint a new unique visitor (deduped per visitorKey + UTC day).
 */
router.get("/admin/analytics/traffic", requireAdmin, async (req, res): Promise<void> => {
  // Daily visit totals have no country dimension. Never substitute global counts.
  const admin = req.user!;
  if (req.query.country || (!admin.isSuperAdmin && (admin.adminScopeCountry || parseAdminCountries(admin).length))) {
    res.json({ trafficRestricted: true, series: [] });
    return;
  }
  const period = String(req.query.period ?? "").trim().toLowerCase();
  const daysRaw = parseInt(String(req.query.days ?? "30"), 10);
  let days = Number.isFinite(daysRaw) ? Math.min(Math.max(daysRaw, 1), 366) : 30;
  if (period === "today" || period === "1d") days = 1;
  else if (period === "7d" || period === "7") days = 7;
  else if (period === "30d" || period === "30") days = 30;
  else if (period === "year" || period === "365d") days = 365;

  const today = utcDateOffset(0);
  const yesterday = utcDateOffset(-1);
  const thisWeek = utcWeekRange(0);
  const lastWeek = utcWeekRange(1);
  const thisMonthPrefix = utcMonthPrefix(0);
  const lastMonthPrefix = utcMonthPrefix(1);
  const rangeStart = utcDateOffset(-(days - 1));

  try {
    const [
      [visitsToday],
      [visitsYesterday],
      [visitsThisWeek],
      [visitsLastWeek],
      [visitsThisMonth],
      [visitsLastMonth],
      [visitsAllTime],
      seriesRows,
      activeSessions,
      breakdown,
    ] = await Promise.all([
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable).where(eq(siteDailyVisitsTable.date, today)),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable).where(eq(siteDailyVisitsTable.date, yesterday)),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable)
        .where(and(gte(siteDailyVisitsTable.date, thisWeek.start), lte(siteDailyVisitsTable.date, thisWeek.end))),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable)
        .where(and(gte(siteDailyVisitsTable.date, lastWeek.start), lte(siteDailyVisitsTable.date, lastWeek.end))),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable)
        .where(like(siteDailyVisitsTable.date, `${thisMonthPrefix}%`)),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable)
        .where(like(siteDailyVisitsTable.date, `${lastMonthPrefix}%`)),
      db.select({ total: sql<number>`COALESCE(SUM(${siteDailyVisitsTable.visitCount}), 0)` })
        .from(siteDailyVisitsTable),
      db.select({
        date: siteDailyVisitsTable.date,
        visits: siteDailyVisitsTable.visitCount,
        sessions: siteDailyVisitsTable.sessionCount,
        pageViews: siteDailyVisitsTable.pageViewCount,
      })
        .from(siteDailyVisitsTable)
        .where(and(gte(siteDailyVisitsTable.date, rangeStart), lte(siteDailyVisitsTable.date, today)))
        .orderBy(siteDailyVisitsTable.date),
      countActiveSessions(),
      getVisitorBreakdown(rangeStart, today),
    ]);

    const byDate = new Map(seriesRows.map((r) => [r.date, r]));
    const series: { date: string; visits: number; sessions: number; pageViews: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = utcDateOffset(-i);
      const row = byDate.get(date);
      series.push({
        date,
        visits: Number(row?.visits ?? 0),
        sessions: Number(row?.sessions ?? 0),
        pageViews: Number(row?.pageViews ?? 0),
      });
    }

    const rangeUnique = series.reduce((a, r) => a + r.visits, 0);
    const rangeSessions = series.reduce((a, r) => a + r.sessions, 0);

    res.json({
      summary: {
        visitsToday: Number(visitsToday?.total ?? 0),
        visitsYesterday: Number(visitsYesterday?.total ?? 0),
        visitsThisWeek: Number(visitsThisWeek?.total ?? 0),
        visitsLastWeek: Number(visitsLastWeek?.total ?? 0),
        visitsThisMonth: Number(visitsThisMonth?.total ?? 0),
        visitsLastMonth: Number(visitsLastMonth?.total ?? 0),
        visitsAllTime: Number(visitsAllTime?.total ?? 0),
        onlineUsers: getOnlineUserCount(),
        activeSessions,
        activeNow: Math.max(activeSessions, getOnlineUserCount()),
        rangeUniqueVisitors: rangeUnique,
        rangeSessions,
        rangePageViews: breakdown.pageViews,
        rangeProductViews: breakdown.productViews,
        guestVisitors: breakdown.guests,
        registeredVisitors: breakdown.registered,
      },
      series,
      countries: breakdown.countries,
      devices: breakdown.devices,
      sources: breakdown.sources,
      range: { days, start: rangeStart, end: today, period: period || `${days}d` },
      note: "Unique visitors are deduped per opaque visitorKey + UTC day. Page refreshes and SPA navigations create page views / session heartbeats, not new unique visitors. Guests and registered users are both counted.",
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message ?? "Failed to load traffic analytics" });
  }
});

// ─── Password Hash Stats ──────────────────────────────────────────────────────

const NUDGE_SETTING_KEY = "last_password_nudge_sent_at";
const NUDGE_COOLDOWN_HOURS_KEY = "nudge_cooldown_hours";
const DEFAULT_NUDGE_COOLDOWN_HOURS = 24;
const ALLOWED_COOLDOWN_HOURS = [6, 12, 24, 48, 72] as const;

async function getNudgeCooldownHours(): Promise<number> {
  const [setting] = await db
    .select({ value: platformSettingsTable.value })
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, NUDGE_COOLDOWN_HOURS_KEY));
  const parsed = setting?.value ? parseInt(setting.value, 10) : NaN;
  return !isNaN(parsed) && (ALLOWED_COOLDOWN_HOURS as readonly number[]).includes(parsed)
    ? parsed
    : DEFAULT_NUDGE_COOLDOWN_HOURS;
}

function hoursToMs(hours: number): number {
  return hours * 60 * 60 * 1000;
}

router.get("/admin/password-hash-stats", requireAdmin, async (_req, res): Promise<void> => {
  const SHA256_FILTER = sql`(length(${usersTable.passwordHash}) = 64 AND ${usersTable.passwordHash} ~ '^[0-9a-fA-F]{64}$')`;
  const BCRYPT_FILTER = sql`${usersTable.passwordHash} LIKE '$2%'`;
  const PHONE_ONLY_FILTER = sql`${usersTable.passwordHash} = 'PHONE_ONLY_NO_PASSWORD'`;

  const [row] = await db.select({
    sha256: sql<number>`COUNT(*) FILTER (WHERE ${SHA256_FILTER})`,
    bcrypt: sql<number>`COUNT(*) FILTER (WHERE ${BCRYPT_FILTER})`,
    phoneOnly: sql<number>`COUNT(*) FILTER (WHERE ${PHONE_ONLY_FILTER})`,
    sha256NoPhone: sql<number>`COUNT(*) FILTER (WHERE ${SHA256_FILTER} AND ${usersTable.phone} IS NULL)`,
    other: sql<number>`COUNT(*) FILTER (WHERE NOT ${SHA256_FILTER} AND NOT ${BCRYPT_FILTER} AND NOT ${PHONE_ONLY_FILTER})`,
    // Users eligible to receive the nudge email — all SHA-256 users who can still log in
    // (not banned). notifyEmail is intentionally ignored because this is a
    // security-critical message, not a marketing email.
    eligibleForNudge: sql<number>`COUNT(*) FILTER (WHERE ${SHA256_FILTER} AND ${usersTable.isBanned} = false)`,
    total: count(),
  }).from(usersTable);

  const [[nudgeSetting], nudgeCooldownHours, lastResetRow] = await Promise.all([
    db
      .select({ value: platformSettingsTable.value })
      .from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, NUDGE_SETTING_KEY)),
    getNudgeCooldownHours(),
    db
      .select({ actorName: usersTable.name, createdAt: adminLogsTable.createdAt })
      .from(adminLogsTable)
      .innerJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
      .where(eq(adminLogsTable.action, "reset_nudge_cooldown"))
      .orderBy(desc(adminLogsTable.createdAt))
      .limit(1),
  ]);
  const nudgeCooldownMs = hoursToMs(nudgeCooldownHours);

  const rawNudgeValue = nudgeSetting?.value ?? null;
  const nudgeParsed = rawNudgeValue ? new Date(rawNudgeValue) : null;
  const lastNudgeSentAt = nudgeParsed && !isNaN(nudgeParsed.getTime()) ? nudgeParsed.toISOString() : null;
  const nudgeCooldownEndsAt = lastNudgeSentAt
    ? new Date(new Date(lastNudgeSentAt).getTime() + nudgeCooldownMs).toISOString()
    : null;

  const lastResetEvent = lastResetRow[0] ?? null;

  res.json({
    sha256: Number(row.sha256),
    sha256NoPhone: Number(row.sha256NoPhone),
    bcrypt: Number(row.bcrypt),
    phoneOnly: Number(row.phoneOnly),
    other: Number(row.other),
    eligibleForNudge: Number(row.eligibleForNudge),
    total: Number(row.total),
    lastNudgeSentAt,
    nudgeCooldownEndsAt,
    nudgeCooldownHours,
    lastCooldownResetBy: lastResetEvent ? lastResetEvent.actorName : null,
    lastCooldownResetAt: lastResetEvent ? lastResetEvent.createdAt.toISOString() : null,
  });
});

// ─── Invalidate SHA-256 Passwords (Super Admin only) ─────────────────────────
// Sets all SHA-256 password hashes (for users who have a phone number) to
// PHONE_ONLY_NO_PASSWORD so those users can no longer sign in with their old
// password. They must use the phone OTP flow (/auth/forgot-password) to set a
// new bcrypt password. Accounts with no phone on file are intentionally
// skipped — they have no OTP recovery path and would be permanently locked
// out. The skipped count is returned so admins can handle those accounts
// separately. This action is irreversible and is logged in the admin audit log.

router.post("/admin/invalidate-sha256-passwords", requireSuperAdmin, async (req, res): Promise<void> => {
  const SHA256_CONDITION = sql`length(${usersTable.passwordHash}) = 64 AND ${usersTable.passwordHash} ~ '^[0-9a-fA-F]{64}$'`;

  // Count SHA-256 accounts with no phone before touching anything
  const [skipRow] = await db
    .select({ count: count() })
    .from(usersTable)
    .where(sql`${SHA256_CONDITION} AND ${usersTable.phone} IS NULL`);
  const skipped = Number(skipRow.count);

  // Only invalidate accounts that have a phone number and can recover via OTP
  const result = await db
    .update(usersTable)
    .set({ passwordHash: "PHONE_ONLY_NO_PASSWORD" })
    .where(sql`${SHA256_CONDITION} AND ${usersTable.phone} IS NOT NULL`)
    .returning({ id: usersTable.id });

  const affected = result.length;
  await log(req.userId!, "invalidate_sha256_passwords", undefined, undefined,
    `Force-invalidated ${affected} SHA-256 password hash(es) — accounts must reset via phone OTP; ${skipped} skipped (no phone on file)`);

  res.json({
    message: `${affected} SHA-256 password hash(es) invalidated. Affected users must reset their password via phone OTP.`,
    affected,
    skipped,
    ...(skipped > 0 ? { warning: `${skipped} SHA-256 account(s) were skipped because they have no phone number on file and cannot recover via OTP. Review these accounts manually.` } : {}),
  });
});

// ─── Notify Legacy-Password Users (Super Admin only) ─────────────────────────
// Sends a password-upgrade reminder email to every non-banned user whose
// password is still stored as a plain SHA-256 hex hash.  The notifyEmail
// preference is intentionally ignored — this is a security-critical message,
// not a marketing email, so all reachable accounts are included.
// Every trigger is recorded in the admin audit log (including zero-send runs).

router.post("/admin/notify-legacy-password-users", requireSuperAdmin, async (req, res): Promise<void> => {
  // ── Cooldown check ──────────────────────────────────────────────────────────
  const [[nudgeSetting], nudgeCooldownHours] = await Promise.all([
    db
      .select({ value: platformSettingsTable.value })
      .from(platformSettingsTable)
      .where(eq(platformSettingsTable.key, NUDGE_SETTING_KEY)),
    getNudgeCooldownHours(),
  ]);
  const nudgeCooldownMs = hoursToMs(nudgeCooldownHours);

  if (nudgeSetting?.value) {
    const lastSent = new Date(nudgeSetting.value);
    if (!isNaN(lastSent.getTime())) {
      const cooldownEndsAt = new Date(lastSent.getTime() + nudgeCooldownMs);
      if (cooldownEndsAt > new Date()) {
        await log(
          req.userId!,
          "notify_legacy_password_users_blocked",
          undefined,
          undefined,
          `Blocked email blast attempt — cooldown active until ${cooldownEndsAt.toISOString()} (last sent: ${lastSent.toISOString()})`,
        );
        res.status(429).json({
          error: `A password-upgrade email blast was already sent recently. You can send the next one after ${cooldownEndsAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC.`,
          cooldownEndsAt: cooldownEndsAt.toISOString(),
          lastSentAt: lastSent.toISOString(),
        });
        return;
      }
    }
  }

  const SHA256_CONDITION = sql`length(${usersTable.passwordHash}) = 64 AND ${usersTable.passwordHash} ~ '^[0-9a-fA-F]{64}$'`;

  // Target all SHA-256 users who can still log in (not banned).
  // notifyEmail is intentionally ignored because this is a security-critical
  // message — users must be made aware regardless of marketing preferences.
  const legacyUsers = await db
    .select({ id: usersTable.id, email: usersTable.email, name: usersTable.name })
    .from(usersTable)
    .where(sql`${SHA256_CONDITION} AND ${usersTable.isBanned} = false`);

  if (legacyUsers.length === 0) {
    await log(
      req.userId!,
      "notify_legacy_password_users",
      undefined,
      undefined,
      "Password-upgrade reminder email campaign triggered — no eligible users found (0 sent)",
    );
    res.json({ sent: 0, total: 0, message: "No users with legacy SHA-256 passwords found." });
    return;
  }

  const appDomain = (process.env["REPLIT_DOMAINS"] ?? "").split(",")[0]?.trim() || "flexamarket.com";
  const settingsUrl = `https://${appDomain}/settings/security`;

  const subject = "Action Required: Upgrade Your Password";
  const text = [
    "Hello,",
    "",
    "Our platform recently upgraded its security infrastructure. Your account still uses an older password format that will be phased out soon.",
    "",
    "Please log in and change your password now to avoid losing access to your account:",
    settingsUrl,
    "",
    "Steps:",
    "1. Log in to your account",
    "2. Go to Settings → Security",
    "3. Set a new password",
    "",
    "If you have any questions, feel free to contact our support team.",
    "",
    "— The FLEXA MARKET Team",
  ].join("\n");

  const html = `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:32px 0;">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.08);">
        <tr><td style="background:#f59e0b;padding:24px 32px;">
          <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">Action Required: Upgrade Your Password</h1>
        </td></tr>
        <tr><td style="padding:32px;">
          <p style="margin:0 0 16px;color:#374151;font-size:15px;line-height:1.6;">Hello,</p>
          <p style="margin:0 0 16px;color:#374151;font-size:15px;line-height:1.6;">
            Our platform recently upgraded its security infrastructure. Your account still uses an older password format that will be phased out soon.
          </p>
          <p style="margin:0 0 24px;color:#374151;font-size:15px;line-height:1.6;">
            Please update your password now to avoid losing access to your account.
          </p>
          <div style="text-align:center;margin:0 0 28px;">
            <a href="${settingsUrl}" style="display:inline-block;background:#f59e0b;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 32px;border-radius:8px;">
              Change My Password
            </a>
          </div>
          <p style="margin:0 0 8px;color:#6b7280;font-size:13px;line-height:1.5;"><strong>Steps:</strong></p>
          <ol style="margin:0 0 24px;padding-left:20px;color:#6b7280;font-size:13px;line-height:1.8;">
            <li>Log in to your account</li>
            <li>Go to <strong>Settings → Security</strong></li>
            <li>Set a new password</li>
          </ol>
          <p style="margin:0;color:#9ca3af;font-size:12px;line-height:1.5;">
            If you have any questions, contact our support team. You received this email because you have an account on FLEXA MARKET.
          </p>
        </td></tr>
        <tr><td style="background:#f3f4f6;padding:16px 32px;text-align:center;">
          <p style="margin:0;color:#9ca3af;font-size:12px;">© FLEXA MARKET. All rights reserved.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`.trim();

  // Stamp the blast timestamp BEFORE sending to close the concurrency window.
  // Two simultaneous requests could both pass the cooldown check above, but only
  // one will actually send because the upsert is idempotent — the second request's
  // POST will either be serialized after this upsert (and blocked by the cooldown
  // re-check on the next call) or will overwrite with the same time window.
  // Writing before send is intentional: even a partially-delivered blast should
  // start the cooldown clock so admins cannot immediately re-trigger.
  const sentAt = new Date().toISOString();
  await db
    .insert(platformSettingsTable)
    .values({ key: NUDGE_SETTING_KEY, value: sentAt })
    .onConflictDoUpdate({ target: platformSettingsTable.key, set: { value: sentAt, updatedAt: new Date() } });

  const recipients = legacyUsers.map(u => ({ email: u.email, name: u.name }));
  const sent = await sendEmailBatch(recipients, subject, text, html);

  await log(
    req.userId!,
    "notify_legacy_password_users",
    undefined,
    undefined,
    `Sent password-upgrade reminder emails to ${sent} of ${legacyUsers.length} eligible user(s) with legacy SHA-256 passwords`,
  );

  res.json({
    sent,
    total: legacyUsers.length,
    lastNudgeSentAt: sentAt,
    nudgeCooldownEndsAt: new Date(new Date(sentAt).getTime() + nudgeCooldownMs).toISOString(),
    message: sent === legacyUsers.length
      ? `Reminder emails sent to all ${sent} user(s) with legacy passwords.`
      : `Reminder emails sent to ${sent} of ${legacyUsers.length} eligible user(s). ${legacyUsers.length - sent} failed — check server logs.`,
  });
});

// ─── Reset Nudge Cooldown (Super Admin only) ──────────────────────────────────

router.post("/admin/reset-nudge-cooldown", requireSuperAdmin, async (req, res): Promise<void> => {
  await db.delete(platformSettingsTable).where(eq(platformSettingsTable.key, NUDGE_SETTING_KEY));
  await log(req.userId!, "reset_nudge_cooldown", undefined, undefined,
    "Manually reset the password-upgrade email blast cooldown");
  res.json({ message: "Cooldown reset — blast can be sent immediately." });
});

// ─── Update Nudge Cooldown Duration (Super Admin only) ────────────────────────

router.post("/admin/nudge-cooldown-settings", requireSuperAdmin, async (req, res): Promise<void> => {
  const { hours } = req.body as { hours: unknown };
  const parsed = typeof hours === "number" ? hours : parseInt(String(hours), 10);
  if (isNaN(parsed) || !(ALLOWED_COOLDOWN_HOURS as readonly number[]).includes(parsed)) {
    res.status(400).json({ error: `Invalid cooldown. Allowed values: ${ALLOWED_COOLDOWN_HOURS.join(", ")} hours.` });
    return;
  }
  await db
    .insert(platformSettingsTable)
    .values({ key: NUDGE_COOLDOWN_HOURS_KEY, value: String(parsed) })
    .onConflictDoUpdate({ target: platformSettingsTable.key, set: { value: String(parsed), updatedAt: new Date() } });
  await log(req.userId!, "update_nudge_cooldown_duration", undefined, undefined,
    `Updated email blast cooldown duration to ${parsed}h`);
  res.json({ nudgeCooldownHours: parsed });
});

// ─── Users ────────────────────────────────────────────────────────────────────

router.get("/admin/users", requireAdmin, async (req, res): Promise<void> => {
  const { country, q, status } = req.query as Record<string, string>;
  const admin = req.user!;
  const scopeConds = getUserScopeConditions(admin);
  const conditions: any[] = [...scopeConds];
  // Country filter applies on top of scope so search spans every account the
  // admin may view (no client-page limit) while respecting the selected market.
  if (country && country !== "all") {
    conditions.push(eq(usersTable.country, country));
  }
  const search = parseAdminUserSearchQuery(typeof q === "string" ? q : "");
  if (search) {
    const phonePart = search.phoneDigits
      ? sql`regexp_replace(coalesce(${usersTable.phone}, ''), '[^0-9]', '', 'g') = ${search.phoneDigits}`
      : sql`false`;
    conditions.push(
      or(
        ilike(usersTable.name, search.namePattern),
        // Exact email (case-insensitive) OR partial email match.
        sql`lower(btrim(coalesce(${usersTable.email}, ''))) = ${search.emailExact}`,
        ilike(usersTable.email, search.namePattern),
        phonePart,
      )!,
    );
  }
  if (status === "banned" || status === "blocked") conditions.push(eq(usersTable.isBanned, true));
  else if (status === "suspended" || status === "restricted") {
    conditions.push(eq(usersTable.isRestricted, true));
    conditions.push(eq(usersTable.isBanned, false));
  } else if (status === "active") {
    conditions.push(eq(usersTable.isBanned, false));
    conditions.push(eq(usersTable.isRestricted, false));
  } else if (status === "inactive") {
    // No recent session in 30 days and not banned/suspended
    conditions.push(eq(usersTable.isBanned, false));
    conditions.push(eq(usersTable.isRestricted, false));
    conditions.push(
      or(
        sql`${usersTable.lastSeenAt} IS NULL`,
        sql`${usersTable.lastSeenAt} < NOW() - INTERVAL '30 days'`,
      )!,
    );
  }
  // Server-side search across the full authorized set — no LIMIT / page window.
  const users = await db.select().from(usersTable)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(usersTable.createdAt));
  const nowMs = Date.now();
  res.json(
    users.map((u) =>
      formatControlUserListRow(u, {
        isOnline: isUserOnline(u.id),
        nowMs,
      }),
    ),
  );
});

/** Registered country is immutable via Control — reject all admin set/clear attempts. */
function rejectAdminCountryMutation(res: import("express").Response): void {
  res.status(403).json({
    error: "Registered country is read-only. Administrators cannot change or clear a user’s country.",
    code: "COUNTRY_READ_ONLY",
  });
}

/** Flexa Control user detail — Overview / Sales / Activity / Audit payload. */
router.get("/admin/users/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid user id" }); return; }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  // Country-scope + role gate — restricted admins cannot open out-of-scope accounts.
  const scopeErr = assertUserInScope(req.user!, user);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  const isSystem = isMessageSystemAccount(user);
  // Live socket presence only — not wall-clock lastSeenAt proximity.
  const isOnline = !isSystem && isUserOnline(user.id);
  const lastSeen = !isSystem && user.lastSeenAt ? new Date(user.lastSeenAt).getTime() : 0;

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);

  // Root cause fix: user_restrictions uses `restricted_at`, not `created_at`.
  // Selecting the missing column threw and Express returned HTTP 500
  // ("Internal server error") for every User Details open.
  const [salesRows, purchaseRows, listingCountRow, visitsTodayRow, recentLogins, restrictionHistory, auditRows] = await Promise.all([
    db.select({
      id: transactionsTable.id,
      listingId: transactionsTable.listingId,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentStatus: transactionsTable.paymentStatus,
      description: transactionsTable.description,
      sellerEarnings: transactionsTable.sellerEarnings,
      commissionAmount: transactionsTable.commissionAmount,
      createdAt: transactionsTable.createdAt,
    }).from(transactionsTable)
      .where(eq(transactionsTable.sellerUserId, id))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(50),
    db.select({
      id: transactionsTable.id,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentStatus: transactionsTable.paymentStatus,
      createdAt: transactionsTable.createdAt,
    }).from(transactionsTable)
      .where(and(eq(transactionsTable.userId, id), eq(transactionsTable.type, "purchase")))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(50),
    db.select({ count: count() }).from(listingsTable).where(eq(listingsTable.sellerId, id)),
    db.select({ count: count() }).from(loginLogsTable).where(and(
      eq(loginLogsTable.userId, id),
      gte(loginLogsTable.createdAt, dayStart),
    )),
    db.select({
      id: loginLogsTable.id,
      action: loginLogsTable.action,
      ip: loginLogsTable.ip,
      userAgent: loginLogsTable.userAgent,
      createdAt: loginLogsTable.createdAt,
    }).from(loginLogsTable)
      .where(eq(loginLogsTable.userId, id))
      .orderBy(desc(loginLogsTable.createdAt))
      .limit(40),
    db.select({
      id: userRestrictionsTable.id,
      reason: userRestrictionsTable.reason,
      durationDays: userRestrictionsTable.durationDays,
      notes: userRestrictionsTable.notes,
      isActive: userRestrictionsTable.isActive,
      expiresAt: userRestrictionsTable.expiresAt,
      createdAt: userRestrictionsTable.restrictedAt,
      adminId: userRestrictionsTable.adminId,
    }).from(userRestrictionsTable)
      .where(eq(userRestrictionsTable.userId, id))
      .orderBy(desc(userRestrictionsTable.restrictedAt))
      .limit(40),
    db.select({
      id: adminAuditLogsTable.id,
      auditId: adminAuditLogsTable.auditId,
      actionType: adminAuditLogsTable.actionType,
      description: adminAuditLogsTable.description,
      actorName: adminAuditLogsTable.actorName,
      actorRole: adminAuditLogsTable.actorRole,
      // Intentionally omit metadata / sessionId / ip / userAgent — no raw session ids.
      riskLevel: adminAuditLogsTable.riskLevel,
      createdAt: adminAuditLogsTable.createdAt,
    }).from(adminAuditLogsTable)
      .where(and(
        eq(adminAuditLogsTable.targetType, "user"),
        eq(adminAuditLogsTable.targetId, id),
      ))
      .orderBy(desc(adminAuditLogsTable.createdAt))
      .limit(50),
  ]);

  const completedSales = salesRows.filter(s => s.paymentStatus === "completed" || s.paymentStatus === "paid" || s.paymentStatus === "released");
  const netSales = completedSales.reduce((sum, s) => sum + (Number(s.sellerEarnings ?? s.amount) || 0), 0);
  const currency = completedSales[0]?.currency ?? salesRows[0]?.currency ?? purchaseRows[0]?.currency ?? "USD";
  const completedPurchases = purchaseRows.filter(s => s.paymentStatus === "completed" || s.paymentStatus === "paid" || s.paymentStatus === "released");
  const buyerSpend = completedPurchases.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

  const accountType = user.isSuperAdmin
    ? "Super Admin"
    : user.isAdmin
      ? "Admin"
      : user.role === "moderator"
        ? "Moderator"
        : user.listingCount > 0 || (listingCountRow[0]?.count ?? 0) > 0
          ? "Seller"
          : "Buyer";

  // Account status (Active/Inactive/Suspended/Blocked) is independent of online presence.
  const accountStatus = user.isBanned
    ? "blocked"
    : user.isRestricted
      ? "suspended"
      : (lastSeen > 0 && Date.now() - lastSeen < 30 * 86_400_000)
        ? "active"
        : "inactive";

  const presence = buildControlPresenceBadge({
    isSystemAccount: isSystem,
    isBanned: user.isBanned,
    isRestricted: user.isRestricted,
    isOnline,
    lastSeenAt: isSystem ? null : user.lastSeenAt,
  });
  const lastSeenExact = isSystem
    ? null
    : formatLastSeenExact(user.lastSeenAt);
  const lastSeenIso = !isSystem && user.lastSeenAt
    ? new Date(user.lastSeenAt).toISOString()
    : null;

  const latestLogin = recentLogins[0] ?? null;
  const deviceInfo = latestLogin
    ? parseUserAgent(latestLogin.userAgent)
    : { device: "Unavailable", os: "Unavailable", browser: "Unavailable" };

  const addressParts = isSystem
    ? []
    : [user.neighborhood, user.location, user.state, user.country]
      .map((p) => (typeof p === "string" ? p.trim() : ""))
      .filter(Boolean);
  const savedAddress = addressParts.length > 0 ? addressParts.join(", ") : null;

  // Derive session/device summaries from login history (no raw session tokens).
  const deviceMap = new Map<string, {
    device: string; os: string; browser: string;
    lastSeenAt: string; count: number;
  }>();
  for (const log of recentLogins) {
    const parsed = parseUserAgent(log.userAgent);
    const key = `${parsed.device}|${parsed.os}|${parsed.browser}`;
    const existing = deviceMap.get(key);
    const ts = new Date(log.createdAt).toISOString();
    if (existing) {
      existing.count += 1;
      if (new Date(ts) > new Date(existing.lastSeenAt)) existing.lastSeenAt = ts;
    } else {
      deviceMap.set(key, { ...parsed, lastSeenAt: ts, count: 1 });
    }
  }
  const commonDevices = Array.from(deviceMap.values())
    .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime());

  const sessions = recentLogins.slice(0, 12).map((log) => {
    const parsed = parseUserAgent(log.userAgent);
    return {
      action: log.action,
      at: log.createdAt,
      device: parsed.device,
      os: parsed.os,
      browser: parsed.browser,
      // IP is admin-visible activity context; never a session token.
      ip: log.ip || null,
    };
  });

  const isSuperAdminViewer = !!req.user?.isSuperAdmin || getRole(req.user) === "superadmin";
  const roles = resolveControlRoles({
    ...user,
    listingCount: listingCountRow[0]?.count ?? user.listingCount ?? 0,
    isSystemAccount: isSystem,
  });
  const displayId = formatControlUserDisplayId(user.id);
  // Super admins see full contact; country admins get masked values.
  const emailFull = isSystem ? null : user.email;
  const phoneFull = isSystem ? null : user.phone;
  const emailDisplay = isSystem
    ? "Unavailable"
    : isSuperAdminViewer
      ? (emailFull || "Unavailable")
      : maskEmail(emailFull);
  const phoneDisplay = isSystem
    ? "Unavailable"
    : isSuperAdminViewer
      ? (phoneFull || "Unavailable")
      : maskPhone(phoneFull);

  const kycRow = await db.execute(sql`SELECT kyc_status, (kyc_document_url IS NOT NULL AND kyc_selfie_url IS NOT NULL) AS ready FROM users WHERE id = ${id}`);
  const kyc = kycRow.rows[0] as { kyc_status?: string | null; ready?: boolean } | undefined;
  res.json({
    user: {
      ...formatControlUserListRow(user, { isOnline }),
      kycStatus: kyc?.kyc_status ?? "not_submitted",
      kycReady: kyc?.kyc_status === "pending" && !!kyc?.ready,
      displayId,
      email: emailFull,
      phone: phoneFull,
      emailDisplay,
      phoneDisplay,
      emailMasked: !isSuperAdminViewer && !isSystem,
      phoneMasked: !isSuperAdminViewer && !isSystem,
      countryDisplay: isSystem
        ? MESSAGE_SYSTEM_SUBTITLE
        : (user.country?.trim() ? user.country : "Country not set"),
      savedAddress,
      address: {
        neighborhood: isSystem ? null : (user.neighborhood ?? null),
        city: isSystem ? null : (user.location ?? null),
        state: isSystem ? null : (user.state ?? null),
        country: isSystem ? null : (user.country ?? null),
        display: savedAddress,
      },
      accountType: isSystem ? "System Account" : accountType,
      roles,
      isVerified: !!user.isVerified,
      signupDate: user.createdAt,
      accountStatus,
      isOnline,
      isSystemAccount: isSystem,
      presence,
      // System accounts cannot be blocked/suspended via ordinary actions.
      canRestrict: !isSystem,
      canMessage: !isSystem,
    },
    overview: {
      ordersSold: completedSales.length,
      netSales,
      ordersBought: completedPurchases.length,
      buyerSpend,
      currency,
      periodLabel: "All time",
      visitsToday: visitsTodayRow[0]?.count ?? 0,
      listingCount: listingCountRow[0]?.count ?? 0,
      restriction: user.isRestricted
        ? {
            reason: user.restrictionReason,
            until: user.restrictedUntil,
          }
        : null,
      blockReason: user.isBanned ? (user.flagReason ?? null) : null,
    },
    sales: {
      periodLabel: "All time (completed sales)",
      items: salesRows,
      totals: { ordersSold: completedSales.length, netSales, currency },
    },
    purchases: {
      periodLabel: "All time (completed purchases)",
      items: purchaseRows.slice(0, 20),
      totals: { ordersBought: completedPurchases.length, buyerSpend, currency },
    },
    activity: {
      isOnline,
      onlineStatus: isSystem
        ? "Unavailable"
        : isOnline
          ? "online"
          : (lastSeen > 0 ? "offline" : "Unavailable"),
      // Verified presence only — do not fall back to login logs / createdAt.
      lastSeenAt: lastSeenIso,
      lastSeenExact: lastSeenExact ?? "Unavailable",
      lastSeenLabel: presence.label,
      visitsToday: visitsTodayRow[0]?.count ?? 0,
      device: isSystem ? "Unavailable" : (deviceInfo.device || "Unavailable"),
      os: isSystem ? "Unavailable" : (deviceInfo.os || "Unavailable"),
      browser: isSystem ? "Unavailable" : (deviceInfo.browser || "Unavailable"),
      sessions: isSystem ? [] : sessions,
      commonDevices: isSystem ? [] : commonDevices,
      latestLogin: isSystem || !latestLogin
        ? null
        : {
            action: latestLogin.action,
            at: latestLogin.createdAt,
            ip: latestLogin.ip || null,
            ...deviceInfo,
          },
    },
    audit: {
      restrictions: restrictionHistory,
      actions: auditRows,
    },
    links: {
      orders: `/admin/deliveries?userId=${id}`,
      products: `/admin/listings?sellerId=${id}`,
      payments: `/admin/transactions?userId=${id}`,
      tickets: `/admin/support?userId=${id}`,
      reports: `/admin/reports?userId=${id}`,
      moderation: `/admin/moderation?userId=${id}`,
      security: `/admin/security?userId=${id}`,
      devices: `/admin/users/${id}?view=devices`,
      message: `/messages?withUser=${id}`,
    },
  });
});

/** Devices & Sessions — login-history devices + live socket session counts. */
router.get("/admin/users/:id/devices", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid user id" }); return; }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, user);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  if (isMessageSystemAccount(user)) {
    res.json({
      user: {
        id: user.id,
        name: MESSAGE_SYSTEM_NAME,
        displayId: formatControlUserDisplayId(user.id),
        isSystemAccount: true,
      },
      totals: {
        knownDevices: 0,
        devicesWithActiveSessions: 0,
        activeSessions: 0,
      },
      knownDevices: [],
      note: "System Account — human device and session history does not apply.",
      footer: "Active sessions can remain open while the user is offline.",
    });
    return;
  }

  const logs = await db.select({
    action: loginLogsTable.action,
    userAgent: loginLogsTable.userAgent,
    createdAt: loginLogsTable.createdAt,
  }).from(loginLogsTable)
    .where(eq(loginLogsTable.userId, id))
    .orderBy(desc(loginLogsTable.createdAt))
    .limit(200);

  const built = buildDevicesFromLoginLogs(logs, {
    activeSocketCount: getActiveSocketCount(id),
    formatLastSeen: (at) => formatLastSeenAgoLabel(at),
  });

  res.json({
    user: {
      id: user.id,
      name: user.name,
      displayId: formatControlUserDisplayId(user.id),
      isSystemAccount: false,
    },
    totals: {
      knownDevices: built.knownDeviceCount,
      devicesWithActiveSessions: built.devicesWithActiveSessions,
      activeSessions: built.activeSessionCount,
    },
    knownDevices: built.knownDevices.map((d) => ({
      key: d.key,
      label: d.label,
      modelNote: d.modelNote,
      modelAvailable: d.modelAvailable,
      os: d.os,
      browser: d.browser,
      sessionCount: d.sessionCount,
      activeSessionCount: d.activeSessionCount,
      lastSeenAt: d.lastSeenAt,
      lastSeenLabel: d.lastSeenLabel,
      lastSeenExact: d.lastSeenAt ? formatLastSeenExact(d.lastSeenAt) : "Unavailable",
      badges: d.badges,
      history: d.history,
    })),
    unmatchedActiveSessions: built.unmatchedActiveSessions,
    footer: "Active sessions can remain open while the user is offline.",
  });
});

/** Invalidate all JWTs for the user (sign out every session). */
router.post("/admin/users/:id/sign-out-all", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid user id" }); return; }
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  if (isMessageSystemAccount(target)) {
    res.status(400).json({ error: "Cannot sign out the Message System account" }); return;
  }
  if (target.isSuperAdmin && !req.user?.isSuperAdmin) {
    res.status(403).json({ error: "Cannot sign out a Super Admin" }); return;
  }
  const now = new Date(Math.floor(Date.now() / 1000) * 1000);
  await db.update(usersTable).set({ tokenInvalidatedAt: now } as any).where(eq(usersTable.id, id));
  await logAdminAction(req, {
    actionType: "user_sign_out_all",
    actionCategory: "security",
    description: `Signed out all sessions for ${target.name}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    riskLevel: "high",
    metadata: { reason: typeof req.body?.reason === "string" ? req.body.reason : null },
  });
  res.json({ success: true });
});

/** Add an internal admin note to the audit trail. */
router.post("/admin/users/:id/internal-note", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid user id" }); return; }
  const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
  if (!note || note.length < 3) {
    res.status(400).json({ error: "A note of at least 3 characters is required" }); return;
  }
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await logAdminAction(req, {
    actionType: "user_internal_note",
    actionCategory: "user",
    description: note.slice(0, 500),
    targetType: "user",
    targetId: id,
    targetName: target.name,
    riskLevel: "low",
    metadata: { note: note.slice(0, 2000) },
  });
  res.json({ success: true });
});

router.get("/admin/users/:id/activity", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, user);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  const ACTIVE_DELIVERY_STATUSES = ["waiting", "accepted", "picked_up", "in_transit", "arrived", "seller_delivering", "seller_arrived"];

  const [listings, purchases, sales, loginLogs, wallet, activeDeliveriesBuyer, activeDeliveriesSeller, activeDebts, subscription] = await Promise.all([
    // Listings created by user
    db.select({ id: listingsTable.id, title: listingsTable.title, status: listingsTable.status, createdAt: listingsTable.createdAt, price: listingsTable.price, currency: sql<string>`${listingsTable}.currency` })
      .from(listingsTable).where(eq(listingsTable.sellerId, id)).orderBy(desc(listingsTable.createdAt)).limit(30),

    // Purchases made by user
    db.select({
      id: transactionsTable.id,
      listingId: transactionsTable.listingId,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      description: transactionsTable.description,
      createdAt: transactionsTable.createdAt,
    }).from(transactionsTable)
      .where(and(eq(transactionsTable.userId, id), eq(transactionsTable.type, "purchase")))
      .orderBy(desc(transactionsTable.createdAt)).limit(30),

    // Sales made by user (as seller)
    db.select({
      id: transactionsTable.id,
      listingId: transactionsTable.listingId,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      description: transactionsTable.description,
      commissionAmount: transactionsTable.commissionAmount,
      sellerEarnings: transactionsTable.sellerEarnings,
      createdAt: transactionsTable.createdAt,
    }).from(transactionsTable)
      .where(eq(transactionsTable.sellerUserId, id))
      .orderBy(desc(transactionsTable.createdAt)).limit(30),

    // Login history
    db.select({ id: loginLogsTable.id, action: loginLogsTable.action, ip: loginLogsTable.ip, userAgent: loginLogsTable.userAgent, createdAt: loginLogsTable.createdAt })
      .from(loginLogsTable).where(eq(loginLogsTable.userId, id)).orderBy(desc(loginLogsTable.createdAt)).limit(30),

    // Wallet balance
    db.select({ balanceUsd: promoWalletTable.balanceUsd, promoBalance: promoWalletTable.promoBalance })
      .from(promoWalletTable).where(eq(promoWalletTable.userId, id)).limit(1),

    // Active deliveries where user is buyer
    db.select({
      id: deliveriesTable.id, status: deliveriesTable.status, deliveryMethod: deliveriesTable.deliveryMethod,
      deliveryCity: deliveriesTable.deliveryCity, totalAmount: deliveriesTable.totalAmount,
      currency: deliveriesTable.currency, createdAt: deliveriesTable.createdAt, updatedAt: deliveriesTable.updatedAt,
      role: sql<string>`'buyer'`,
    }).from(deliveriesTable)
      .where(and(eq(deliveriesTable.buyerId, id), inArray(deliveriesTable.status, ACTIVE_DELIVERY_STATUSES)))
      .orderBy(desc(deliveriesTable.updatedAt)).limit(15),

    // Active deliveries where user is seller
    db.select({
      id: deliveriesTable.id, status: deliveriesTable.status, deliveryMethod: deliveriesTable.deliveryMethod,
      deliveryCity: deliveriesTable.deliveryCity, totalAmount: deliveriesTable.totalAmount,
      currency: deliveriesTable.currency, createdAt: deliveriesTable.createdAt, updatedAt: deliveriesTable.updatedAt,
      role: sql<string>`'seller'`,
    }).from(deliveriesTable)
      .where(and(eq(deliveriesTable.sellerId, id), inArray(deliveriesTable.status, ACTIVE_DELIVERY_STATUSES)))
      .orderBy(desc(deliveriesTable.updatedAt)).limit(15),

    // Active debts
    db.select({
      id: flexCardDebtsTable.id, reason: flexCardDebtsTable.reason, referenceCode: flexCardDebtsTable.referenceCode,
      originalAmountUsd: flexCardDebtsTable.originalAmountUsd, outstandingUsd: flexCardDebtsTable.outstandingUsd,
      status: flexCardDebtsTable.status, deadline: flexCardDebtsTable.deadline, createdAt: flexCardDebtsTable.createdAt,
    }).from(flexCardDebtsTable)
      .where(and(eq(flexCardDebtsTable.userId, id), eq(flexCardDebtsTable.status, "active")))
      .orderBy(desc(flexCardDebtsTable.createdAt)).limit(10),

    // Current subscription
    db.select({
      id: vendorSubscriptionsTable.id, plan: vendorSubscriptionsTable.plan, status: vendorSubscriptionsTable.status,
      startedAt: vendorSubscriptionsTable.startedAt, expiresAt: vendorSubscriptionsTable.expiresAt,
      amountUsd: vendorSubscriptionsTable.amountUsd, interval: vendorSubscriptionsTable.interval,
      createdAt: vendorSubscriptionsTable.createdAt,
    }).from(vendorSubscriptionsTable)
      .where(eq(vendorSubscriptionsTable.userId, id))
      .orderBy(desc(vendorSubscriptionsTable.createdAt)).limit(1),
  ]);

  // Merge buyer/seller active deliveries, deduplicate by id
  const seenDeliveries = new Set<number>();
  const activeDeliveries: typeof activeDeliveriesBuyer = [];
  for (const d of [...activeDeliveriesBuyer, ...activeDeliveriesSeller]) {
    if (!seenDeliveries.has(d.id)) { seenDeliveries.add(d.id); activeDeliveries.push(d); }
  }

  const previews = await listingPreviews([...listings.map((l) => l.id), ...purchases.map((t) => t.listingId), ...sales.map((t) => t.listingId)]);
  const withListing = <T extends { listingId: number | null }>(t: T) => {
    const listing = t.listingId ? previews.get(t.listingId) : undefined;
    return { ...t, listingTitle: listing?.title ?? null, listingImage: listing?.thumbnail ?? null };
  };
  res.json({
    user: formatUser(user),
    listings: listings.map((l) => ({ ...l, thumbnail: previews.get(l.id)?.thumbnail ?? null })),
    purchases: purchases.map(withListing),
    sales: sales.map(withListing),
    loginLogs: loginLogs.map(l => ({ ...l, ...parseUserAgent(l.userAgent) })),
    wallet: wallet[0] ?? null,
    activeDeliveries,
    activeDebts,
    subscription: subscription[0] ?? null,
  });
});

function parseUserAgent(ua: string | null): { device: string; os: string; browser: string } {
  return parseUserAgentLoose(ua);
}

router.get("/admin/users/:id/security", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const isSuperAdmin = !!(req.user as any)?.isSuperAdmin;

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  // Super admin sees ALL login history; regular admin sees last 60
  const loginLogs = isSuperAdmin
    ? await db.select().from(loginLogsTable).where(eq(loginLogsTable.userId, id)).orderBy(desc(loginLogsTable.createdAt))
    : await db.select().from(loginLogsTable).where(eq(loginLogsTable.userId, id)).orderBy(desc(loginLogsTable.createdAt)).limit(60);

  const totalLoginCount = loginLogs.length; // accurate for admin (≤60), exact for super admin

  // Build unique device fingerprints from user agents
  const deviceMap = new Map<string, { device: string; os: string; browser: string; ua: string; firstSeen: Date; lastSeen: Date; count: number }>();
  for (const log of loginLogs) {
    const ua = log.userAgent ?? null;
    const parsed = parseUserAgent(ua);
    const key = `${parsed.device}|${parsed.os}|${parsed.browser}`;
    const ts = new Date(log.createdAt);
    if (deviceMap.has(key)) {
      const entry = deviceMap.get(key)!;
      entry.count++;
      if (ts > entry.lastSeen) entry.lastSeen = ts;
      if (ts < entry.firstSeen) entry.firstSeen = ts;
    } else {
      deviceMap.set(key, { ...parsed, ua: ua ?? "", firstSeen: ts, lastSeen: ts, count: 1 });
    }
  }
  const uniqueDevices = Array.from(deviceMap.values()).sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
  const latestDevice = uniqueDevices[0] ?? null;

  const linkedByIp = target.registrationIp
    ? await db.select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, country: usersTable.country, isBanned: usersTable.isBanned, isFlagged: usersTable.isFlagged, createdAt: usersTable.createdAt })
        .from(usersTable).where(and(eq(usersTable.registrationIp, target.registrationIp), ne(usersTable.id, id)))
    : [];

  const linkedByDevice = target.deviceId
    ? await db.select({ id: usersTable.id, name: usersTable.name, email: usersTable.email, country: usersTable.country, isBanned: usersTable.isBanned, isFlagged: usersTable.isFlagged, createdAt: usersTable.createdAt })
        .from(usersTable).where(and(eq(usersTable.deviceId, target.deviceId), ne(usersTable.id, id)))
    : [];

  const linkedAccounts = [...linkedByIp, ...linkedByDevice].filter((u, _, arr) =>
    arr.findIndex(x => x.id === u.id) === arr.indexOf(u)
  );

  const risk = computeRisk(target, linkedByIp.length, linkedByDevice.length);

  res.json({
    // === Shared: both admin and super admin ===
    registrationIp: target.registrationIp,
    isTrusted: target.isTrusted,
    phone: target.phone,
    location: (target as any).location ?? null,
    latitude: (target as any).latitude ?? null,
    longitude: (target as any).longitude ?? null,
    lastSeenAt: (target as any).lastSeenAt ?? null,
    latestDevice,                       // parsed model of most recent device
    uniqueDevices: isSuperAdmin ? uniqueDevices : uniqueDevices.slice(0, 5),
    loginLogs: isSuperAdmin ? loginLogs : loginLogs.slice(0, 60),
    totalLoginCount,
    linkedAccounts,
    linkedByIpCount: linkedByIp.length,
    linkedByDeviceCount: linkedByDevice.length,
    risk,
    // === Super admin only ===
    deviceId: isSuperAdmin ? target.deviceId : (target.deviceId ? target.deviceId.slice(0, 8) + "••••••••••••" : null),
    deviceIdFull: isSuperAdmin,         // flag so frontend knows if deviceId is full or masked
    allLogCount: isSuperAdmin ? loginLogs.length : null,
    rawUserAgents: isSuperAdmin ? loginLogs.map(l => ({ ua: l.userAgent, ip: l.ip, at: l.createdAt, action: l.action })).slice(0, 200) : null,
  });
});

// PATCH /admin/users/:id/phone — any admin can override a user's phone number
router.patch("/admin/users/:id/phone", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : null;
  if (!phone) { res.status(400).json({ error: "phone is required" }); return; }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Cannot modify another super admin" }); return; }

  // Check uniqueness
  const [existing] = await db.select({ id: usersTable.id }).from(usersTable)
    .where(and(eq(usersTable.phone, phone), ne(usersTable.id, id)));
  if (existing) { res.status(409).json({ error: "Nimewo telefòn sa a deja itilize pa yon lòt kont" }); return; }

  await db.update(usersTable).set({ phone } as any).where(eq(usersTable.id, id));
  req.log.info({ adminId: req.userId, targetId: id, phone }, "admin phone override");
  res.json({ success: true, phone });
});

router.post("/admin/users/:id/trust", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.update(usersTable).set({ isTrusted: true, isFlagged: false, flagReason: target.isBanned ? target.flagReason : null }).where(eq(usersTable.id, id));
  await log(req.userId!, "trust_user", "user", id, `Marked ${target.name} as trusted`);
  res.json({ message: "User marked as trusted" });
});

router.post("/admin/users/:id/untrust", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.update(usersTable).set({ isTrusted: false }).where(eq(usersTable.id, id));
  await log(req.userId!, "untrust_user", "user", id, `Removed trusted status from ${target.name}`);
  res.json({ message: "Trusted status removed" });
});

router.post("/admin/users/:id/ban", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Cannot ban a Super Admin" }); return; }
  if (target.isAdmin && !req.user?.isSuperAdmin) { res.status(403).json({ error: "Only Super Admins can ban admins" }); return; }
  if (target.isBanned) { res.status(409).json({ error: "User is already blocked" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  const reason = parseAccountModerationReason(req.body?.reason, req.body?.notes);
  if (!reason) { res.status(400).json({ error: "A clear explanation of 10-500 characters is required to block a user" }); return; }
  if (id === req.userId || isMessageSystemAccount(target)) { res.status(403).json({ error: "Cannot block this account" }); return; }
  const now = new Date();
  // Block keeps isRestricted untouched so suspension expiry never lifts a block.
  await db.update(usersTable).set({
    isBanned: true,
    isFlagged: false,
    flagReason: reason,
    tokenInvalidatedAt: now,
  }).where(eq(usersTable.id, id));
  await db.update(listingsTable).set({ status: "removed" }).where(and(eq(listingsTable.sellerId, id), eq(listingsTable.status, "available")));
  await log(req.userId!, "ban_user", "user", id, `Blocked user: ${target.name} (${target.email}) — reason: ${reason}`);
  await logAdminAction(req, {
    actionType: "user_ban",
    actionCategory: "user",
    description: `Block ${target.name}: ${reason}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    riskLevel: "critical",
    metadata: { reason },
  });
  await db.insert(notificationsTable).values({ userId: id, actorId: req.userId!, type: "system_alert", message: `Your account was blocked by an administrator. Reason: ${reason}. Contact Flexa support if you believe this is a mistake.` });
  void sendEmail({ to: target.email, subject: "Your Flexa Market account has been blocked", html: `<p>Your account has been blocked by an administrator.</p><p>Reason: ${reason.replace(/[&<>"\x27]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\x27": "&#39;" }[char] ?? char))}</p><p><a href="https://flexamarket.com/support">Contact Flexa support</a> if you believe this is a mistake.</p>`, text: `An administrator blocked your account. Reason: ${reason}. Contact https://flexamarket.com/support if you believe this is a mistake.` }).catch(() => {});
  res.json({ message: "User blocked", reason });
});

router.post("/admin/users/:id/unban", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (!target.isBanned) { res.status(409).json({ error: "User is not blocked" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  // Lifting a block must not reactivate JWTs revoked before the block.
  await db.update(usersTable).set({ isBanned: false, flagReason: null }).where(eq(usersTable.id, id));
  await log(req.userId!, "unban_user", "user", id, `Unblocked user: ${target.name}`);
  await logAdminAction(req, { actionType: "user_unban", actionCategory: "user", description: `Unblock ${target.name}`, targetType: "user", targetId: id, targetName: target.name, riskLevel: "high" });
  res.json({ message: "User unblocked" });
});

router.post("/admin/users/:id/restrict", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Cannot suspend a Super Admin" }); return; }
  if (target.isAdmin && !req.user?.isSuperAdmin) { res.status(403).json({ error: "Only Super Admins can suspend admins" }); return; }
  if (target.isBanned) { res.status(409).json({ error: "User is blocked; lift the block before suspending" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  const VALID_REASONS = ["spam", "abuse", "suspicious_activity", "other", "policy_violation", "fraud", "fake_account"];
  const explanation = parseAccountModerationReason(req.body?.reason, req.body?.notes);
  if (!explanation) { res.status(400).json({ error: "A clear explanation of 10-500 characters is required to suspend a user" }); return; }
  if (id === req.userId || isMessageSystemAccount(target)) { res.status(403).json({ error: "Cannot suspend this account" }); return; }
  const reason = VALID_REASONS.includes(req.body?.reason) ? req.body.reason : "other";
  const notes = explanation;
  const durationDays = Number(req.body?.durationDays);
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 3650) {
    res.status(400).json({ error: "Suspension requires 1-3650 whole days" });
    return;
  }

  const expiresAt = new Date(Date.now() + durationDays * 86_400_000);
  // Keep the session available for the restriction notice and support. Each
  // protected request reloads account state; the restriction guard enforces it.
  await db.update(usersTable).set({
    isRestricted: true,
    restrictedUntil: expiresAt,
    restrictionReason: explanation,
  }).where(eq(usersTable.id, id));

  await db.update(userRestrictionsTable).set({ isActive: false })
    .where(and(eq(userRestrictionsTable.userId, id), eq(userRestrictionsTable.isActive, true)));

  await db.insert(userRestrictionsTable).values({
    userId: id,
    adminId: req.userId!,
    reason,
    durationDays,
    notes,
    isActive: true,
    expiresAt,
  });

  const durLabel = `${durationDays} days`;
  await log(req.userId!, "restrict_user", "user", id, `Suspended ${target.name} — reason: ${explanation}, until: ${expiresAt.toISOString()}`);
  await logAdminAction(req, {
    actionType: "user_suspend",
    actionCategory: "user",
    description: `Suspend ${target.name} — ${reason}, ${durLabel}, ends ${expiresAt.toISOString()}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    riskLevel: "high",
    metadata: { reason, durationDays, expiresAt: expiresAt.toISOString(), notes },
  });

  await db.insert(notificationsTable).values({ userId: id, actorId: req.userId!, type: "system_alert", message: `Your account was suspended by an administrator until ${expiresAt.toISOString()}. Reason: ${explanation}. Contact Flexa support if you believe this is a mistake.` });
  const escapeHtml = (value: string) => value.replace(/[&<>"\x27]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "\x27": "&#39;" }[char] ?? char));
  const tpl = accountRestrictedEmail({ name: escapeHtml(target.name), reason: escapeHtml(explanation), durationLabel: durLabel });
  void sendEmail({ to: target.email, ...tpl, text: `Your account has been restricted for ${durLabel}. Reason: ${explanation}. Contact https://flexamarket.com/support if you need help.` }).catch(() => {});

  res.json({
    message: "User suspended",
    restrictedUntil: expiresAt.toISOString(),
    durationDays,
    reason: explanation,
  });
});

router.post("/admin/users/:id/unrestrict", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (!target.isRestricted) { res.status(409).json({ error: "User is not suspended" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  // Never clear isBanned when lifting a suspension.
  await db.update(usersTable).set({
    isRestricted: false,
    restrictedUntil: null,
    restrictionReason: null,
    // Preserve prior password-reset/sign-out token revocation.
  }).where(eq(usersTable.id, id));
  await db.update(userRestrictionsTable).set({ isActive: false })
    .where(and(eq(userRestrictionsTable.userId, id), eq(userRestrictionsTable.isActive, true)));
  await log(req.userId!, "unrestrict_user", "user", id, `Lifted suspension on ${target.name}`);
  await logAdminAction(req, { actionType: "user_unrestrict", actionCategory: "user", description: `Lift suspension on ${target.name}`, targetType: "user", targetId: id, targetName: target.name, riskLevel: "medium" });
  res.json({ message: "Suspension lifted" });
});

// ── Admin / Moderator Suspension (Super Admin only) ────────────────────────
router.post("/admin/users/:id/admin-suspend", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { reason, durationDays } = req.body as { reason?: string; durationDays?: number };

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Cannot suspend a Super Admin" }); return; }
  if (!target.isAdmin && target.role !== "moderator") { res.status(400).json({ error: "User is not an admin or moderator" }); return; }

  const now = new Date();
  const suspendedUntil = durationDays && durationDays > 0
    ? new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000)
    : null;

  await db.update(usersTable).set({
    isAdminSuspended: true,
    adminSuspendedUntil: suspendedUntil,
    adminSuspensionReason: reason ?? null,
    adminSuspendedBy: req.userId!,
    adminSuspendedAt: now,
  } as any).where(eq(usersTable.id, id));

  await log(req.userId!, "admin_suspend", "user", id, `Suspended admin/moderator ${target.name} — reason: ${reason ?? "none"}, duration: ${durationDays ? `${durationDays}d` : "permanent"}`);
  res.json({ success: true });
});

router.post("/admin/users/:id/admin-unsuspend", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  await db.update(usersTable).set({
    isAdminSuspended: false,
    adminSuspendedUntil: null,
    adminSuspensionReason: null,
    adminSuspendedBy: null,
    adminSuspendedAt: null,
  } as any).where(eq(usersTable.id, id));

  await log(req.userId!, "admin_unsuspend", "user", id, `Lifted admin suspension on ${target.name}`);
  res.json({ success: true });
});

router.post("/admin/users/:id/reset-country-lock", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  // Country lock reset is a legacy path that enabled country changes — reject.
  rejectAdminCountryMutation(res);
});

router.post("/admin/users/:id/set-country", requireAdmin, async (_req, res): Promise<void> => {
  rejectAdminCountryMutation(res);
});

router.post("/admin/users/:id/unflag", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.update(usersTable).set({ isFlagged: false, flagReason: target.isBanned ? target.flagReason : null }).where(eq(usersTable.id, id));
  await log(req.userId!, "unflag_user", "user", id, `Cleared flag on: ${target.name}`);
  await logAdminAction(req, { actionType: "user_unflag", actionCategory: "user", description: `Retire flag sou ${target.name}`, targetType: "user", targetId: id, targetName: target.name, riskLevel: "low" });
  res.json({ message: "User cleared" });
});

router.delete("/admin/users/:id", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const body = (req.body ?? {}) as { confirm?: boolean; reason?: string; mfaCode?: string };
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (body.confirm !== true) {
    res.status(400).json({ error: "Explicit confirmation required", code: "confirmation_required" });
    return;
  }
  if (!reason || reason.length < 5 || reason.length > 2000) {
    res.status(400).json({ error: "A deletion reason (5–2000 characters) is required", code: "reason_required" });
    return;
  }
  const mfaErr = await requireAdminMfaIfEnrolled(req.userId!, body.mfaCode ?? (req.headers["x-admin-mfa-code"] as string | undefined));
  if (mfaErr) { res.status(403).json({ error: mfaErr, code: "mfa_required" }); return; }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.id === req.userId) { res.status(403).json({ error: "Cannot delete your own account via admin tools" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Cannot delete a Super Admin" }); return; }
  if (target.isAdmin || ["admin", "superadmin", "moderator", "support"].includes(getRole(target))) {
    res.status(403).json({ error: "Staff accounts cannot be deleted through this workflow. Demote the role first." });
    return;
  }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  // Block deletion when unresolved paid orders / open escrow remain — preserve financial integrity.
  const [openOrders] = await db.select({ count: count() }).from(transactionsTable).where(and(
    or(
      eq(transactionsTable.userId, id),
      eq(transactionsTable.sellerUserId, id),
    )!,
    eq(transactionsTable.type, "purchase"),
    inArray(transactionsTable.paymentStatus, ["completed", "paid", "pending"]),
    eq(transactionsTable.escrowReleased, false),
  ));
  if (Number(openOrders?.count ?? 0) > 0) {
    res.status(409).json({
      error: "Cannot delete account with unresolved orders or open escrow. Resolve financial obligations first.",
      code: "unresolved_orders",
      openOrders: Number(openOrders.count),
    });
    return;
  }

  const loan = await hasActiveLoan(id);
  if (loan.blocked) {
    res.status(409).json({
      error: "Cannot delete account with active financing obligations",
      code: "active_loan",
      loanStatus: loan.status,
    });
    return;
  }

  const anonymizedEmail = `deleted+${id}@anonymized.flexamarket.invalid`;
  const tombstoneName = `Deleted User ${id}`;
  const now = new Date();

  const kycKeys = await db.transaction(async (tx) => {
    const keys = await eraseIdentityRecords(tx, id);
    await tx.update(listingsTable).set({
      status: "removed",
      moderationStatus: "removed",
      moderationReason: `Account deletion: ${reason}`.slice(0, 2000),
      moderatedAt: now,
      moderatedBy: req.userId!,
    }).where(eq(listingsTable.sellerId, id));

    // Soft-delete / anonymize — preserve financial rows that reference user_id.
    await tx.update(usersTable).set({
      name: tombstoneName,
      email: anonymizedEmail,
      phone: null,
      avatar: null,
      bio: null,
      videoBio: null,
      location: null,
      state: null,
      neighborhood: null,
      latitude: null,
      longitude: null,
      username: null,
      isBanned: true,
      isFlagged: false,
      flagReason: null,
      isRestricted: true,
      restrictedUntil: null,
      restrictionReason: `Account deleted by admin: ${reason}`.slice(0, 2000),
      passwordHash: hashPassword(crypto.randomBytes(32).toString("hex")),
      tokenInvalidatedAt: now,
      notifyPush: false,
      notifyEmail: false,
      notifySms: false,
      stripeCustomerId: null,
      // Keep stripeAccountId linkage for payout audit trails; mark status.
      stripeAccountStatus: "deleted",
    }).where(eq(usersTable.id, id));

    await tx.insert(adminLogsTable).values({
      adminId: req.userId!,
      action: "delete_user",
      targetType: "user",
      targetId: id,
      details: `Soft-deleted/anonymized user formerly "${target.name}" (${maskEmail(target.email)}) — reason: ${reason}`,
    });
    return keys;
  });
  await deleteIdentityFiles(id, kycKeys);

  await logAdminAction(req, {
    actionType: "user_soft_delete",
    actionCategory: "user",
    description: `Soft-deleted account ${id}`,
    targetType: "user",
    targetId: id,
    targetName: tombstoneName,
    beforeState: { name: target.name, email: maskEmail(target.email), country: target.country },
    afterState: { anonymized: true, email: anonymizedEmail, isBanned: true },
    metadata: { reason, requestId: req.headers["x-request-id"] ?? null },
    riskLevel: "critical",
  });

  res.json({
    message: "User account deactivated and personal data anonymized. Financial records retained.",
    mode: "soft_delete_anonymize",
    userId: id,
  });
});

// ─── Admin Team Management (Super Admin only) ──────────────────────────────────

router.get("/admin/admins", requireSuperAdmin, async (_req, res): Promise<void> => {
  const admins = await db.select().from(usersTable).where(eq(usersTable.isAdmin, true)).orderBy(desc(usersTable.createdAt));
  res.json(admins.map(formatUser));
});

// Helper: check if user has active financing obligations
async function hasActiveLoan(userId: number): Promise<{ blocked: boolean; status: string | null; amountOwed: number }> {
  const res = await db.execute(sql`
    SELECT status, amount_requested, amount_paid_usd, total_repayment_usd
    FROM loan_applications
    WHERE user_id = ${userId}
      AND status IN ('pending_review','under_verification','approved','active')
    ORDER BY created_at DESC LIMIT 1
  `);
  if (res.rows.length === 0) return { blocked: false, status: null, amountOwed: 0 };
  const row = res.rows[0] as any;
  const owed = Math.max(0, parseFloat(row.total_repayment_usd ?? row.amount_requested ?? "0") - parseFloat(row.amount_paid_usd ?? "0"));
  return { blocked: true, status: row.status, amountOwed: owed };
}

router.get("/admin/users/:id/loan-status", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const loan = await hasActiveLoan(id);
  const histRes = await db.execute(sql`
    SELECT status, amount_requested, term_months, created_at, amount_paid_usd, total_repayment_usd
    FROM loan_applications WHERE user_id = ${id}
    ORDER BY created_at DESC LIMIT 5
  `);
  res.json({ ...loan, history: histRes.rows });
});

router.post("/admin/users/:id/set-role", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { role, scopeCountry, scopeCountries, scopeDepartment, scopeCity } = req.body as {
    role: "user" | "support" | "moderator" | "admin" | "superadmin";
    scopeCountry?: string; scopeCountries?: string[]; scopeDepartment?: string; scopeCity?: string;
  };
  if (!["user", "support", "moderator", "admin", "superadmin"].includes(role)) { res.status(400).json({ error: "Invalid role" }); return; }
  if (id === req.userId && role !== "superadmin") { res.status(400).json({ error: "Cannot demote yourself" }); return; }

  // Block staff promotion if user has active financing obligations
  const staffRoles = ["support", "moderator", "admin", "superadmin"];
  if (staffRoles.includes(role)) {
    const loanCheck = await hasActiveLoan(id);
    if (loanCheck.blocked) {
      res.status(409).json({
        error: "This user is not eligible for admin privileges until all financing obligations are fully completed.",
        loanStatus: loanCheck.status,
        amountOwed: loanCheck.amountOwed,
        code: "ACTIVE_LOAN",
      });
      return;
    }
  }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  const roleFields: { role: string; isAdmin: boolean; isSuperAdmin: boolean } =
    role === "superadmin"
      ? { role, isAdmin: true, isSuperAdmin: true }
      : role === "admin"
      ? { role, isAdmin: true, isSuperAdmin: false }
      : role === "moderator" || role === "support"
      ? { role, isAdmin: true, isSuperAdmin: false }
      : { role, isAdmin: false, isSuperAdmin: false };

  // Resolve multi-country: if scopeCountries array has 2+ entries, store as JSON; otherwise fall back to single
  const resolvedCountries = Array.isArray(scopeCountries) && scopeCountries.length > 0 ? scopeCountries : null;
  const resolvedScopeCountry = resolvedCountries ? (resolvedCountries.length === 1 ? resolvedCountries[0] : null) : (scopeCountry?.trim() || null);
  const resolvedScopeCountriesJson = resolvedCountries && resolvedCountries.length > 1 ? JSON.stringify(resolvedCountries) : null;

  const scopeFields = role === "superadmin" || role === "user"
    ? { adminScopeCountry: null as string | null, adminScopeCountries: null as string | null, adminScopeDepartment: null as string | null, adminScopeCity: null as string | null }
    : {
        adminScopeCountry: resolvedScopeCountry,
        adminScopeCountries: resolvedScopeCountriesJson,
        adminScopeDepartment: scopeDepartment?.trim() || null,
        adminScopeCity: scopeCity?.trim() || null,
      };

  const [updated] = await db.update(usersTable).set({ ...roleFields, ...scopeFields }).where(eq(usersTable.id, id)).returning();
  const scopeStr = scopeFields.adminScopeCity ?? scopeFields.adminScopeDepartment ?? scopeFields.adminScopeCountries ?? scopeFields.adminScopeCountry ?? "global";
  await log(req.userId!, "set_role", "user", id, `Set role of ${target.name} to "${role}" (scope: ${scopeStr})`);
  await logAdminAction(req, { actionType: "privilege_change", actionCategory: "security", description: `Chanje wòl ${target.name}: "${role}" (scope: ${scopeStr})`, targetType: "user", targetId: id, targetName: target.name, riskLevel: "critical" });
  res.json(formatUser(updated));
});

router.post("/admin/users/:id/set-scope", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { scopeCountry, scopeCountries, scopeDepartment, scopeCity } = req.body as {
    scopeCountry?: string; scopeCountries?: string[]; scopeDepartment?: string; scopeCity?: string;
  };
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.isSuperAdmin) { res.status(403).json({ error: "Super Admins have no scope restrictions" }); return; }
  if (!target.isAdmin) { res.status(400).json({ error: "User is not an admin" }); return; }

  const resolvedCountries = Array.isArray(scopeCountries) && scopeCountries.length > 0 ? scopeCountries : null;
  const resolvedScopeCountry = resolvedCountries ? (resolvedCountries.length === 1 ? resolvedCountries[0] : null) : (scopeCountry?.trim() || null);
  const resolvedScopeCountriesJson = resolvedCountries && resolvedCountries.length > 1 ? JSON.stringify(resolvedCountries) : null;

  const [updated] = await db.update(usersTable).set({
    adminScopeCountry: resolvedScopeCountry,
    adminScopeCountries: resolvedScopeCountriesJson,
    adminScopeDepartment: scopeDepartment?.trim() || null,
    adminScopeCity: scopeCity?.trim() || null,
  }).where(eq(usersTable.id, id)).returning();
  const scopeStr = updated.adminScopeCountries ?? updated.adminScopeCity ?? updated.adminScopeDepartment ?? updated.adminScopeCountry ?? "global";
  await log(req.userId!, "set_admin_scope", "user", id, `Updated scope of ${target.name} to "${scopeStr}"`);
  res.json(formatUser(updated));
});

router.post("/admin/users/add-admin-by-email", requireSuperAdmin, async (req, res): Promise<void> => {
  const { email, role = "admin", scopeCountry, scopeCountries, scopeDepartment, scopeCity } = req.body as {
    email: string; role?: string;
    scopeCountry?: string; scopeCountries?: string[]; scopeDepartment?: string; scopeCity?: string;
  };
  if (!email) { res.status(400).json({ error: "Email required" }); return; }
  if (!["support", "moderator", "admin", "superadmin"].includes(role)) { res.status(400).json({ error: "Invalid role" }); return; }
  const [target] = await db.select().from(usersTable).where(eq(usersTable.email, email.toLowerCase().trim()));
  if (!target) { res.status(404).json({ error: "No user found with that email" }); return; }
  const roleFields =
    role === "superadmin" ? { role, isAdmin: true, isSuperAdmin: true }
    : role === "admin" ? { role, isAdmin: true, isSuperAdmin: false }
    : { role, isAdmin: true, isSuperAdmin: false };

  const resolvedCountries = Array.isArray(scopeCountries) && scopeCountries.length > 0 ? scopeCountries : null;
  const resolvedScopeCountry = resolvedCountries ? (resolvedCountries.length === 1 ? resolvedCountries[0] : null) : (scopeCountry?.trim() || null);
  const resolvedScopeCountriesJson = resolvedCountries && resolvedCountries.length > 1 ? JSON.stringify(resolvedCountries) : null;

  const scopeFields = role === "superadmin"
    ? { adminScopeCountry: null as string | null, adminScopeCountries: null as string | null, adminScopeDepartment: null as string | null, adminScopeCity: null as string | null }
    : {
        adminScopeCountry: resolvedScopeCountry,
        adminScopeCountries: resolvedScopeCountriesJson,
        adminScopeDepartment: scopeDepartment?.trim() || null,
        adminScopeCity: scopeCity?.trim() || null,
      };
  const [updated] = await db.update(usersTable).set({ ...roleFields, ...scopeFields }).where(eq(usersTable.id, target.id)).returning();
  const scopeStr = scopeFields.adminScopeCountries ?? scopeFields.adminScopeCity ?? scopeFields.adminScopeDepartment ?? scopeFields.adminScopeCountry ?? "global";
  await log(req.userId!, "add_admin", "user", target.id, `Added ${target.name} as ${role} (scope: ${scopeStr})`);
  await logAdminAction(req, { actionType: "admin_create", actionCategory: "security", description: `Ajoute ${target.name} kòm ${role} (scope: ${scopeStr})`, targetType: "user", targetId: target.id, targetName: target.name, riskLevel: "critical" });
  res.json(formatUser(updated));
});

// ─── Listings ─────────────────────────────────────────────────────────────────

/** Campaign videos for zero-priced listings whose own video link was cleared. */
async function campaignVideosFor(listings: Array<typeof listingsTable.$inferSelect>) {
  const ids = listings.filter((l) => !l.boostVideoUrl && Number(l.price ?? 0) === 0 && !(l.images ?? []).length).map((l) => l.id);
  const found = new Map<number, string>();
  if (!ids.length) return found;
  const rows = await db.select({ listingId: boostsTable.listingId, videoUrl: boostsTable.videoUrl }).from(boostsTable)
    .where(and(inArray(boostsTable.listingId, ids), isNotNull(boostsTable.videoUrl)))
    .orderBy(desc(boostsTable.createdAt));
  for (const row of rows) if (row.videoUrl && !found.has(row.listingId)) found.set(row.listingId, row.videoUrl);
  return found;
}

function adminListingVideoFields(listing: typeof listingsTable.$inferSelect, adminUserId: number, campaignVideo?: string) {
  const raw = listing.boostVideoUrl || campaignVideo || listing.listingVideoUrl || null;
  const media = adminVideoMedia(raw, adminUserId);
  return {
    videoUrl: media.videoUrl ?? raw,
    videoPosterUrl: media.posterUrl ?? listing.boostImageUrl ?? videoThumbnailPath(raw),
    isVideoOnly: isVideoOnlyBoostListing(listing, !!campaignVideo),
  };
}

async function videoOnlyApproval(listing: typeof listingsTable.$inferSelect) {
  const campaigns = Number(listing.price ?? 0) === 0 || listing.status === "hidden"
    ? await db.select({ paymentStatus: boostsTable.paymentStatus }).from(boostsTable).where(eq(boostsTable.listingId, listing.id))
    : [];
  if (!isVideoOnlyBoostListing(listing, campaigns.length > 0)) return null;
  const launched = !!listing.isBoosted || campaigns.some((c) => c.paymentStatus === "paid" || c.paymentStatus === "cancelled");
  return { status: "hidden", lifecycleStatus: launched || !campaigns.length ? "published" : "draft" };
}

router.get("/admin/listings", requireRole("moderator"), async (req, res): Promise<void> => {
  const { country } = req.query as Record<string, string>;
  const admin = req.user!;
  const scopeConds = getListingScopeConditions(admin);
  const conditions: any[] = [...scopeConds];
  if (country && admin.isSuperAdmin) conditions.push(eq(listingsTable.country!, country));
  const rows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(listingsTable.createdAt));
  const campaignVideos = await campaignVideosFor(rows.map(r => r.listings));
  res.json(rows.map(r => {
    // Same clean/order rules as product detail — cover stays first; full gallery for admin cards.
    const images = cleanListingImages(r.listings.images ?? []);
    return {
      id: r.listings.id, title: r.listings.title, description: r.listings.description, price: r.listings.price,
      category: r.categories?.name ?? "Other", condition: r.listings.condition, location: r.listings.location,
      country: r.listings.country, images, imageCount: images.length, status: r.listings.status,
      ...adminListingVideoFields(r.listings, req.userId!, campaignVideos.get(r.listings.id)),
      isBoosted: r.listings.isBoosted, boostExpiresAt: r.listings.boostExpiresAt?.toISOString() ?? null,
      isFeatured: r.listings.isFeatured,
      viewCount: r.listings.viewCount, favoriteCount: r.listings.favoriteCount, sellerId: r.listings.sellerId,
      sellerName: r.users?.name ?? "Unknown", sellerAvatar: r.users?.avatar ?? null,
      sellerRating: r.users?.rating ?? 0, sellerIsVerified: r.users?.isVerified ?? false,
      moderationStatus: r.listings.moderationStatus,
      moderationReason: r.listings.moderationReason,
      moderationSource: r.listings.moderationSource,
      moderatedAt: r.listings.moderatedAt?.toISOString() ?? null,
      moderatedBy: r.listings.moderatedBy,
      createdAt: r.listings.createdAt.toISOString(),
    };
  }));
});

router.put("/admin/listings/:id", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, existing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  const { title, description, price, condition, status, reason, categoryId, subcategoryId } = req.body;
  const updates: Record<string, unknown> = {};
  if (title) updates.title = String(title).replace(/\s+/g, " ").trim();
  if (description) updates.description = description;
  if (price !== undefined) updates.price = parseFloat(price);
  if (condition) updates.condition = condition;
  if (status) updates.status = status;
  if (categoryId !== undefined) updates.categoryId = Number(categoryId);
  if (subcategoryId !== undefined) updates.subcategoryId = subcategoryId == null ? null : Number(subcategoryId);
  if (status === "available" && !hasUsableListingImage(existing.images)) {
    res.status(400).json({ error: "A listing must have at least one real product image before it can be published." });
    return;
  }
  const trimmedReason = typeof reason === "string" ? reason.trim() : "";
  if (status === "removed") {
    updates.moderationStatus = "rejected";
    updates.moderationReason = trimmedReason || existing.moderationReason || "Retire pa yon administratè.";
    updates.moderationSource = "admin";
    updates.moderatedAt = new Date();
    updates.moderatedBy = req.userId!;
  } else if (status === "available" && existing.status === "removed") {
    updates.moderationStatus = "approved";
    updates.moderationReason = "Apwouve pa yon administratè.";
    updates.moderationSource = "admin";
    updates.moderatedAt = new Date();
    updates.moderatedBy = req.userId!;
  }
  if (!Object.keys(updates).length) { res.status(400).json({ error: "No fields to update" }); return; }
  const [listing] = await db.update(listingsTable).set(updates).where(eq(listingsTable.id, id)).returning();
  if (status === "removed" && existing.status !== "removed") {
    if (existing.moderationStatus === "approved") {
      await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, existing.categoryId));
      if (existing.subcategoryId) {
        await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, existing.subcategoryId));
      }
      await db.update(usersTable).set({ listingCount: sql`GREATEST(${usersTable.listingCount} - 1, 0)` }).where(eq(usersTable.id, existing.sellerId));
    }
    await notifySellerListingModeration({
      sellerId: existing.sellerId,
      listingId: id,
      listingTitle: existing.title,
      event: "rejected",
      actorId: req.userId!,
      reason: String(updates.moderationReason || ""),
    });
  } else if (status === "available" && existing.status === "removed") {
    await notifySellerListingModeration({
      sellerId: existing.sellerId,
      listingId: id,
      listingTitle: existing.title,
      event: "approved",
      actorId: req.userId!,
    });
  }
  await log(req.userId!, "edit_listing", "listing", id, `Updated: ${Object.keys(updates).join(", ")}`);
  res.json(listing);
});

router.post("/admin/listings/:id/remove", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  const moderationReason = reason || listing.moderationReason || "Retire pa yon administratè.";
  await db.update(listingsTable).set({
    status: "removed",
    moderationStatus: "rejected",
    moderationReason,
    moderationSource: "admin",
    moderatedAt: new Date(),
    moderatedBy: req.userId!,
    autoApproveAt: null,
  } as any).where(eq(listingsTable.id, id));
  if (listing.status !== "removed") {
    if (listing.moderationStatus === "approved") {
      await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, listing.categoryId));
      if (listing.subcategoryId) {
        await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, listing.subcategoryId));
      }
      await db.update(usersTable).set({ listingCount: sql`GREATEST(${usersTable.listingCount} - 1, 0)` }).where(eq(usersTable.id, listing.sellerId));
    }
    await notifySellerListingModeration({
      sellerId: listing.sellerId,
      listingId: id,
      listingTitle: listing.title,
      event: "rejected",
      actorId: req.userId!,
      reason: moderationReason,
    });
  }
  await log(req.userId!, "remove_listing", "listing", id, `Removed listing: "${listing.title}" — ${moderationReason}`);
  res.json({ message: "Listing removed" });
});

// ─── Jobs (admin overview) ───────────────────────────────────────────────────
// Admins/super-admins get full visibility and edit/delete rights on every job
// in the system, regardless of poster, status, or country. The public
// /api/jobs endpoint hides the viewer's own posts and only returns "open"
// jobs, neither of which is appropriate for a moderation surface.

/** Canonical job statuses (must match lib/db/src/schema/jobs.ts comment). */
const JOB_STATUSES = ["draft", "open", "claimed", "cancelled"] as const;

/** GET /api/admin/jobs — list jobs with poster + claimer info.
 *  Supports ?limit (1-1000, default 200) and ?offset for pagination so
 *  admins can traverse the entire job set, plus a `total` count header. */
router.get("/admin/jobs", requireAdmin, async (req, res): Promise<void> => {
  const { status, country, q } = req.query as Record<string, string | undefined>;
  const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? "200"), 10) || 200, 1), 1000);
  const offset = Math.max(parseInt(String(req.query.offset ?? "0"), 10) || 0, 0);

  const admin = req.user!;
  const conds: any[] = [];
  // Enforce country scope for non-super-admins
  const adminCountries = parseAdminCountries(admin);
  if (!admin.isSuperAdmin && adminCountries.length > 0) {
    conds.push(inArray(jobsTable.country, adminCountries) as any);
  } else if (!admin.isSuperAdmin && admin.adminScopeCountry) {
    conds.push(eq(jobsTable.country, admin.adminScopeCountry));
  } else if (country) {
    conds.push(eq(jobsTable.country, country));
  }
  if (status) {
    if (!JOB_STATUSES.includes(status as any)) { res.status(400).json({ error: "Invalid status" }); return; }
    conds.push(eq(jobsTable.status, status));
  }
  if (q && q.trim()) {
    const pat = `%${q.trim()}%`;
    conds.push(or(ilike(jobsTable.title, pat), ilike(jobsTable.description, pat)));
  }
  const where = conds.length ? and(...conds) : undefined;

  const [{ value: total }] = await db
    .select({ value: count() }).from(jobsTable).where(where);

  const rows = await db
    .select()
    .from(jobsTable)
    .leftJoin(usersTable, eq(jobsTable.posterId, usersTable.id))
    .where(where)
    .orderBy(desc(jobsTable.createdAt))
    .limit(limit)
    .offset(offset);

  // Hydrate claimer names in a single follow-up query (rare second join,
  // cleaner than a 2nd leftJoin alias on the same table).
  const claimerIds = Array.from(
    new Set(rows.map(r => r.jobs.claimedById).filter((x): x is number => typeof x === "number")),
  );
  const claimers = claimerIds.length
    ? await db.select({ id: usersTable.id, name: usersTable.name, avatar: usersTable.avatar })
        .from(usersTable).where(inArray(usersTable.id, claimerIds))
    : [];
  const claimerMap = new Map(claimers.map(c => [c.id, c]));

  res.json(rows.map(r => ({
    id: r.jobs.id,
    title: r.jobs.title,
    description: r.jobs.description,
    budget: r.jobs.budget ?? null,
    location: r.jobs.location ?? null,
    country: r.jobs.country ?? null,
    status: r.jobs.status,
    paid: Boolean(r.jobs.paid),
    feeAmount: r.jobs.feeAmount ?? null,
    feeCurrency: r.jobs.feeCurrency ?? null,
    paymentMethod: r.jobs.paymentMethod ?? null,
    paymentRef: r.jobs.paymentRef ?? null,
    posterId: r.jobs.posterId,
    posterName: r.users?.name ?? "Unknown",
    posterAvatar: r.users?.avatar ?? null,
    claimedById: r.jobs.claimedById ?? null,
    claimedByName: r.jobs.claimedById ? claimerMap.get(r.jobs.claimedById)?.name ?? null : null,
    claimedAt: r.jobs.claimedAt?.toISOString() ?? null,
    createdAt: r.jobs.createdAt.toISOString(),
  })));
});

/** PUT /api/admin/jobs/:id — admin can edit any field. */
router.put("/admin/jobs/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  // Scope guard: fetch job country and check against full multi-country scope
  if (!req.user!.isSuperAdmin) {
    const [jobRow] = await db.select({ country: jobsTable.country }).from(jobsTable).where(eq(jobsTable.id, id));
    if (jobRow && !isCountryInAdminScope(req.user!, jobRow.country)) {
      const scopeList = getAdminCountryList(req.user!);
      res.status(403).json({ error: `Access denied: job is in "${jobRow.country ?? "unknown"}" — outside your scope (${scopeList.join(", ") || "global"})` }); return;
    }
  }
  const { title, description, budget, location, status, country } = req.body ?? {};
  const updates: Record<string, unknown> = {};
  if (typeof title === "string" && title.trim()) updates.title = title.trim().slice(0, 120);
  if (typeof description === "string" && description.trim()) updates.description = description.trim().slice(0, 2000);
  if (budget !== undefined) {
    if (budget === null || budget === "") updates.budget = null;
    else {
      const n = typeof budget === "number" ? budget : parseFloat(String(budget));
      if (!Number.isFinite(n) || n < 0) { res.status(400).json({ error: "Invalid budget" }); return; }
      updates.budget = n;
    }
  }
  if (typeof location === "string") updates.location = location.trim().slice(0, 120) || null;
  if (typeof country === "string" && country.trim()) updates.country = country.trim();
  if (typeof status === "string") {
    if (!JOB_STATUSES.includes(status as any)) { res.status(400).json({ error: "Invalid status" }); return; }
    updates.status = status;
    // If admin reopens a claimed job, drop the claimer so it can be picked up again.
    if (status === "open") {
      updates.claimedById = null;
      updates.claimedAt = null;
    }
  }
  if (Object.keys(updates).length === 0) { res.status(400).json({ error: "No fields to update" }); return; }
  const [updated] = await db.update(jobsTable).set(updates).where(eq(jobsTable.id, id)).returning();
  if (!updated) { res.status(404).json({ error: "Job not found" }); return; }
  await log(req.userId!, "edit_job", "job", id, `Updated: ${Object.keys(updates).join(", ")}`);
  res.json(updated);
});

/** DELETE /api/admin/jobs/:id — force-delete any job (admin override).
 *  Uses a transaction so the destructive write and the audit log are atomic.
 *  Verifies the row was actually deleted (returning()) so we never log a
 *  ghost deletion under concurrent requests. */
router.delete("/admin/jobs/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  if (!Number.isFinite(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  // Scope guard: full multi-country scope check
  if (!req.user!.isSuperAdmin) {
    const [jobRow] = await db.select({ country: jobsTable.country }).from(jobsTable).where(eq(jobsTable.id, id));
    if (jobRow && !isCountryInAdminScope(req.user!, jobRow.country)) {
      const scopeList = getAdminCountryList(req.user!);
      res.status(403).json({ error: `Access denied: job is in "${jobRow.country ?? "unknown"}" — outside your scope (${scopeList.join(", ") || "global"})` }); return;
    }
  }
  const adminId = req.userId!;

  const deletedTitle = await db.transaction(async (tx) => {
    const deleted = await tx.delete(jobsTable).where(eq(jobsTable.id, id)).returning({ id: jobsTable.id, title: jobsTable.title });
    if (deleted.length === 0) return null;
    await tx.insert(adminLogsTable).values({
      adminId,
      action: "delete_job",
      targetType: "job",
      targetId: id,
      details: `Deleted job: "${deleted[0].title}"`,
    });
    return deleted[0].title;
  });

  if (deletedTitle === null) { res.status(404).json({ error: "Job not found" }); return; }
  res.json({ message: "Job deleted" });
});

// ─── Moderation Queue ────────────────────────────────────────────────────────

/** Map UI country codes (HT/DO) or full names to listing.country values. */
function resolveModerationCountryFilter(
  admin: AdminUser,
  raw: string | undefined,
): { country: string | null; denied: boolean } {
  if (!raw || raw === "all") return { country: null, denied: false };
  const map: Record<string, string> = {
    HT: "Haiti",
    DO: "Dominican Republic",
    Haiti: "Haiti",
    "Dominican Republic": "Dominican Republic",
    Haïti: "Haiti",
    Dominikani: "Dominican Republic",
  };
  const country = map[raw] ?? raw;
  if (!isCountryInAdminScope(admin, country)) return { country: null, denied: true };
  return { country, denied: false };
}

/**
 * Aggregated Moderation Center KPIs — real DB counts only, scoped to the
 * administrator's geographic permissions (+ optional country view filter).
 */
router.get("/admin/moderation/overview", requireRole("moderator"), async (req, res): Promise<void> => {
  const admin = req.user!;
  const { country: countryQ } = req.query as Record<string, string>;
  const { country, denied } = resolveModerationCountryFilter(admin, countryQ);
  if (denied) {
    res.status(403).json({ error: "Country is outside your administrative scope" });
    return;
  }

  const scopeConds = getListingScopeConditions(admin);
  const listingWhere = (extra?: any) => {
    const all = [
      ...scopeConds,
      ...(country ? [eq(listingsTable.country!, country)] : []),
      ...(extra ? [extra] : []),
    ];
    return all.length ? and(...all) : undefined;
  };
  const uScope = getUserScopeConditions(admin);
  const userWhere = (extra?: any) => {
    const all = [
      ...uScope,
      ...(country ? [eq(usersTable.country!, country)] : []),
      ...(extra ? [extra] : []),
    ];
    return all.length ? and(...all) : undefined;
  };
  const scopedReporterIds = db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(userWhere());

  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  const hasVideo = or(
    and(isNotNull(listingsTable.listingVideoUrl), ne(listingsTable.listingVideoUrl, "")),
    and(isNotNull(listingsTable.boostVideoUrl), ne(listingsTable.boostVideoUrl, "")),
  );

  const [
    [pendingReviews],
    [approvedToday],
    [rejectedToday],
    [userReports],
    [flaggedContent],
    [pendingAppeals],
    [pendingProducts],
    [pendingVideos],
    [pendingBoosts],
  ] = await Promise.all([
    db.select({ count: count() }).from(listingsTable).where(listingWhere(eq(listingsTable.moderationStatus, "pending"))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(and(
      eq(listingsTable.moderationStatus, "approved"),
      gte(listingsTable.moderatedAt, startOfToday),
    ))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(and(
      eq(listingsTable.moderationStatus, "rejected"),
      gte(listingsTable.moderatedAt, startOfToday),
    ))),
    db.select({ count: count() }).from(reportsTable).where(and(
      eq(reportsTable.status, "pending"),
      inArray(reportsTable.reporterId, scopedReporterIds),
    )),
    db.select({ count: count() }).from(usersTable).where(userWhere(eq(usersTable.isFlagged, true))),
    db.select({ count: count() }).from(adminAppealsTable).where(eq(adminAppealsTable.status, "pending")),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(and(
      eq(listingsTable.moderationStatus, "pending"),
      sql`NOT (${hasVideo})`,
    ))),
    db.select({ count: count() }).from(listingsTable).where(listingWhere(and(
      eq(listingsTable.moderationStatus, "pending"),
      hasVideo,
    ))),
    (async () => {
      const boostConds: any[] = [
        inArray(boostsTable.paymentStatus, ["pending", "pending_review"]),
      ];
      if (country || scopeConds.length > 0) {
        const joined = await db
          .select({ count: count() })
          .from(boostsTable)
          .innerJoin(listingsTable, eq(boostsTable.listingId, listingsTable.id))
          .where(and(
            ...boostConds,
            ...scopeConds,
            ...(country ? [eq(listingsTable.country!, country)] : []),
          ));
        return joined;
      }
      return db.select({ count: count() }).from(boostsTable).where(and(...boostConds));
    })(),
  ]);

  // Open Stripe chargebacks (superadmin-visible; others get 0 — never fabricate).
  let openChargebacks = 0;
  if (getRole(admin) === "superadmin" || admin.isSuperAdmin) {
    try {
      const rows = await db.execute(sql`
        SELECT COUNT(*)::int AS count FROM chargebacks
        WHERE status IS NULL OR status NOT IN ('resolved', 'won', 'lost', 'closed')
      `);
      openChargebacks = Number((rows as any)?.rows?.[0]?.count ?? (rows as any)?.[0]?.count ?? 0);
    } catch {
      openChargebacks = 0;
    }
  }

  const pendingListingCount = Number(pendingReviews?.count ?? 0);
  const reportsCount = Number(userReports?.count ?? 0);
  const boostsCount = Number(pendingBoosts?.count ?? 0);
  const appealsCount = Number(pendingAppeals?.count ?? 0);

  res.json({
    pendingReviews: pendingListingCount,
    approvedToday: Number(approvedToday?.count ?? 0),
    rejectedToday: Number(rejectedToday?.count ?? 0),
    userReports: reportsCount,
    activeDisputes: appealsCount + openChargebacks,
    flaggedContent: Number(flaggedContent?.count ?? 0),
    tabCounts: {
      all: pendingListingCount + reportsCount + boostsCount,
      products: Number(pendingProducts?.count ?? 0),
      videos: Number(pendingVideos?.count ?? 0),
      reports: reportsCount,
      boosts: boostsCount,
    },
    scopeCountry: country,
    scopeLevel: getScopeLevel(admin),
  });
});

router.get("/admin/moderation", requireRole("moderator"), async (req, res): Promise<void> => {
  const { status, country: countryQ, q, contentType, page: pageQ, limit: limitQ } = req.query as Record<string, string>;
  const admin = req.user!;
  const { country, denied } = resolveModerationCountryFilter(admin, countryQ);
  if (denied) {
    res.status(403).json({ error: "Country is outside your administrative scope" });
    return;
  }
  const scopeConds = getListingScopeConditions(admin);
  const conditions: any[] = [...scopeConds];
  if (country) conditions.push(eq(listingsTable.country!, country));
  if (status === "pending" || status === "rejected" || status === "approved") {
    conditions.push(eq(listingsTable.moderationStatus, status));
  } else {
    conditions.push(sql`${listingsTable.moderationStatus} <> 'approved'`);
  }
  if (q && q.trim()) {
    const term = `%${q.trim().slice(0, 80)}%`;
    conditions.push(or(
      ilike(listingsTable.title, term),
      ilike(listingsTable.description, term),
      ilike(listingsTable.location, term),
    )!);
  }
  const hasVideo = or(
    and(isNotNull(listingsTable.listingVideoUrl), ne(listingsTable.listingVideoUrl, "")),
    and(isNotNull(listingsTable.boostVideoUrl), ne(listingsTable.boostVideoUrl, "")),
  );
  if (contentType === "video") {
    conditions.push(hasVideo!);
  } else if (contentType === "product") {
    conditions.push(sql`NOT (${hasVideo})`);
  }

  const page = Math.max(1, parseInt(pageQ || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(limitQ || "40", 10) || 40));
  const offset = (page - 1) * limit;

  const whereClause = and(...conditions);
  const [totalRow] = await db.select({ count: count() }).from(listingsTable).where(whereClause);
  const rows = await db.select().from(listingsTable)
    .leftJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .leftJoin(categoriesTable, eq(listingsTable.categoryId, categoriesTable.id))
    .where(whereClause)
    .orderBy(desc(listingsTable.createdAt), desc(listingsTable.id))
    .limit(limit)
    .offset(offset);

  const campaignVideos = await campaignVideosFor(rows.map((r) => r.listings));
  const items = rows.map((r) => {
    const video = adminListingVideoFields(r.listings, req.userId!, campaignVideos.get(r.listings.id));
    return {
    id: r.listings.id,
    kind: "listing" as const,
    title: r.listings.title,
    description: r.listings.description,
    price: r.listings.price,
    category: r.categories?.name ?? "Other",
    images: r.listings.images ?? [],
    thumbnail: (r.listings.images ?? [])[0] ?? video.videoPosterUrl,
    ...video,
    hasVideo: !!(r.listings.listingVideoUrl || r.listings.boostVideoUrl || campaignVideos.has(r.listings.id)),
    listingVideoUrl: r.listings.listingVideoUrl ?? null,
    location: r.listings.location,
    country: r.listings.country,
    moderationStatus: r.listings.moderationStatus,
    moderationRiskLevel: r.listings.moderationRiskLevel,
    moderationReason: r.listings.moderationReason,
    moderationConfidence: r.listings.moderationConfidence,
    moderationFlags: r.listings.moderationFlags ?? [],
    moderationSource: r.listings.moderationSource,
    moderatedAt: r.listings.moderatedAt?.toISOString() ?? null,
    sellerId: r.listings.sellerId,
    sellerName: r.users?.name ?? "Unknown",
    sellerAvatar: r.users?.avatar ?? null,
    createdAt: r.listings.createdAt.toISOString(),
  };
  });

  // Backward-compatible: legacy clients expect a bare array when no pagination flags.
  if (!pageQ && !limitQ && !countryQ && !q && !contentType) {
    res.json(items);
    return;
  }
  res.json({
    items,
    total: Number(totalRow?.count ?? 0),
    page,
    pageSize: limit,
  });
});

router.post("/admin/moderation/:id/approve", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  const wasApproved = listing.moderationStatus === "approved";
  const videoOnly = await videoOnlyApproval(listing);
  // Approving makes a listing active — enforce the seller's Market quota.
  if (!videoOnly && (!wasApproved || listing.status !== "available")) {
    const alreadyActive =
      wasApproved &&
      listing.status === "available" &&
      (listing as any).lifecycleStatus !== "suspended" &&
      (listing as any).lifecycleStatus !== "archived";
    const quota = await assertCanActivateMarketListing({
      sellerId: listing.sellerId,
      lang: String(req.headers["accept-language"] || "en").split(",")[0],
      alreadyActive,
    });
    if (!quota.ok) {
      res.status(quota.status).json(quota.body);
      return;
    }
  }
  await db.update(listingsTable).set({
    moderationStatus: "approved",
    moderationRiskLevel: "low",
    moderationReason: "Approved by admin override",
    moderationSource: "admin",
    status: "available",
    moderatedAt: new Date(),
    moderatedBy: req.userId!,
    eligibilityClass: "allowed",
    lifecycleStatus: "published",
    rejectionCode: null,
    autoApproveAt: null,
    ...(videoOnly ?? {}),
  } as any).where(eq(listingsTable.id, id));
  if (!wasApproved && !videoOnly) {
    await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.categoryId));
    if (listing.subcategoryId) {
      await db.update(categoriesTable).set({ listingCount: sql`${categoriesTable.listingCount} + 1` }).where(eq(categoriesTable.id, listing.subcategoryId));
    }
    await db.update(usersTable).set({ listingCount: sql`${usersTable.listingCount} + 1` }).where(eq(usersTable.id, listing.sellerId));
    await notifySellerListingModeration({
      sellerId: listing.sellerId,
      listingId: id,
      listingTitle: listing.title,
      event: "approved",
      actorId: req.userId!,
    });
  }
  await log(req.userId!, "moderation_approve", "listing", id, `Approved listing: "${listing.title}"`);
  res.json({ message: "Listing approved" });
});

router.post("/admin/moderation/:id/reject", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { reason } = req.body as { reason?: string };
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  // Rejection is idempotent. A stale admin detail/queue can outlive a
  // concurrent permanent deletion; the requested end state is already true.
  if (!listing) {
    res.json({ message: "Listing already removed", alreadyMissing: true });
    return;
  }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  if(listing.moderationStatus==="rejected"){res.json({message:"Listing already rejected"});return;}
  if(typeof reason!=="string"||!reason.trim()||reason.trim()==="Rejected from native Flexa Control"){
    res.status(400).json({error:"Explain the reason for the rejection to the seller."});return;
  }
  const wasApproved = listing.moderationStatus === "approved";
  await db.update(listingsTable).set({
    moderationStatus: "rejected",
    moderationRiskLevel: "high",
    moderationReason: reason || listing.moderationReason || "Rejected by admin",
    moderationSource: "admin",
    status: "removed",
    moderatedAt: new Date(),
    moderatedBy: req.userId!,
    eligibilityClass: "prohibited",
    lifecycleStatus: "rejected",
    rejectionCode: "PROHIBITED_ILLEGAL",
    autoApproveAt: null,
  } as any).where(eq(listingsTable.id, id));
  if (wasApproved) {
    await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, listing.categoryId));
    if (listing.subcategoryId) {
      await db.update(categoriesTable).set({ listingCount: sql`GREATEST(${categoriesTable.listingCount} - 1, 0)` }).where(eq(categoriesTable.id, listing.subcategoryId));
    }
    await db.update(usersTable).set({ listingCount: sql`GREATEST(${usersTable.listingCount} - 1, 0)` }).where(eq(usersTable.id, listing.sellerId));
  }
  await notifySellerListingModeration({
    sellerId: listing.sellerId,
    listingId: id,
    listingTitle: listing.title,
    event: "rejected",
    actorId: req.userId!,
    reason: reason || listing.moderationReason,
  });
  // Promo videos must leave automatic delivery immediately on reject.
  if (listing.boostVideoUrl) {
    try {
      const { stopVideoPromotion } = await import("../lib/videoProfile");
      await stopVideoPromotion(id);
    } catch { /* non-fatal */ }
  }
  await log(req.userId!, "moderation_reject", "listing", id, `Rejected listing: "${listing.title}"`);
  res.json({ message: "Listing rejected" });
});

/** Suspend a listing from discovery without deleting history (UGC enforcement). */
router.post("/admin/moderation/:id/suspend", requireRole("moderator"), async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const reason = String((req.body as { reason?: string })?.reason ?? "Suspended by moderator").slice(0, 500);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.update(listingsTable).set({
    status: "removed",
    moderationStatus: listing.moderationStatus === "approved" ? "pending" : listing.moderationStatus,
    lifecycleStatus: "suspended",
    eligibilityClass: "requires_review",
    rejectionCode: "SUSPENDED",
    moderationReason: reason,
    moderationSource: "admin",
    moderatedAt: new Date(),
    moderatedBy: req.userId!,
    isBoosted: false,
  } as any).where(eq(listingsTable.id, id));
  await db.insert(notificationsTable).values({
    userId: listing.sellerId,
    actorId: req.userId!,
    type: "moderation_rejected",
    listingId: id,
    message: reason,
  }).catch(() => {});
  await log(req.userId!, "moderation_suspend", "listing", id, `Suspended listing: "${listing.title}"`);
  res.json({ message: "Listing suspended" });
});

router.post("/admin/listings/:id/feature", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [existing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!existing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, existing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  const { featured } = req.body as { featured: boolean };
  const [listing] = await db.update(listingsTable).set({ isFeatured: !!featured }).where(eq(listingsTable.id, id)).returning();
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  await log(req.userId!, featured ? "feature_listing" : "unfeature_listing", "listing", id, `"${listing.title}"`);
  res.json({ isFeatured: listing.isFeatured });
});

// ─── Boost Records (admin view) ───────────────────────────────────────────────

router.get("/admin/boosts", requireAdmin, async (req, res): Promise<void> => {
  const payMethod = req.query.paymentMethod as string | undefined;
  const status    = req.query.status as string | undefined;
  const country   = req.query.country as string | undefined;

  const rows = await db
    .select({
      id:            boostsTable.id,
      plan:          boostsTable.plan,
      price:         boostsTable.price,
      paymentMethod: boostsTable.paymentMethod,
      paymentStatus: boostsTable.paymentStatus,
      paymentRef:    boostsTable.paymentRef,
      expiresAt:     boostsTable.expiresAt,
      createdAt:     boostsTable.createdAt,
      campaignVideoUrl: (boostsTable as any).videoUrl,
      campaignStatus: boostsTable.campaignStatus,
      adTitle:      boostsTable.adTitle,
      listingStatus: listingsTable.status,
      listingModerationStatus: listingsTable.moderationStatus,
      boostImageUrl: listingsTable.boostImageUrl,
      listingId:     listingsTable.id,
      listingTitle:  listingsTable.title,
      listingImage:  listingsTable.images,
      listingCountry: listingsTable.country,
      listingPrice:  listingsTable.price,
      listingBoostVideoUrl: listingsTable.boostVideoUrl,
      isBoosted:     listingsTable.isBoosted,
      sellerId:      usersTable.id,
      sellerName:    usersTable.name,
      sellerAvatar:  usersTable.avatar,
    })
    .from(boostsTable)
    .innerJoin(listingsTable, eq(boostsTable.listingId, listingsTable.id))
    .innerJoin(usersTable, eq(listingsTable.sellerId, usersTable.id))
    .orderBy(desc(boostsTable.createdAt));

  const admin = req.user!;
  let filtered = rows;
  // Enforce country scope — scoped admins only see boosts for their country's listings.
  // Super-admins still get the manual ?country filter applied below.
  const adminBoostCountries = getAdminCountryList(admin);
  if (!admin.isSuperAdmin && adminBoostCountries.length > 0) {
    filtered = filtered.filter(r => r.listingCountry && adminBoostCountries.includes(r.listingCountry));
  } else if (country && country !== "all") {
    filtered = filtered.filter(r => r.listingCountry === country);
  }
  if (payMethod && payMethod !== "all") filtered = filtered.filter(r => r.paymentMethod === payMethod);
  if (status   && status   !== "all") filtered = filtered.filter(r => r.paymentStatus  === status);

  const { resolveAdminBoostVideoListFields } = await import("../lib/adminBoostVideo");
  const shaped = await Promise.all(filtered.map(async (r) => {
    const video = await resolveAdminBoostVideoListFields({
      boostId: r.id,
      boostVideoUrl: (r as any).campaignVideoUrl,
      listingBoostVideoUrl: r.listingBoostVideoUrl,
      listingImage: r.listingImage as string[],
      adminUserId: req.userId!,
    });
    const { listingBoostVideoUrl: _lbv, campaignVideoUrl: _cv, ...rest } = r as any;
    const expired = r.expiresAt < new Date();
    let status = r.paymentStatus;
    if (r.listingModerationStatus === "rejected") status = "rejected";
    else if (r.paymentStatus === "paid") {
      if (r.campaignStatus === "cancelled" || r.campaignStatus === "paused") status = r.campaignStatus;
      else status = expired || r.campaignStatus === "completed" ? "expired" : "active";
    }
    return {
      ...rest,
      status,
      isVideoOnly: isVideoOnlyBoostListing({ status: r.listingStatus, price: r.listingPrice, images: r.listingImage as string[] }, true),
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      isExpired: r.expiresAt < new Date(),
      listingImage: (r.listingImage as string[])?.[0] ?? null,
      hasVideo: video.hasVideo,
      boostVideoUrl: video.boostVideoUrl,
      posterUrl: video.posterUrl ?? r.boostImageUrl ?? ((r.listingImage as string[])?.[0] ?? null),
      videoSource: video.videoSource,
      title: r.adTitle || r.listingTitle,
    };
  }));

  res.json(shaped);
});

/**
 * Admin-only campaign video playback URL.
 * Does not change moderation status, impressions, videoViews, or seller budget.
 * Allows viewing videos still under media review. Refreshes private asset proof.
 */
router.get("/admin/boosts/:boostId/video", requireAdmin, async (req, res): Promise<void> => {
  const boostId = parseInt(routeParam(req.params.boostId), 10);
  const { resolveAdminBoostVideo } = await import("../lib/adminBoostVideo");
  const result = await resolveAdminBoostVideo({
    boostId,
    adminUserId: req.userId!,
  });
  if (!result.ok) {
    const status = result.code === "NOT_FOUND" ? 404 : result.code === "FORBIDDEN" ? 403 : 404;
    res.status(status).json({ error: result.error, code: result.code });
    return;
  }

  // Country scope for non–super-admins
  const [listing] = await db
    .select({ country: listingsTable.country })
    .from(listingsTable)
    .where(eq(listingsTable.id, result.listingId))
    .limit(1);
  if (listing) {
    const scopeErr = assertListingInScope(req.user!, { country: listing.country } as any);
    if (scopeErr) {
      res.status(403).json({ error: scopeErr, code: "FORBIDDEN" });
      return;
    }
  }

  res.json({
    boostId: result.boostId,
    listingId: result.listingId,
    playUrl: result.playUrl,
    posterUrl: result.posterUrl,
    mediaReviewStatus: result.mediaReviewStatus,
    source: result.source,
    // Explicit: admin preview is not monetized delivery.
    countsAsImpression: false,
    countsAsVideoView: false,
    usesSellerBudget: false,
  });
});

// ─── Boost Control ────────────────────────────────────────────────────────────

// GET /api/admin/free-boost-quota — returns current month's free boost usage for this admin
router.get("/admin/free-boost-quota", requireAdmin, async (req, res): Promise<void> => {
  const FREE_BOOST_LIMIT = 3;
  const isSuperAdmin = !!req.user?.isSuperAdmin;
  if (isSuperAdmin) {
    res.json({ used: 0, limit: null, isSuperAdmin: true });
    return;
  }
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const [row] = await db
    .select({ cnt: count() })
    .from(boostsTable)
    .where(and(
      eq(boostsTable.userId, req.userId!),
      eq(boostsTable.paymentMethod, "admin"),
      gte(boostsTable.createdAt, startOfMonth),
    ));
  const used = Number((row as any)?.cnt ?? 0);
  res.json({ used, limit: FREE_BOOST_LIMIT, isSuperAdmin: false });
});

router.post("/admin/listings/:id/boost", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);

  const isSuperAdmin = !!req.user?.isSuperAdmin;

  // Accept `plan` (1day/3day/7day) OR custom `days` integer.
  // Super admins: up to 365 days. Regular admins: up to 90 days.
  const planId = typeof req.body.plan === "string" ? req.body.plan : null;
  const days = planId === "1day" ? 1 : planId === "3day" ? 3 : planId === "7day" ? 7
    : parseInt(req.body.days ?? "7", 10);
  const maxDays = isSuperAdmin ? 365 : 90;
  if (!days || days < 1 || days > maxDays) {
    res.status(400).json({ error: `days must be 1–${maxDays}` }); return;
  }

  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  // ── Monthly quota — super admins are unlimited; regular admins get 3/month ──
  const FREE_BOOST_LIMIT = 3;
  let used = 0;
  if (!isSuperAdmin) {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    const [row] = await db
      .select({ cnt: count() })
      .from(boostsTable)
      .where(and(
        eq(boostsTable.userId, req.userId!),
        eq(boostsTable.paymentMethod, "admin"),
        gte(boostsTable.createdAt, startOfMonth),
      ));
    used = Number((row as any)?.cnt ?? 0);
    if (used >= FREE_BOOST_LIMIT) {
      res.status(403).json({ error: "Monthly free boost limit reached", used, limit: FREE_BOOST_LIMIT });
      return;
    }
  }

  // Optional promo video — require the owner-bound proof returned only after
  // the shared H.264/AAC Wasabi normalization pipeline completes.
  const rawVideo = req.body?.videoUrl;
  let videoUrl: string | null = null;
  if (typeof rawVideo === "string") {
    const v = rawVideo.trim();
    if (v.length > 0) {
      videoUrl = verifyAndCanonicalizeBoostVideoUrl(v, req.userId!);
      if (!videoUrl) {
        res.status(400).json({ error: "Video must be a completed normalized Boost upload." });
        return;
      }
    }
  }

  // Audience fields — super admins can pick any country; regular admins locked to listing's country.
  const aud = (req.body.audience && typeof req.body.audience === "object") ? req.body.audience : {};
  const requestedCountry = typeof aud.country === "string" ? aud.country.trim() : null;
  const audienceCountry = isSuperAdmin && requestedCountry
    ? requestedCountry
    : (listing.country ?? null);
  const audState = typeof aud.state === "string" ? aud.state.trim() || null : null;
  const audCity = typeof aud.city === "string" ? aud.city.trim() || null : null;
  const audAudienceType = aud.audienceType === "custom" ? "custom" : "advantage_plus";
  const audAgeMin = typeof aud.ageMin === "number" ? aud.ageMin : 18;
  const audAgeMax = typeof aud.ageMax === "number" ? aud.ageMax : 65;
  const audGender = (["all", "male", "female"] as const).includes(aud.gender) ? aud.gender as "all" | "male" | "female" : "all";
  const audObjective = (["auto", "messages", "views"] as const).includes(aud.objective) ? aud.objective as "auto" | "messages" | "views" : "auto";

  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  if (videoUrl) {
    const { enqueueMediaReview } = await import("../lib/mediaReviewService");
    await enqueueMediaReview({ ownerId: req.userId!, entityId: id, scope: "boost_video", assetUrl: videoUrl, mediaType: "video" })
      .catch(() => undefined);
  } else {
    videoUrl = listing.boostVideoUrl || (await campaignVideosFor([listing])).get(id) || null;
  }

  // Advantage+ = country-wide. Custom keeps explicit state/city. Always clear
  // stale regional pins so leftover seller geo cannot linger on admin boosts.
  const freeBoostState = audAudienceType === "custom" ? audState : null;
  const freeBoostCity = audAudienceType === "custom" ? audCity : null;

  // Stamp all audience fields + boostStartAt=NOW so video feed shows it immediately.
  await db.update(listingsTable)
    .set({
      isBoosted: true,
      boostExpiresAt: expiresAt,
      boostVideoUrl: videoUrl,
      ...boostActivationLifecycle(listing),
      boostAudienceCountry: audienceCountry,
      boostAudienceState: freeBoostState,
      boostAudienceCity: freeBoostCity,
      boostAudienceCities: null,
      boostAudienceAgeMin: audAgeMin,
      boostAudienceAgeMax: audAgeMax,
      boostAudienceGender: audGender,
      boostAudienceObjective: audObjective,
      boostAudienceType: audAudienceType,
      boostStartAt: now,
    })
    .where(eq(listingsTable.id, id));

  await db.insert(boostsTable).values({
    listingId: id,
    userId: req.userId!,
    plan: planId ?? `admin_${days}day`,
    price: 0,
    budget: 0,
    estimatedReach: isSuperAdmin ? 999_999 : 10_000, // super admin boosts get max reach
    paymentMethod: "admin",
    paymentStatus: "paid",
    expiresAt,
    audienceCountry,
    audienceState: freeBoostState,
    audienceCity: freeBoostCity,
    audienceAgeMin: audAgeMin,
    audienceAgeMax: audAgeMax,
    audienceGender: audGender,
    objective: audObjective,
    audienceType: audAudienceType,
    videoUrl,
  });

  await log(req.userId!, "boost_listing", "listing", id,
    `Free boost (${isSuperAdmin ? `super admin · ${audienceCountry}` : `${used + 1}/${FREE_BOOST_LIMIT} this month`}) for ${days} day(s): "${listing.title}"`);

  res.json({
    message: `Listing boosted for ${days} day(s)`,
    expiresAt: expiresAt.toISOString(),
    used: isSuperAdmin ? null : used + 1,
    limit: isSuperAdmin ? null : FREE_BOOST_LIMIT,
    isSuperAdmin,
    audienceCountry,
  });
});

router.delete("/admin/listings/:id/boost", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeErr = assertListingInScope(req.user!, listing);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.update(listingsTable).set({ isBoosted: false, boostExpiresAt: null }).where(eq(listingsTable.id, id));
  await log(req.userId!, "remove_boost", "listing", id, `Removed boost from: "${listing.title}"`);
  res.json({ message: "Boost removed" });
});

router.post("/admin/listings/:id/boost/extend", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const days = parseInt(req.body.days ?? "3", 10);
  const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
  if (!listing) { res.status(404).json({ error: "Listing not found" }); return; }
  const scopeExtErr = assertListingInScope(req.user!, listing);
  if (scopeExtErr) { res.status(403).json({ error: scopeExtErr }); return; }
  const base = listing.boostExpiresAt && listing.boostExpiresAt > new Date() ? listing.boostExpiresAt : new Date();
  const expiresAt = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  // Preserve / stamp the country on extension so the COALESCE fallback is not needed.
  await db.update(listingsTable)
    .set({ isBoosted: true, boostExpiresAt: expiresAt, boostAudienceCountry: listing.country ?? null })
    .where(eq(listingsTable.id, id));
  await log(req.userId!, "extend_boost", "listing", id, `Extended boost by ${days} day(s): "${listing.title}"`);
  res.json({ message: `Boost extended by ${days} day(s)`, expiresAt: expiresAt.toISOString() });
});

// ─── Boost Payment Approval ───────────────────────────────────────────────────

// Approve a pending_review boost: verify the payment reference against the
// stated method, then activate the listing boost.
router.post("/admin/boosts/:boostId/approve", requireAdmin, async (req, res): Promise<void> => {
  const boostFreeze = await getEmergencyBlock("boosts");
  if (boostFreeze) {
    res.status(423).json(boostFreeze);
    return;
  }
  const boostId = parseInt(routeParam(req.params.boostId), 10);
  const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
  if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
  if (boost.paymentStatus !== "pending_review") {
    res.status(400).json({ error: `Cannot approve a boost with status '${boost.paymentStatus}'` }); return;
  }
  // Scope guard: check the listing's country (supports multi-country admins)
  if (!req.user!.isSuperAdmin) {
    const adminCountriesBoostApprove = getAdminCountryList(req.user!);
    if (adminCountriesBoostApprove.length > 0) {
      const [listingRow] = await db.select({ country: listingsTable.country }).from(listingsTable).where(eq(listingsTable.id, boost.listingId));
      if (listingRow && !adminCountriesBoostApprove.includes(listingRow.country ?? "")) {
        res.status(403).json({ error: `Access denied: boost's listing is in "${listingRow.country ?? "unknown"}" — outside your scope (${adminCountriesBoostApprove.join(", ")})` }); return;
      }
    }
  }

  await db.transaction(async (tx) => {
    // Mark the boost as paid.
    await tx.update(boostsTable)
      .set({ paymentStatus: "paid" })
      .where(eq(boostsTable.id, boostId));

    // Activate the listing with the original audience/expiry from initiate.
    // Advantage+ clears stale regional geo so older merchant campaigns heal on approve.
    // boostStartAt = NOW() so the video feed shows it immediately.
    const activatedAudience = listingAudienceFieldsForActivation({
      audienceType: boost.audienceType,
      audienceCountry: boost.audienceCountry,
      audienceState: boost.audienceState,
      audienceCity: boost.audienceCity,
      audienceCities: boost.audienceCities,
      audienceNeighborhood: boost.audienceNeighborhood,
      audienceRadiusKm: boost.audienceRadiusKm,
    });
    const [target] = await tx.select().from(listingsTable).where(eq(listingsTable.id, boost.listingId));
    await tx.update(listingsTable)
      .set({
        isBoosted: true,
        boostExpiresAt: boost.expiresAt,
        boostStartAt: new Date(),
        ...activatedAudience,
        ...(boost.videoUrl ? { boostVideoUrl: boost.videoUrl } : {}),
        ...(target ? boostActivationLifecycle(target) : {}),
      })
      .where(eq(listingsTable.id, boost.listingId));

    // Upgrade the audit transaction from pending → completed.
    await tx.update(transactionsTable)
      .set({ paymentStatus: "completed" })
      .where(
        and(
          eq(transactionsTable.listingId, boost.listingId),
          eq(transactionsTable.paymentRef, boost.paymentRef ?? ""),
        )
      );
  });

  // Notify the seller their boost is live.
  await db.insert(notificationsTable).values({
    userId: boost.userId!, actorId: req.userId!, type: "boost_activated", listingId: boost.listingId,
  }).catch(() => {});

  await log(req.userId!, "boost_listing", "listing", boost.listingId,
    `Approved boost #${boostId} (${boost.paymentMethod} ${boost.paymentRef})`);

  res.json({ message: "Boost approved and listing activated" });
});

// Reject a pending_review boost: payment could not be verified.
router.post("/admin/boosts/:boostId/reject", requireAdmin, async (req, res): Promise<void> => {
  const boostId = parseInt(routeParam(req.params.boostId), 10);
  const reason  = String(req.body?.reason ?? "Payment could not be verified").trim();

  const [boost] = await db.select().from(boostsTable).where(eq(boostsTable.id, boostId));
  if (!boost) { res.status(404).json({ error: "Boost not found" }); return; }
  if (boost.paymentStatus !== "pending_review") {
    res.status(400).json({ error: `Cannot reject a boost with status '${boost.paymentStatus}'` }); return;
  }
  // Scope guard: check the listing's country (supports multi-country admins)
  if (!req.user!.isSuperAdmin) {
    const adminCountriesBoostReject = getAdminCountryList(req.user!);
    if (adminCountriesBoostReject.length > 0) {
      const [listingRow] = await db.select({ country: listingsTable.country }).from(listingsTable).where(eq(listingsTable.id, boost.listingId));
      if (listingRow && !adminCountriesBoostReject.includes(listingRow.country ?? "")) {
        res.status(403).json({ error: `Access denied: boost's listing is in "${listingRow.country ?? "unknown"}" — outside your scope (${adminCountriesBoostReject.join(", ")})` }); return;
      }
    }
  }

  await db.update(boostsTable)
    .set({ paymentStatus: "rejected" })
    .where(eq(boostsTable.id, boostId));

  // Downgrade the pending transaction to failed.
  await db.update(transactionsTable)
    .set({ paymentStatus: "failed" })
    .where(
      and(
        eq(transactionsTable.listingId, boost.listingId),
        eq(transactionsTable.paymentRef, boost.paymentRef ?? ""),
      )
    ).catch(() => {});

  // Notify the seller so they can retry.
  await db.insert(notificationsTable).values({
    userId: boost.userId!, actorId: req.userId!, type: "boost_rejected", listingId: boost.listingId,
  }).catch(() => {});

  await log(req.userId!, "remove_boost", "listing", boost.listingId,
    `Rejected boost #${boostId}: ${reason}`);

  res.json({ message: "Boost rejected", reason });
});

// ─── Activity Log ─────────────────────────────────────────────────────────────

router.get("/admin/logs", requireRole("moderator"), async (req, res): Promise<void> => {
  const { since, until } = req.query as { since?: string; until?: string };
  const admin = req.user!;
  const conditions: any[] = [];
  // Scoped admins can only see their own activity log — they cannot inspect
  // the action history of admins from other countries / scopes.
  if (ownActivityOnly(getRole(admin))) {
    conditions.push(eq(adminLogsTable.adminId, admin.id));
  }
  if (since) {
    const sinceDate = new Date(since);
    if (!isNaN(sinceDate.getTime())) conditions.push(gte(adminLogsTable.createdAt, sinceDate));
  }
  if (until) {
    const untilDate = new Date(until);
    if (!isNaN(untilDate.getTime())) conditions.push(lte(adminLogsTable.createdAt, untilDate));
  }
  const rows = await db
    .select({ log: adminLogsTable, admin: { name: usersTable.name, avatar: usersTable.avatar } })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(500);
  res.json(rows.map(r => ({
    id: r.log.id, adminId: r.log.adminId, adminName: r.admin?.name ?? "Unknown",
    adminAvatar: r.admin?.avatar ?? null,
    action: r.log.action, targetType: r.log.targetType, targetId: r.log.targetId,
    details: r.log.details, createdAt: r.log.createdAt.toISOString(),
  })));
});

router.get("/admin/logs/export.csv", requireRole("moderator"), async (req, res): Promise<void> => {
  const days = Math.min(90, Math.max(1, parseInt(String(req.query.days ?? "30"), 10) || 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const admin = req.user!;
  const conditions: any[] = [gte(adminLogsTable.createdAt, since)];
  if (ownActivityOnly(getRole(admin))) {
    conditions.push(eq(adminLogsTable.adminId, admin.id));
  }
  const rows = await db
    .select({ log: adminLogsTable, admin: { name: usersTable.name } })
    .from(adminLogsTable)
    .leftJoin(usersTable, eq(adminLogsTable.adminId, usersTable.id))
    .where(and(...conditions))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(5000);

  const esc = (v: unknown) => {
    const raw = v == null ? "" : String(v);
    const s = /^[\s]*[=+@-]/.test(raw) || /^[\t\r\n]/.test(raw) ? "'" + raw : raw;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = ["id,createdAt,adminId,adminName,action,targetType,targetId,details"];
  for (const r of rows) {
    lines.push([
      r.log.id,
      r.log.createdAt instanceof Date ? r.log.createdAt.toISOString() : r.log.createdAt,
      r.log.adminId,
      r.admin?.name ?? "",
      r.log.action,
      r.log.targetType,
      r.log.targetId,
      r.log.details,
    ].map(esc).join(","));
  }
  await log(req.userId!, "audit_csv_export", "admin_logs", undefined, `days=${days}; rows=${rows.length}`);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="flexa-admin-audit-${days}d.csv"`);
  res.send(lines.join("\n"));
});

// ─── Identity Verification ────────────────────────────────────────────────────
// Verified status requires a pending KYC application with document + selfie evidence.
// Moderators cannot bypass KYC. Use PATCH /api/admin/kyc/:userId/decide for the review workflow.

router.post("/admin/users/:id/verify", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { reason, decision } = (req.body ?? {}) as { reason?: string; decision?: string };
  const [target] = await db
    .select({
      id: usersTable.id,
      name: usersTable.name,
      email: usersTable.email,
      country: usersTable.country,
      location: usersTable.location,
      isVerified: usersTable.isVerified,
      isSuperAdmin: usersTable.isSuperAdmin,
      isAdmin: usersTable.isAdmin,
      role: usersTable.role,
      isBanned: usersTable.isBanned,
      adminScopeCountry: usersTable.adminScopeCountry,
      adminScopeDepartment: usersTable.adminScopeDepartment,
      adminScopeCity: usersTable.adminScopeCity,
      adminScopeCountries: usersTable.adminScopeCountries,
      kycStatus: sql<string>`kyc_status`,
      kycDocumentUrl: sql<string>`kyc_document_url`,
      kycSelfieUrl: sql<string>`kyc_selfie_url`,
      kycSubmittedAt: sql<string>`kyc_submitted_at`,
    })
    .from(usersTable)
    .where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target as any);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }

  if (target.kycStatus !== "pending") {
    res.status(409).json({
      error: "Identity verification requires a pending KYC application with submitted documents",
      code: "kyc_required",
      kycStatus: target.kycStatus ?? "not_submitted",
      hint: "User must submit ID + selfie via /api/kyc/submit, then review via /api/admin/kyc/:userId/decide",
    });
    return;
  }
  if (!target.kycDocumentUrl || !target.kycSelfieUrl) {
    res.status(409).json({
      error: "KYC application is missing identity document or selfie evidence",
      code: "kyc_evidence_missing",
    });
    return;
  }

  const approve = decision !== "reject";
  if (!approve && (!reason || !String(reason).trim())) {
    res.status(400).json({ error: "rejection reason is required" }); return;
  }

  const now = new Date();
  if (approve) {
    await db.execute(sql`
      UPDATE users
      SET is_verified = true,
          kyc_status = 'approved',
          kyc_rejection_reason = NULL,
          kyc_reviewed_at = NOW(),
          kyc_reviewed_by = ${req.userId!}
      WHERE id = ${id}
    `);
  } else {
    await db.execute(sql`
      UPDATE users
      SET is_verified = false,
          kyc_status = 'rejected',
          kyc_rejection_reason = ${String(reason).trim()},
          kyc_reviewed_at = NOW(),
          kyc_reviewed_by = ${req.userId!}
      WHERE id = ${id}
    `);
  }

  await db.insert(notificationsTable).values({
    userId: id, actorId: req.userId!, type: approve ? "identity_verified" : "identity_rejected",
  });
  await log(req.userId!, approve ? "verify_user" : "reject_user_kyc", "user", id,
    `${approve ? "Approved" : "Rejected"} KYC for ${target.name}${reason ? ` — ${reason}` : ""}`);
  await logAdminAction(req, {
    actionType: approve ? "kyc_approve" : "kyc_reject",
    actionCategory: "security",
    description: `${approve ? "Approved" : "Rejected"} identity verification for user ${id}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    beforeState: { kycStatus: "pending", isVerified: target.isVerified },
    afterState: { kycStatus: approve ? "approved" : "rejected", isVerified: approve, reviewedAt: now.toISOString() },
    metadata: { reason: reason ?? null, hasDocument: true, hasSelfie: true },
    riskLevel: "high",
  });
  res.json({ ok: true, status: approve ? "approved" : "rejected", isVerified: approve });
});

router.post("/admin/users/:id/unverify", requireAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { reason } = (req.body ?? {}) as { reason?: string };
  if (!reason || !String(reason).trim()) {
    res.status(400).json({ error: "A reason is required to remove verified status" }); return;
  }
  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  const scopeErr = assertUserInScope(req.user!, target);
  if (scopeErr) { res.status(403).json({ error: scopeErr }); return; }
  await db.execute(sql`
    UPDATE users
    SET is_verified = false,
        kyc_status = CASE WHEN kyc_status = 'approved' THEN 'rejected' ELSE kyc_status END,
        kyc_rejection_reason = ${String(reason).trim()},
        kyc_reviewed_at = NOW(),
        kyc_reviewed_by = ${req.userId!}
    WHERE id = ${id}
  `);
  await log(req.userId!, "unverify_user", "user", id, `Removed verification from ${target.name} — ${reason}`);
  await logAdminAction(req, {
    actionType: "kyc_unverify",
    actionCategory: "security",
    description: `Removed verified status from user ${id}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    metadata: { reason },
    riskLevel: "high",
  });
  res.json({ ok: true });
});

// ─── Reset Password (Super Admin only) ───────────────────────────────────────
// Never returns a temporary password. Issues a single-use hashed token delivered
// to the user's verified email; revokes sessions; user chooses their own password.

router.post("/admin/users/:id/reset-password", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const mfaErr = await requireAdminMfaIfEnrolled(
    req.userId!,
    (req.body as any)?.mfaCode ?? (req.headers["x-admin-mfa-code"] as string | undefined),
  );
  if (mfaErr) { res.status(403).json({ error: mfaErr, code: "mfa_required" }); return; }

  const [target] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!target) { res.status(404).json({ error: "User not found" }); return; }
  if (target.id === req.userId) {
    res.status(403).json({ error: "Cannot reset your own password this way" }); return;
  }
  if (target.isSuperAdmin) {
    res.status(403).json({ error: "Cannot reset another Super Admin password via this tool" }); return;
  }
  if (!target.email || target.email.includes("@anonymized.")) {
    res.status(400).json({ error: "User has no deliverable email channel for password recovery" }); return;
  }

  const rate = await assertAdminResetRateLimit(id);
  if (!rate.ok) { res.status(429).json({ error: rate.error }); return; }

  const { raw, hash, expiresAt } = generateResetToken();
  const requestId = `PWR-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  try {
    await storeAdminResetToken({
      userId: id,
      adminId: req.userId!,
      tokenHash: hash,
      expiresAt,
      requestId,
    });
  } catch (err: any) {
    res.status(503).json({ error: "Password reset storage unavailable. Retry after migrations apply.", detail: String(err?.message ?? err).slice(0, 200) });
    return;
  }

  // Revoke all existing sessions immediately.
  await db.update(usersTable).set({ tokenInvalidatedAt: new Date() }).where(eq(usersTable.id, id));

  const base = process.env["PUBLIC_BASE_URL"] ?? "https://flexamarket.com";
  const resetUrl = `${base}/auth/forgot-password?adminResetToken=${encodeURIComponent(raw)}`;
  const tpl = buildPasswordResetEmail({ name: target.name, resetUrl });
  void sendEmail({ to: target.email, ...tpl });

  await db.insert(notificationsTable).values({
    userId: id, actorId: req.userId!, type: "password_reset",
  });
  await log(req.userId!, "reset_password", "user", id, `Initiated secure password reset for ${target.name} (${requestId})`);
  await logAdminAction(req, {
    actionType: "password_reset_initiated",
    actionCategory: "security",
    description: `Secure password reset initiated for user ${id}`,
    targetType: "user",
    targetId: id,
    targetName: target.name,
    metadata: { requestId, expiresAt: expiresAt.toISOString(), delivery: "email", sessionsRevoked: true },
    riskLevel: "critical",
  });

  // Never expose tokens or passwords to administrators.
  res.json({
    ok: true,
    delivered: true,
    channel: "email",
    expiresAt: expiresAt.toISOString(),
    requestId,
    message: "A single-use password reset link was sent to the user's verified email. Sessions were revoked. No password was shared with administrators.",
  });
});

// ─── Payments / Transactions ─────────────────────────────────────────────────

router.get("/admin/control-payouts", requireFinanceAdmin, readControlPayouts);

router.get("/admin/payments", requireRole("admin"), async (req, res): Promise<void> => {
  const { status, method, suspicious } = req.query as Record<string, string>;
  const admin = req.user!;
  const conditions: any[] = [];
  if (status) conditions.push(eq(transactionsTable.paymentStatus, status));
  if (method) conditions.push(eq(transactionsTable.paymentMethod, method));
  if (typeof req.query.country === "string" && req.query.country.trim()) {
    conditions.push(eq(usersTable.country, req.query.country.trim()));
  }
  // Enforce country scope: scoped admins only see transactions for users in their country(ies)
  const adminTxCountries = getAdminCountryList(admin);
  if (!admin.isSuperAdmin && adminTxCountries.length > 0) {
    conditions.push(adminTxCountries.length === 1
      ? eq(usersTable.country!, adminTxCountries[0])
      : inArray(usersTable.country!, adminTxCountries) as any);
  }

  const txs = await db
    .select({
      id: transactionsTable.id,
      userId: transactionsTable.userId,
      listingId: transactionsTable.listingId,
      type: transactionsTable.type,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      paymentRef: transactionsTable.paymentRef,
      stripePaymentIntentId: transactionsTable.stripePaymentIntentId,
      stripeCheckoutSessionId: transactionsTable.stripeCheckoutSessionId,
      description: transactionsTable.description,
      createdAt: transactionsTable.createdAt,
      listingTitle: listingsTable.title,
      sellerUserId: transactionsTable.sellerUserId,
      userName: usersTable.name,
      userAvatar: usersTable.avatar,
      userEmail: usersTable.email,
      userIsBanned: usersTable.isBanned,
      userIsFlagged: usersTable.isFlagged,
    })
    .from(transactionsTable)
    .leftJoin(listingsTable, eq(transactionsTable.listingId, listingsTable.id))
    .leftJoin(usersTable, eq(transactionsTable.userId, usersTable.id))
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(transactionsTable.createdAt), desc(transactionsTable.id))
    .limit(Math.max(1, Math.min(500, parseInt(String(req.query.limit), 10) || 500)))
    .offset(Math.max(0, parseInt(String(req.query.offset), 10) || 0));

  // Suspicion heuristics: high-value pending/failed payments, banned/flagged user, or
  // 3+ failed payments by the same user in the last 24h.
  const recentFailedByUser = await db
    .select({ userId: transactionsTable.userId, n: count() })
    .from(transactionsTable)
    .where(and(
      eq(transactionsTable.paymentStatus, "failed"),
      sql`${transactionsTable.createdAt} > NOW() - INTERVAL '24 hours'`,
    ))
    .groupBy(transactionsTable.userId);
  const failuresMap = new Map(recentFailedByUser.map((r) => [r.userId, Number(r.n)]));

  const [sellers, products] = await Promise.all([userPreviews(txs.map((t) => t.sellerUserId)), listingPreviews(txs.map((t) => t.listingId))]);
  const enriched = txs.map((t) => {
    const reasons: string[] = [];
    if (t.userIsBanned) reasons.push("User is banned");
    if (t.userIsFlagged) reasons.push("User is flagged");
    if (t.paymentStatus === "failed" && t.amount >= 50) reasons.push("High-value failed payment");
    if (t.paymentStatus === "pending" && t.amount >= 100) reasons.push("High-value pending payment");
    const fails = failuresMap.get(t.userId) ?? 0;
    if (fails >= 3) reasons.push(`${fails} failed payments in last 24h`);
    // Normalized contract for frontend: nested user{} + status/isSuspicious aliases.
    return {
      ...t,
      seller: t.sellerUserId ? sellers.get(t.sellerUserId) ?? null : null,
      listingImage: t.listingId ? products.get(t.listingId)?.thumbnail ?? null : null,
      stripeManaged: transactionLooksLikeStripe(t),
      stripePaymentIntentId: undefined,
      stripeCheckoutSessionId: undefined,
      status: t.paymentStatus,
      isSuspicious: reasons.length > 0,
      suspicionReasons: reasons,
      suspicious: reasons.length > 0,
      user: t.userId
        ? {
            id: t.userId,
            name: t.userName,
            email: t.userEmail,
            isBanned: t.userIsBanned,
            isFlagged: t.userIsFlagged,
          }
        : null,
    };
  });

  const filtered = suspicious === "true" ? enriched.filter((t) => t.isSuspicious) : enriched;
  res.json(filtered);
});

router.post("/admin/payments/:id/mark-verified", requireFinanceAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const admin = req.user!;
  const body = (req.body ?? {}) as {
    evidenceReason?: string;
    evidenceRef?: string;
    mfaCode?: string;
  };
  const mfaErr = await requireAdminMfaIfEnrolled(
    req.userId!,
    body.mfaCode ?? (req.headers["x-admin-mfa-code"] as string | undefined),
    { failClosed: true },
  );
  if (mfaErr) { res.status(403).json({ error: mfaErr, code: "mfa_required" }); return; }

  const [tx] = await db.select().from(transactionsTable).where(eq(transactionsTable.id, id));
  if (!tx) { res.status(404).json({ error: "Transaction not found" }); return; }
  if (tx.paymentStatus === "refunded" || tx.paymentStatus === "partially_refunded") { res.status(400).json({ error: "Cannot verify a refunded payment" }); return; }
  if (tx.paymentStatus === "completed" || tx.paymentStatus === "paid" || tx.paymentStatus === "released") {
    res.status(409).json({
      error: "Payment already completed — duplicate verification blocked",
      code: "already_completed",
      paymentStatus: tx.paymentStatus,
      stripeVerifiedAt: tx.stripeVerifiedAt ?? null,
    });
    return;
  }

  // Scope guard: scoped admins can only verify transactions for users in their country(ies)
  if (!admin.isSuperAdmin) {
    const adminTxVerifyCountries = getAdminCountryList(admin);
    if (adminTxVerifyCountries.length > 0) {
      if (!tx.userId) { res.status(403).json({error:"Missing payment country"}); return; }
      const [txUser] = await db.select({ country: usersTable.country }).from(usersTable).where(eq(usersTable.id, tx.userId));
      if (!txUser || !adminTxVerifyCountries.includes(txUser.country ?? "")) {
        res.status(403).json({ error: "Payment outside authorized countries" });
        return;
      }
    }
  }

  const before = {
    paymentStatus: tx.paymentStatus,
    stripeVerifiedStatus: tx.stripeVerifiedStatus,
    stripeVerifiedAmountCents: tx.stripeVerifiedAmountCents,
  };

  if (transactionLooksLikeStripe(tx)) {
    const verified = await reconcileStripePayment(tx);
    if (!verified.ok) {
      await logAdminAction(req, {
        actionType: "payment_verify_rejected",
        actionCategory: "fintech",
        description: `Stripe reconciliation failed for tx #${id}: ${verified.error}`,
        targetType: "transaction",
        targetId: id,
        beforeState: before,
        metadata: { code: verified.code },
        riskLevel: "high",
      });
      res.status(402).json({
        error: verified.error,
        code: verified.code,
        message: "Payment was not marked completed. Stripe must confirm a successful charge.",
      });
      return;
    }

    const [updated] = await db.update(transactionsTable).set({
      paymentStatus: "completed",
      stripePaymentIntentId: verified.paymentIntentId,
      stripeCheckoutSessionId: verified.checkoutSessionId ?? tx.stripeCheckoutSessionId,
      stripeVerifiedAmountCents: verified.amountCents,
      stripeVerifiedStatus: verified.status,
      stripeVerifiedCurrency: verified.currency,
      stripeVerifiedAt: new Date(),
    }).where(and(eq(transactionsTable.id, id), eq(transactionsTable.paymentStatus, tx.paymentStatus)))
      .returning({ id: transactionsTable.id });
    if (!updated) {
      res.status(409).json({ error: "Payment status changed. Refresh before continuing." });
      return;
    }

    await log(req.userId!, "verify_payment", "transaction", id,
      `Stripe-reconciled tx #${id} as completed (PI ${verified.paymentIntentId})`);
    await logAdminAction(req, {
      actionType: "payment_verify_stripe",
      actionCategory: "fintech",
      description: `Verified tx #${id} via Stripe PaymentIntent ${verified.paymentIntentId}`,
      targetType: "transaction",
      targetId: id,
      beforeState: before,
      afterState: {
        paymentStatus: "completed",
        stripeVerifiedStatus: verified.status,
        stripeVerifiedAmountCents: verified.amountCents,
        stripeVerifiedCurrency: verified.currency,
      },
      riskLevel: "critical",
    });
    res.json({
      ok: true,
      method: "stripe_reconciliation",
      paymentStatus: "completed",
      stripeVerifiedAmountCents: verified.amountCents,
      stripeVerifiedCurrency: verified.currency,
    });
    return;
  }

  // Offline / non-Stripe methods require evidence + reason — never blind completion.
  const evidenceReason = typeof body.evidenceReason === "string" ? body.evidenceReason.trim() : "";
  const evidenceRef = typeof body.evidenceRef === "string" ? body.evidenceRef.trim() : "";
  if (!evidenceReason || evidenceReason.length < 10) {
    res.status(400).json({
      error: "Offline payment verification requires evidenceReason (min 10 chars)",
      code: "evidence_required",
    });
    return;
  }
  if (!evidenceRef) {
    res.status(400).json({
      error: "Offline payment verification requires evidenceRef (receipt / transfer reference)",
      code: "evidence_ref_required",
    });
    return;
  }

  const [updated] = await db.update(transactionsTable).set({
    paymentStatus: "completed",
    description: `${tx.description ?? ""} | MANUAL_VERIFY: ${evidenceReason} | REF: ${evidenceRef}`.trim().slice(0, 2000),
    stripeVerifiedStatus: "manual_offline_evidence",
    stripeVerifiedAt: new Date(),
  }).where(and(eq(transactionsTable.id, id), eq(transactionsTable.paymentStatus, tx.paymentStatus)))
    .returning({ id: transactionsTable.id });
  if (!updated) {
    res.status(409).json({ error: "Payment status changed. Refresh before continuing." });
    return;
  }

  await log(req.userId!, "verify_payment_offline", "transaction", id,
    `Offline-verified tx #${id} with evidence ref ${evidenceRef}`);
  await logAdminAction(req, {
    actionType: "payment_verify_offline",
    actionCategory: "fintech",
    description: `Offline verification for tx #${id}`,
    targetType: "transaction",
    targetId: id,
    beforeState: before,
    afterState: { paymentStatus: "completed", evidenceRef },
    metadata: { evidenceReason, evidenceRef },
    riskLevel: "critical",
  });
  res.json({
    ok: true,
    method: "offline_evidence",
    paymentStatus: "completed",
  });
});

router.post("/admin/payments/:id/refund", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(routeParam(req.params.id));
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (!Number.isSafeInteger(id) || id < 1 || !reason || reason.length > 500) {
    res.status(400).json({error: "Provide a valid payment ID and refund reference (1–500 characters)"});
    return;
  }
  const mfaErr = await requireAdminMfaIfEnrolled(req.userId!, req.body?.mfaCode ?? req.get("x-admin-mfa-code"), { failClosed: true });
  if (mfaErr) { res.status(403).json({error: mfaErr, code: "mfa_required"}); return; }

  // Record a completed external refund only. Lock before checking provider
  // and status so a concurrent request cannot repeat the side effects.
  const result = await db.transaction(async store => {
    const [tx] = await store.select().from(transactionsTable)
      .where(eq(transactionsTable.id, id)).for("update");
    if (!tx) return {error: "Transaction not found", status: 404} as const;
    if (transactionLooksLikeStripe(tx)) return {error: "Use Stripe transaction refunds", status: 409} as const;
    if (tx.paymentStatus !== "completed" || !(Number(tx.amount) > 0)) {
      return {error: "Only completed positive payments can be refunded", status: 409} as const;
    }
    await store.update(transactionsTable).set({
      paymentStatus: "refunded",
      description: `${tx.description ?? ""} | OFFLINE REFUND: ${reason}`.trim(),
    }).where(eq(transactionsTable.id, id));

    // If this transaction was for a boost, only deactivate the listing's boost flag if
    // there is no other active (paid + unexpired) boost on the same listing.
    if (tx.type === "boost" && tx.listingId) {
      const otherActive = await store
        .select({ id: boostsTable.id })
        .from(boostsTable)
        .where(and(
          eq(boostsTable.listingId, tx.listingId),
          eq(boostsTable.paymentStatus, "completed"),
          sql`${boostsTable.expiresAt} > NOW()`,
        ))
        .limit(1);
      if (otherActive.length === 0) {
        await store.update(listingsTable).set({ isBoosted: false, boostExpiresAt: null }).where(eq(listingsTable.id, tx.listingId));
      }
    }

    await store.insert(notificationsTable).values({
      userId: tx.userId, actorId: req.userId!, type: "payment_refunded",
      listingId: tx.listingId ?? null,
    });
    await store.insert(adminLogsTable).values({
      adminId: req.userId!, action: "refund_payment", targetType: "transaction", targetId: id,
      details: `Recorded offline refund #${id} (${tx.currency} ${tx.amount}) — ${reason}`,
    });
    return {ok: true} as const;
  });
  if ("error" in result) { res.status(result.status!).json({error: result.error}); return; }
  void import("../lib/referralCommissions")
    .then(({ reverseReferralCommissionForTransaction }) =>
      reverseReferralCommissionForTransaction(id),
    )
    .catch((err) => req.log?.error?.({ err }, "referral reverse on admin refund failed"));
  res.json({ ok: true });
});

// ─── Admin Audit Trail (super-admin only) ────────────────────────────────────

router.get("/admin/users/:id/admin-audit", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const [target] = await db.select({ id: usersTable.id, name: usersTable.name, isAdmin: usersTable.isAdmin, isSuperAdmin: usersTable.isSuperAdmin, role: usersTable.role })
    .from(usersTable).where(eq(usersTable.id, id));
  if (!target || (!target.isAdmin && !target.isSuperAdmin)) {
    res.status(404).json({ error: "Admin not found" }); return;
  }

  const auditLogs = await db.select()
    .from(adminLogsTable)
    .where(eq(adminLogsTable.adminId, id))
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(200);

  const buyerUser = alias(usersTable, "buyer_user");
  const sellerUser = alias(usersTable, "seller_user");

  const msgRows = await db.select({
    id: messagesTable.id,
    conversationId: messagesTable.conversationId,
    content: messagesTable.content,
    messageType: messagesTable.messageType,
    createdAt: messagesTable.createdAt,
    convBuyerId: conversationsTable.buyerId,
    convSellerId: conversationsTable.sellerId,
    buyerName: buyerUser.name,
    sellerName: sellerUser.name,
    listingTitle: listingsTable.title,
  })
  .from(messagesTable)
  .innerJoin(conversationsTable, eq(messagesTable.conversationId, conversationsTable.id))
  .leftJoin(buyerUser, eq(conversationsTable.buyerId, buyerUser.id))
  .leftJoin(sellerUser, eq(conversationsTable.sellerId, sellerUser.id))
  .leftJoin(listingsTable, eq(conversationsTable.listingId, listingsTable.id))
  .where(eq(messagesTable.senderId, id))
  .orderBy(desc(messagesTable.createdAt))
  .limit(100);

  const sentMessages = msgRows.map(r => {
    const recipientName = r.convBuyerId === id ? (r.sellerName ?? "Unknown") : (r.buyerName ?? "Unknown");
    const recipientId = r.convBuyerId === id ? r.convSellerId : r.convBuyerId;
    return {
      id: r.id,
      conversationId: r.conversationId,
      content: r.content,
      messageType: r.messageType,
      createdAt: r.createdAt?.toISOString() ?? null,
      recipientName,
      recipientId,
      listingTitle: r.listingTitle ?? "—",
    };
  });

  res.json({
    adminId: `ADM-${String(id).padStart(4, "0")}`,
    name: target.name,
    role: target.role,
    auditLogs: auditLogs.map(l => ({ ...l, createdAt: l.createdAt.toISOString() })),
    sentMessages,
    stats: { totalActions: auditLogs.length, totalMessages: sentMessages.length },
  });
});

// ─── Scope Options (for admin creation UI) ────────────────────────────────────

router.get("/admin/scope-options", requireSuperAdmin, (_req, res): void => {
  res.json(
    Object.entries(SCOPE_OPTIONS).map(([country, data]) => ({
      country,
      departments: data.departments,
      citiesByDept: data.citiesByDept,
    }))
  );
});

// ─── Current admin's role/permissions ────────────────────────────────────────

// ─── GET /admin/analytics/views — Super Admin view analytics ─────────────────
router.get("/admin/analytics/views", requireSuperAdmin, async (req, res): Promise<void> => {
  try {
    // Top 20 listings by total viewCount
    const topListings = await db
      .select({
        id: listingsTable.id,
        title: listingsTable.title,
        viewCount: listingsTable.viewCount,
        country: listingsTable.country,
        isBoosted: listingsTable.isBoosted,
      })
      .from(listingsTable)
      .orderBy(desc(listingsTable.viewCount))
      .limit(20);

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Views by country — last 7 days from the deduplicated event log
    const byCountry = await db
      .select({ country: listingViewsTable.country, views: count() })
      .from(listingViewsTable)
      .where(gte(listingViewsTable.viewedAt, sevenDaysAgo))
      .groupBy(listingViewsTable.country)
      .orderBy(desc(count()))
      .limit(20);

    // Views by UTC hour — last 24 h (for peak-time heatmap)
    const byHourResult = await db.execute(sql`
      SELECT
        DATE_TRUNC('hour', viewed_at AT TIME ZONE 'UTC') AS hour,
        COUNT(*)::int AS views
      FROM listing_views
      WHERE viewed_at >= ${oneDayAgo.toISOString()}
      GROUP BY hour
      ORDER BY hour ASC
    `);

    // Suspicious IPs: >15 events in 24 h across any listings
    const suspiciousResult = await db.execute(sql`
      SELECT
        ip_hash,
        COUNT(*)::int            AS total_views,
        COUNT(DISTINCT listing_id)::int AS unique_listings,
        MAX(viewed_at)           AS last_seen
      FROM listing_views
      WHERE viewed_at >= ${oneDayAgo.toISOString()}
      GROUP BY ip_hash
      HAVING COUNT(*) > 15
      ORDER BY total_views DESC
      LIMIT 20
    `);

    res.json({
      topListings,
      byCountry,
      byHour: (byHourResult as any).rows ?? [],
      suspiciousIps: (suspiciousResult as any).rows ?? [],
    });
  } catch (err) {
    req.log.error({ err }, "GET /admin/analytics/views error");
    res.status(500).json({ error: "Failed to load view analytics" });
  }
});

router.get("/admin/me", requireRole("support"), async (req, res): Promise<void> => {
  const role = getRole(req.user);
  const admin = req.user!;
  const parsedCountries = parseAdminCountries(admin);
  res.json({
    id: req.userId,
    name: admin.name,
    email: admin.email,
    role,
    scopeLevel: getScopeLevel(admin),
    scopeCountry: admin.adminScopeCountry ?? null,
    scopeCountries: parsedCountries.length > 0 ? parsedCountries : null,
    scopeDepartment: admin.adminScopeDepartment ?? null,
    scopeCity: admin.adminScopeCity ?? null,
    permissions: adminPermissions(role, hasFinanceAdminAccess(admin)),
  });
});

// ── Chargebacks ──────────────────────────────────────────────────────────────
router.get("/admin/chargebacks", requireSuperAdmin, async (req, res): Promise<void> => {
  const rows = await db.execute(sql`
    SELECT cb.*,
           u.name        AS user_name,
           u.email       AS user_email,
           u.phone       AS user_phone,
           u.is_banned   AS user_is_banned,
           u.is_restricted AS user_is_restricted
    FROM chargebacks cb
    LEFT JOIN users u ON u.id = cb.user_id
    ORDER BY cb.created_at DESC
    LIMIT 300
  `);
  res.json(rows.rows);
});

router.post("/admin/chargebacks/:id/resolve", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = parseInt(routeParam(req.params.id), 10);
  const { notes, restoreWallet, unrestrictUser, banUser } = req.body as {
    notes?: string; restoreWallet?: boolean; unrestrictUser?: boolean; banUser?: boolean;
  };

  const rows = await db.execute(sql`SELECT * FROM chargebacks WHERE id = ${id} LIMIT 1`);
  const cb = (rows.rows as any[])[0];
  if (!cb) { res.status(404).json({ error: "Chargeback not found" }); return; }
  if (cb.status === "admin_resolved") { res.status(400).json({ error: "Already resolved" }); return; }
  const banReason = banUser ? parseAccountModerationReason(notes) : null;
  if (banUser && !banReason) { res.status(400).json({ error: "A clear explanation is required to block an account" }); return; }
  if (banUser && cb.user_id) {
    const [target] = await db.select().from(usersTable).where(eq(usersTable.id, cb.user_id));
    if (!target || target.isSuperAdmin || target.id === req.userId || isMessageSystemAccount(target)) { res.status(403).json({ error: "Cannot block this account" }); return; }
  }

  if (restoreWallet && cb.wallet_deducted && cb.user_id) {
    await db.execute(sql`
      UPDATE promo_wallets SET balance_usd = balance_usd + ${cb.amount_usd}, updated_at = NOW()
      WHERE user_id = ${cb.user_id}
    `);
    await db.insert(walletTransactionsTable).values({
      userId: cb.user_id,
      type: "chargeback_reversal",
      amountUsd: cb.amount_usd,
      paymentRef: cb.stripe_dispute_id ?? `cb_${id}`,
      status: "completed",
      note: `Admin rezoud chajbak #${id} — wallet retounen`,
    });
  }

  if (unrestrictUser && cb.user_id) {
    await db.execute(sql`UPDATE users SET is_restricted = false WHERE id = ${cb.user_id}`);
  }

  if (banUser && cb.user_id) {
    await db.update(usersTable).set({ isBanned: true, isFlagged: false, flagReason: banReason, tokenInvalidatedAt: new Date() }).where(eq(usersTable.id, cb.user_id));
    await db.insert(notificationsTable).values({ userId: cb.user_id, actorId: req.userId!, type: "system_alert", message: `Your account was blocked by an administrator. Reason: ${banReason}. Contact Flexa support if you need help.` });
  }

  await db.execute(sql`
    UPDATE chargebacks
    SET status = 'admin_resolved',
        notes = ${notes ?? null},
        resolved_at = NOW(),
        resolved_by = ${req.userId!}
    WHERE id = ${id}
  `);

  await log(req.userId!, "resolve_chargeback", "chargeback", id,
    `Resolved chargeback #${id}${restoreWallet ? " — wallet restored" : ""}${unrestrictUser ? " — user unrestricted" : ""}${banUser ? " — user BANNED" : ""}${notes ? ` | ${notes}` : ""}`
  );
  res.json({ ok: true });
});

// ══ Orders Overview (all admins, scoped by country) ══════════════════════
router.get("/admin/orders-overview", requireAdmin, async (req, res): Promise<void> => {
  const { status, search, limit: limitStr = "100", offset: offsetStr = "0" } = req.query as Record<string, string>;
  const lim = Math.max(1, Math.min(parseInt(limitStr) || 100, 200));
  const off = Math.max(0, parseInt(offsetStr) || 0);
  const admin = req.user!;

  let whereClause = sql`t.type = 'purchase'`;

  const selectedCountry = typeof req.query.country === "string" ? req.query.country.trim() : "";
  if (selectedCountry) whereClause = sql`${whereClause} AND t.listing_country = ${selectedCountry}`;
  // Scope orders to the persisted listing's market location; do not infer
  // authorization from the staff member's personal profile or shipping address.
  whereClause = sql`${whereClause} AND ${operationalScopeWhere(admin, sql`t.listing_country`, sql`l.city`)}`;

  if (status && status !== "all") {
    whereClause = sql`${whereClause} AND t.order_status = ${status}`;
  }
  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    whereClause = sql`${whereClause} AND (
      CONCAT('BZH-', LPAD(t.id::text, 6, '0')) ILIKE ${q}
      OR b.name ILIKE ${q}
      OR l.title ILIKE ${q}
    )`;
  }

  const rows = await db.execute(sql`
    SELECT
      t.id, t.order_status, t.amount, t.payment_method, t.listing_country,
      t.driver_name, t.driver_phone, t.delivery_description, t.delivery_type,
      t.shipping_city, t.shipping_region, t.created_at, t.shipped_at,
      t.auto_release_at, t.escrow_released,
      b.id   AS buyer_id,   b.name AS buyer_name,   b.phone AS buyer_phone, b.avatar AS buyer_avatar,
      s.id   AS seller_id,  s.name AS seller_name, s.avatar AS seller_avatar,
      l.title AS listing_title, l.id AS listing_id, t.currency,
      d.id   AS delivery_id, d.status AS delivery_status,
      d.verification_code,
      du.name AS driver_user_name, du.phone AS driver_user_phone, du.avatar AS driver_user_avatar
    FROM transactions t
    LEFT JOIN users b  ON b.id  = t.user_id
    LEFT JOIN users s  ON s.id  = t.seller_user_id
    LEFT JOIN listings l ON l.id = t.listing_id
    LEFT JOIN LATERAL (
      SELECT id, status, verification_code, driver_user_id
      FROM deliveries
      WHERE transaction_id = t.id
      ORDER BY id DESC
      LIMIT 1
    ) d ON true
    LEFT JOIN users du ON du.id = d.driver_user_id
    WHERE ${whereClause}
    ORDER BY t.id DESC
    LIMIT ${lim} OFFSET ${off}
  `);

  const products = await listingPreviews(rows.rows.map((r) => Number(r.listing_id)));
  res.json(rows.rows.map(r => ({
    id: r.id,
    orderRef: `BZH-${String(r.id).padStart(6, "0")}`,
    orderStatus: r.order_status,
    amount: r.amount,
    paymentMethod: r.payment_method,
    listingCountry: r.listing_country,
    driverName: r.driver_name,
    driverPhone: r.driver_phone,
    deliveryDescription: r.delivery_description,
    deliveryType: r.delivery_type,
    shippingCity: r.shipping_city,
    shippingRegion: r.shipping_region,
    createdAt: r.created_at,
    shippedAt: r.shipped_at,
    autoReleaseAt: r.auto_release_at,
    escrowReleased: r.escrow_released,
    buyer:  r.buyer_id  ? { id: r.buyer_id,  name: r.buyer_name,  phone: r.buyer_phone, avatar: r.buyer_avatar }  : null,
    seller: r.seller_id ? { id: r.seller_id, name: r.seller_name, avatar: r.seller_avatar } : null,
    listingTitle: r.listing_title,
    listingId: r.listing_id,
    listingImage: products.get(Number(r.listing_id))?.thumbnail ?? null,
    currency: r.currency,
    delivery: r.delivery_id ? {
      id:               r.delivery_id,
      status:           r.delivery_status,
      verificationCode: getRole(admin) === "superadmin" ? r.verification_code : undefined,
      driverUserName:   r.driver_user_name,
      driverUserAvatar: r.driver_user_avatar,
      driverUserPhone:  r.driver_user_phone,
    } : null,
  })));
});

// ── Super Admin: Cancel any order ─────────────────────────────────────────
router.post("/admin/orders/:id/cancel", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(routeParam(req.params.id));
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({error: "Invalid order"}); return;
  }
  const outcome = await db.transaction(async store => {
    const [order] = await store.select().from(transactionsTable)
      .where(and(eq(transactionsTable.id, id), eq(transactionsTable.type, "purchase"))).for("update");
    if (!order) return 404;
    if (["cancelled", "completed", "return_refunded", "delivered"].includes(order.orderStatus)) return 409;
    const deliveries = await store.execute(sql`SELECT status FROM deliveries WHERE transaction_id = ${id} FOR UPDATE`);
    if (deliveries.rows.some(row => ["completed", "delivered"].includes(String(row.status)))) return 409;
    await store.update(transactionsTable).set({orderStatus: "cancelled"}).where(eq(transactionsTable.id, id));
    await store.execute(sql`
      UPDATE deliveries SET status = 'cancelled', updated_at = NOW()
      WHERE transaction_id = ${id} AND status NOT IN ('completed', 'delivered', 'cancelled')
    `);
    if (order.userId) {
      await store.insert(notificationsTable).values({
        userId: order.userId, actorId: req.userId!, type: "order_update", isRead: false,
        message: `Kòmand ou a BZH-${String(id).padStart(6, "0")} te anile pa admin. Kontakte sipò si ou gen kesyon.`,
      });
    }
    await store.insert(adminLogsTable).values({
      adminId: req.userId!, action: "cancel_order", targetType: "transaction", targetId: id,
      details: `Super admin anile kòmand #${id}`,
    });
    return 200;
  });
  if (outcome !== 200) {
    res.status(outcome).json({error: outcome === 404 ? "Kòmand lan pa jwenn" : "Kòmand lan deja fini"});
    return;
  }
  res.json({ ok: true });
});

// ─── Platform Fees — super admin configurable revenue rates ──────────────────

const FEE_KEYS = new Set([
  "transfer_fee_pct",
  "recharge_fee_pct",
  "music_platform_fee_pct",
  "delivery_platform_fee_pct",
  "sub_price_standard",
  "sub_price_premium",
  "sub_price_vip",
  "artist_plan_price_usd",
]);

const FEE_DEFAULTS: Record<string, number> = {
  transfer_fee_pct:         0.05,
  recharge_fee_pct:         0.02,
  music_platform_fee_pct:   0.20,
  delivery_platform_fee_pct:0.20,
  sub_price_standard:       15,
  sub_price_premium:        30,
  sub_price_vip:            50,
  artist_plan_price_usd:    50,
};

router.get("/admin/platform-fees", requireSuperAdmin, async (_req, res): Promise<void> => {
  const keyList = Array.from(FEE_KEYS);
  const rows = await db.select({ key: platformSettingsTable.key, value: platformSettingsTable.value })
    .from(platformSettingsTable)
    .where(inArray(platformSettingsTable.key, keyList));
  const m = new Map(rows.map(r => [r.key, r.value]));
  const out: Record<string, number> = {};
  for (const key of keyList) {
    const raw = m.get(key);
    const parsed = raw !== undefined ? parseFloat(raw) : NaN;
    out[key] = Number.isFinite(parsed) ? parsed : FEE_DEFAULTS[key] ?? 0;
  }
  res.json(out);
});

router.put("/admin/platform-fees", requireSuperAdmin, async (req: any, res): Promise<void> => {
  const { key, value } = req.body as { key: string; value: number };
  if (!FEE_KEYS.has(key)) { res.status(400).json({ error: "Kle envalid" }); return; }
  if (!Number.isFinite(value) || value < 0) { res.status(400).json({ error: "Valè envalid" }); return; }
  const PCT_KEYS = new Set(["transfer_fee_pct","recharge_fee_pct","music_platform_fee_pct","delivery_platform_fee_pct"]);
  if (PCT_KEYS.has(key) && value > 0.99) { res.status(400).json({ error: "Posantaj dwe ant 0% ak 99%" }); return; }
  if (!PCT_KEYS.has(key) && value > 9999) { res.status(400).json({ error: "Pri trò wo" }); return; }
  await db.execute(sql`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (${key}, ${String(value)}, NOW())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `);
  await log(req.userId, "update_platform_fee", "platform_settings", undefined, `${key} → ${value}`);
  res.json({ ok: true, key, value });
});

// ─── GET /api/admin/broadcast-recipients ─────────────────────────────────────
// ─── SMS Broadcast ────────────────────────────────────────────────────────────
import { sendSms, sendSmsBatch, isTwilioConfigured } from "../lib/sms";

// GET /api/admin/broadcast-sms-recipients — users with valid phone, optionally filtered by country
router.get("/admin/broadcast-sms-recipients", requireSuperAdmin, async (req, res): Promise<void> => {
  const country = (req.query.country as string) || "";
  const conditions: any[] = [
    sql`${usersTable.phone} IS NOT NULL`,
    sql`${usersTable.phone} != ''`,
    eq(usersTable.isBanned, false),
  ];
  if (country) conditions.push(eq(usersTable.country, country));

  const users = await db
    .select({ id: usersTable.id, name: usersTable.name, phone: usersTable.phone, country: usersTable.country })
    .from(usersTable)
    .where(and(...conditions))
    .orderBy(usersTable.name);

  res.json({ users, total: users.length, twilioConfigured: isTwilioConfigured() });
});

// POST /api/admin/broadcast-sms — send SMS to selected recipients or a test number
router.post("/admin/broadcast-sms", requireSuperAdmin, async (req, res): Promise<void> => {
  const { message, testPhone, recipientIds } = req.body as {
    message?: string;
    testPhone?: string;
    recipientIds?: number[];
  };

  if (!message?.trim()) { res.status(400).json({ error: "Mesaj SMS obligatwa" }); return; }
  if (message.trim().length > 1600) { res.status(400).json({ error: "Mesaj twò long (maks 1600 karaktè)" }); return; }

  if (!isTwilioConfigured()) {
    res.status(503).json({ error: "Twilio pa konfigiré — ajoute TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER" });
    return;
  }

  // ── Test mode ──
  if (testPhone?.trim()) {
    const { ok, error } = await sendSms(testPhone.trim(), message.trim());
    if (!ok) {
      res.status(500).json({ error: error ?? "SMS pa voye — verifye konfigirasyon Twilio" });
      return;
    }
    res.json({ ok: true, mode: "test", sent: 1 });
    return;
  }

  // ── Broadcast mode ──
  const whereClause = and(
    sql`${usersTable.phone} IS NOT NULL`,
    sql`${usersTable.phone} != ''`,
    eq(usersTable.isBanned, false),
    ...(Array.isArray(recipientIds) && recipientIds.length > 0
      ? [sql`${usersTable.id} = ANY(ARRAY[${sql.join(recipientIds.map(id => sql`${id}`), sql`, `)}]::int[])`]
      : []),
  );

  const users = await db
    .select({ phone: usersTable.phone, name: usersTable.name })
    .from(usersTable)
    .where(whereClause);

  const recipients = users
    .filter(u => u.phone && u.phone.trim().length > 5)
    .map(u => ({ phone: u.phone!, name: u.name }));

  if (recipients.length === 0) {
    res.status(400).json({ error: "Pa gen itilizatè ak nimewo telefòn" });
    return;
  }

  const { sent, failed, firstError } = await sendSmsBatch(recipients, message.trim());

  await db.insert(adminLogsTable).values({
    adminId: req.userId!,
    action: "broadcast_sms",
    targetId: null,
    note: `recipients=${recipients.length} | sent=${sent} | failed=${failed}${firstError ? ` | err=${firstError.slice(0, 120)}` : ""}`,
  } as any).catch(() => {});

  res.json({ ok: true, mode: "broadcast", total: recipients.length, sent, failed, firstError });
});

// Super-admin only. Returns all non-banned users with a valid email address.
router.get("/admin/broadcast-recipients", requireSuperAdmin, async (req, res): Promise<void> => {
  const users = await db
    .select({
      id:      usersTable.id,
      name:    usersTable.name,
      email:   usersTable.email,
      country: usersTable.country,
    })
    .from(usersTable)
    .where(and(
      sql`${usersTable.email} IS NOT NULL`,
      sql`${usersTable.email} != ''`,
      eq(usersTable.isBanned, false),
    ))
    .orderBy(usersTable.name);

  const filtered = users.filter(u => u.email?.includes("@"));
  res.json({ users: filtered, total: filtered.length });
});

// ─── POST /api/admin/broadcast-email ─────────────────────────────────────────
// Super-admin only. Send a custom email to all users (or a single test address).
// Accepts optional recipientIds[] to restrict the send to a subset of users.
router.post("/admin/broadcast-email", requireSuperAdmin, async (req, res): Promise<void> => {
  const { subject, htmlBody, testEmail, recipientIds } = req.body as {
    subject?: string;
    htmlBody?: string;
    testEmail?: string;
    recipientIds?: number[];
  };

  if (!subject?.trim()) { res.status(400).json({ error: "subject obligatwa" }); return; }
  if (!htmlBody?.trim()) { res.status(400).json({ error: "kò mesaj obligatwa" }); return; }

  // Wrap admin HTML in the branded Flexa Market email shell
  const branded = broadcastEmail({ subject, contentHtml: htmlBody });

  // ── Test mode: send to one address only ──
  if (testEmail?.trim()) {
    const ok = await sendEmail({ to: testEmail.trim(), subject: `[TEST] ${branded.subject}`, text: branded.text, html: branded.html });
    if (!ok) { res.status(500).json({ error: "Email pa voye — verifye konfigirasyon Resend" }); return; }
    res.json({ ok: true, mode: "test", sent: 1 });
    return;
  }

  // ── Broadcast mode: send to selected (or all) users with valid emails ──
  const whereClause = and(
    sql`${usersTable.email} IS NOT NULL`,
    sql`${usersTable.email} != ''`,
    eq(usersTable.isBanned, false),
    ...(Array.isArray(recipientIds) && recipientIds.length > 0
      ? [sql`${usersTable.id} = ANY(ARRAY[${sql.join(recipientIds.map(id => sql`${id}`), sql`, `)}]::int[])`]
      : []),
  );

  const users = await db
    .select({ email: usersTable.email, name: usersTable.name })
    .from(usersTable)
    .where(whereClause);

  const recipients = users
    .filter(u => u.email && u.email.includes("@"))
    .map(u => ({ email: u.email!, name: u.name ?? undefined }));

  if (recipients.length === 0) {
    res.status(400).json({ error: "Pa gen itilizatè ak email" });
    return;
  }

  const sent = await sendEmailBatch(recipients, branded.subject, branded.text, branded.html);

  await db.insert(adminLogsTable).values({
    adminId: req.userId!,
    action: "broadcast_email",
    targetId: null,
    note: `subject="${subject}" | recipients=${recipients.length} | sent=${sent}`,
  } as any).catch(() => {});

  res.json({ ok: true, mode: "broadcast", total: recipients.length, sent });
});

// ─── Super Admin: Flexa AI Product Verification policy ───────────────────────

router.get("/admin/product-verification-policy", requireSuperAdmin, async (_req, res): Promise<void> => {
  const { getProductVerificationPolicy, MANDATORY_BLOCKS, DEFAULT_PRODUCT_VERIFICATION_POLICY } = await import(
    "../lib/productVerificationPolicy"
  );
  const policy = await getProductVerificationPolicy();
  res.json({
    policy,
    defaults: DEFAULT_PRODUCT_VERIFICATION_POLICY,
    mandatoryBlocks: MANDATORY_BLOCKS,
    modes: [
      { id: "monitoring_only", label: "Monitoring Only" },
      { id: "balanced", label: "Balanced Enforcement" },
      { id: "strict", label: "Strict Enforcement" },
    ],
    intendedProductionMode: "balanced",
  });
});

router.put("/admin/product-verification-policy", requireSuperAdmin, async (req, res): Promise<void> => {
  const { saveProductVerificationPolicy, MANDATORY_BLOCKS } = await import("../lib/productVerificationPolicy");
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const mode = body.mode;
  if (mode != null && !["monitoring_only", "balanced", "strict"].includes(String(mode))) {
    res.status(400).json({ error: "mode must be monitoring_only, balanced, or strict" });
    return;
  }
  const partial: Record<string, unknown> = {};
  if (mode != null) partial.mode = mode;
  for (const key of [
    "substantialMismatchConfidence",
    "prohibitedAiConfidence",
    "fallbackAllowLowRisk",
    "fallbackQueueForLaterAnalysis",
    "alwaysReviewCategorySlugs",
    "softReviewCategorySlugs",
    "dailyAiBudget",
    "monthlyAiBudget",
    "falsePositiveMonitoring",
  ] as const) {
    if (body[key] !== undefined) partial[key] = body[key];
  }
  const policy = await saveProductVerificationPolicy(partial as any);
  await log(req.userId!, "product_verification_policy", "settings", undefined, `Updated product verification policy mode=${policy.mode}`);
  res.json({ policy, mandatoryBlocks: MANDATORY_BLOCKS });
});

// ─── Bulk moderation ─────────────────────────────────────────────────────────

router.post("/admin/moderation/bulk", requireRole("moderator"), async (req, res): Promise<void> => {
  const body = (req.body ?? {}) as { action?: string; ids?: unknown; reason?: string };
  const action = String(body.action ?? "").trim().toLowerCase();
  if (!["approve", "reject", "suspend"].includes(action)) {
    res.status(400).json({ error: "action must be approve | reject | suspend" });
    return;
  }
  const ids = Array.isArray(body.ids)
    ? body.ids.map((x) => parseInt(String(x), 10)).filter((n) => Number.isFinite(n) && n > 0)
    : [];
  const uniqueIds = [...new Set(ids)].slice(0, 100);
  if (!uniqueIds.length) {
    res.status(400).json({ error: "Provide up to 100 listing ids" });
    return;
  }
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  if ((action === "reject" || action === "suspend") && reason.length < 3) {
    res.status(400).json({ error: "Reason required for reject/suspend" });
    return;
  }

  const results: Array<{ id: number; ok: boolean; error?: string }> = [];
  for (const id of uniqueIds) {
    try {
      const [listing] = await db.select().from(listingsTable).where(eq(listingsTable.id, id));
      if (!listing) {
        results.push({ id, ok: false, error: "not_found" });
        continue;
      }
      if (!req.user!.isSuperAdmin) {
        const countries = getAdminCountryList(req.user!);
        if (countries.length > 0 && listing.country && !countries.includes(listing.country)) {
          results.push({ id, ok: false, error: "out_of_scope" });
          continue;
        }
      }
      if (action === "approve") {
        const videoOnly = await videoOnlyApproval(listing);
        await db.update(listingsTable).set({
          moderationStatus: "approved",
          lifecycleStatus: "published",
          moderationReason: null,
          moderationSource: "admin",
          autoApproveAt: null,
          moderatedAt: new Date(),
          moderatedBy: req.userId!,
          ...(videoOnly ? { ...videoOnly, eligibilityClass: "allowed", rejectionCode: null } : {}),
        } as any).where(eq(listingsTable.id, id));
        await log(req.userId!, "moderation_bulk_approve", "listing", id, listing.title);
      } else if (action === "reject") {
        await db.update(listingsTable).set({
          moderationStatus: "rejected",
          moderationReason: reason,
          moderationSource: "admin",
          autoApproveAt: null,
          status: "removed",
          lifecycleStatus: "rejected",
          moderatedAt: new Date(),
          moderatedBy: req.userId!,
        } as any).where(eq(listingsTable.id, id));
        if (listing.boostVideoUrl) {
          const { stopVideoPromotion } = await import("../lib/videoProfile");
          await stopVideoPromotion(id).catch(() => undefined);
        }
        await log(req.userId!, "moderation_bulk_reject", "listing", id, reason);
      } else {
        await db.update(listingsTable).set({
          moderationStatus: listing.moderationStatus === "approved" ? "pending" : listing.moderationStatus,
          status: "unavailable",
          moderationReason: reason,
          moderationSource: "admin",
          autoApproveAt: null,
          moderatedAt: new Date(),
          moderatedBy: req.userId!,
        } as any).where(eq(listingsTable.id, id));
        await log(req.userId!, "moderation_bulk_suspend", "listing", id, reason);
      }
      if ((action==="approve"&&listing.moderationStatus!=="approved") || (action==="reject"&&listing.moderationStatus!=="rejected")){
        await notifySellerListingModeration({sellerId:listing.sellerId,listingId:id,listingTitle:listing.title,
          event:action==="approve"?"approved":"rejected", actorId:req.userId!,reason:action==="reject"?reason:null});
      }
      results.push({ id, ok: true });
    } catch (e: any) {
      results.push({ id, ok: false, error: e?.message || "failed" });
    }
  }

  const okCount = results.filter((r) => r.ok).length;
  await logAdminAction(req, {
    actionType: "moderation_bulk",
    actionCategory: "moderation",
    description: `Bulk ${action}: ${okCount}/${uniqueIds.length}`,
    targetType: "listing",
    riskLevel: "high",
  });
  res.json({ action, total: uniqueIds.length, ok: okCount, results });
});

// ─── Finance reconciliation + CSV export ─────────────────────────────────────

router.get("/admin/finance/reconciliation", requireFinanceAdmin, async (req, res): Promise<void> => {
  const days = Math.min(90, Math.max(1, parseInt(String(req.query.days ?? "30"), 10) || 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      currency: transactionsTable.currency,
      count: count(),
      amountSum: sql<number>`COALESCE(SUM(${transactionsTable.amount}), 0)`,
    })
    .from(transactionsTable)
    .where(gte(transactionsTable.createdAt, since))
    .groupBy(transactionsTable.paymentMethod, transactionsTable.paymentStatus, transactionsTable.currency);

  const [pendingPayouts] = await db
    .select({ count: count() })
    .from(transactionsTable)
    .where(and(
      eq(transactionsTable.paymentStatus, "completed"),
      sql`COALESCE(${transactionsTable.escrowReleased}, false) = false`,
      gte(transactionsTable.createdAt, since),
    ))
    .catch(() => [{ count: 0 }]);

  const emergency = await getEmergencyFlags().catch(() => null);
  res.json({
    days,
    since: since.toISOString(),
    generatedAt: new Date().toISOString(),
    note: "Sums are native recorded currency — no FX conversion.",
    buckets: rows.map((r) => ({
      paymentMethod: r.paymentMethod,
      paymentStatus: r.paymentStatus,
      currency: r.currency,
      count: Number(r.count ?? 0),
      amountSum: Number(r.amountSum ?? 0),
    })),
    pendingEscrowReleases: Number(pendingPayouts?.count ?? 0),
    emergency,
  });
});

router.get("/admin/finance/export.csv", requireFinanceAdmin, async (req, res): Promise<void> => {
  const days = Math.min(90, Math.max(1, parseInt(String(req.query.days ?? "30"), 10) || 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const limit = Math.min(5000, Math.max(1, parseInt(String(req.query.limit ?? "2000"), 10) || 2000));
  const rows = await db
    .select({
      id: transactionsTable.id,
      createdAt: transactionsTable.createdAt,
      userId: transactionsTable.userId,
      listingId: transactionsTable.listingId,
      type: transactionsTable.type,
      amount: transactionsTable.amount,
      currency: transactionsTable.currency,
      paymentMethod: transactionsTable.paymentMethod,
      paymentStatus: transactionsTable.paymentStatus,
      orderStatus: transactionsTable.orderStatus,
      paymentRef: transactionsTable.paymentRef,
    })
    .from(transactionsTable)
    .where(gte(transactionsTable.createdAt, since))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(limit);

  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "id", "createdAt", "userId", "listingId", "type", "amount", "currency",
    "paymentMethod", "paymentStatus", "orderStatus", "paymentRef",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push([
      r.id,
      r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      r.userId,
      r.listingId,
      r.type,
      r.amount,
      r.currency,
      r.paymentMethod,
      r.paymentStatus,
      r.orderStatus,
      r.paymentRef,
    ].map(esc).join(","));
  }
  await log(req.userId!, "finance_csv_export", "transactions", undefined, `days=${days}; rows=${rows.length}`);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="flexa-finance-${days}d.csv"`);
  res.send(lines.join("\n"));
});

// ─── Delivery live ops snapshot ──────────────────────────────────────────────

router.get("/admin/delivery/live", requireAdmin, async (req, res): Promise<void> => {
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? "40"), 10) || 40));
  const activeStatuses = ["waiting", "driver_assigned", "accepted", "picked_up", "on_the_way", "in_transit", "arrived", "arriving", "buyer_absent"];
  const liveCountry = typeof req.query.country === "string" ? req.query.country.trim() : "";
  const assigned = operationalScopeWhere(req.user, deliveriesTable.country, deliveriesTable.deliveryCity);
  const scope = liveCountry && liveCountry !== "all" ? and(assigned, eq(deliveriesTable.country, liveCountry)) : assigned;
  const rows = await db
    .select({
      id: deliveriesTable.id,
      status: deliveriesTable.status,
      country: deliveriesTable.country,
      city: deliveriesTable.deliveryCity,
      buyerId: deliveriesTable.buyerId,
      driverId: deliveriesTable.driverId,
      driverUserId: deliveriesTable.driverUserId,
      sellerId: deliveriesTable.sellerId,
      listingId: deliveriesTable.listingId,
      transactionId: deliveriesTable.transactionId,
      totalAmount: deliveriesTable.totalAmount,
      currency: deliveriesTable.currency,
      acceptedAt: deliveriesTable.acceptedAt,
      pickedUpAt: deliveriesTable.pickedUpAt,
      updatedAt: deliveriesTable.updatedAt,
      pickupPhotoUrl: deliveriesTable.pickupPhotoUrl,
      dropoffPhotoUrl: deliveriesTable.dropoffPhotoUrl,
    })
    .from(deliveriesTable)
    .where(and(scope, inArray(deliveriesTable.status, activeStatuses)))
    .orderBy(desc(deliveriesTable.updatedAt))
    .limit(limit)
    .catch(() => []);

  const [waiting] = await db
    .select({ count: count() })
    .from(deliveriesTable)
    .where(and(scope, eq(deliveriesTable.status, "waiting")))
    .catch(() => [{ count: 0 }]);
  const [inProgress] = await db
    .select({ count: count() })
    .from(deliveriesTable)
    .where(and(scope, inArray(deliveriesTable.status, activeStatuses.filter(status => status !== "waiting"))))
    .catch(() => [{ count: 0 }]);

  res.json({
    generatedAt: new Date().toISOString(),
    counts: {
      waiting: Number(waiting?.count ?? 0),
      inProgress: Number(inProgress?.count ?? 0),
      shown: rows.length,
    },
    deliveries: await withForceReviewInfo(await withDeliveryPreviews(rows)),
  });
});

// ─── System health / Emergency / Global search / Staff notification feed ─────

router.get("/admin/system-health", requireRole("admin"), async (_req, res): Promise<void> => {
  const started = Date.now();
  let dbOk = false;
  let dbLatencyMs: number | null = null;
  try {
    const t0 = Date.now();
    await db.execute(sql`SELECT 1`);
    dbLatencyMs = Date.now() - t0;
    dbOk = true;
  } catch {
    dbOk = false;
  }

  const emergency = await getEmergencyFlags().catch(() => null);
  const [openReports] = await db
    .select({ count: count() })
    .from(reportsTable)
    .where(sql`${reportsTable.status} IS NULL OR ${reportsTable.status} NOT IN ('resolved', 'dismissed', 'closed')`)
    .catch(() => [{ count: 0 }]);
  const [pendingBoosts] = await db
    .select({ count: count() })
    .from(boostsTable)
    .where(eq(boostsTable.paymentStatus, "pending_review"))
    .catch(() => [{ count: 0 }]);
  const [openAppeals] = await db
    .select({ count: count() })
    .from(adminAppealsTable)
    .where(sql`${adminAppealsTable.status} = 'open' OR ${adminAppealsTable.status} = 'pending'`)
    .catch(() => [{ count: 0 }]);

  const stripeConfigured = Boolean(
    process.env.STRIPE_SECRET_KEY?.trim() || process.env.STRIPE_API_KEY?.trim(),
  );
  const checks = [
    { id: "database", label: "Postgres", ok: dbOk, latencyMs: dbLatencyMs },
    { id: "sockets", label: "Realtime sockets", ok: true, detail: `${getOnlinePresenceTotals().sockets} active` },
    { id: "stripe", label: "Stripe credentials", ok: stripeConfigured, detail: stripeConfigured ? "configured" : "missing" },
    { id: "twilio", label: "Twilio SMS", ok: isTwilioConfigured(), detail: isTwilioConfigured() ? "configured" : "missing" },
    { id: "gemini", label: "Gemini AI", ok: isGeminiConfigured(), detail: isGeminiConfigured() ? "configured" : "missing" },
  ];
  const criticalDown = !dbOk;
  const anyWarn = checks.some((c) => !c.ok);
  const presence = getOnlinePresenceTotals();
  res.json({
    status: criticalDown ? "critical" : anyWarn ? "degraded" : "ok",
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - started,
    onlineUsers: getOnlineUserCount() || presence.users,
    activeSockets: presence.sockets,
    queues: {
      openReports: Number(openReports?.count ?? 0),
      pendingBoosts: Number(pendingBoosts?.count ?? 0),
      openAppeals: Number(openAppeals?.count ?? 0),
    },
    emergency: emergency ?? null,
    checks,
  });
});

/** Read-only freeze status for any admin staff (banner / ops awareness). */
router.get("/admin/emergency/status", requireRole("admin"), async (_req, res): Promise<void> => {
  const flags = await getEmergencyFlags();
  res.json({
    freezeBoosts: flags.freezeBoosts,
    freezePayouts: flags.freezePayouts,
    freezeNewListings: flags.freezeNewListings,
    freezeLogins: flags.freezeLogins,
    maintenanceMessage: flags.maintenanceMessage,
    anyActive:
      flags.freezeBoosts ||
      flags.freezePayouts ||
      flags.freezeNewListings ||
      flags.freezeLogins,
  });
});

router.get("/admin/emergency", requireSuperAdmin, async (_req, res): Promise<void> => {
  const flags = await getEmergencyFlags({ bypassCache: true });
  res.json({ flags, keys: EMERGENCY_KEYS });
});

router.put("/admin/emergency", requireSuperAdmin, async (req, res): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const key = String(body.key ?? "") as EmergencyKey;
  if (!(EMERGENCY_KEYS as readonly string[]).includes(key)) {
    res.status(400).json({ error: "Invalid emergency key" });
    return;
  }
  const confirm = String(body.confirm ?? "").trim().toUpperCase();
  if (confirm !== "EMERGENCY") {
    res.status(400).json({ error: "Type confirm: EMERGENCY to apply kill-switch changes." });
    return;
  }
  let next: boolean | string;
  if (key === "emergency_maintenance_message") {
    next = String(body.value ?? "").slice(0, 500);
  } else if (!isBoolEmergencyKey(key)) {
    res.status(400).json({ error: "Invalid boolean emergency key" });
    return;
  } else {
    next = body.value === true || body.value === "true" || body.value === 1 || body.value === "1";
  }
  const flags = await setEmergencyFlag(key, next);
  await log(
    req.userId!,
    "emergency_control",
    "platform_settings",
    undefined,
    `${key}=${typeof next === "boolean" ? (next ? "true" : "false") : String(next).slice(0, 80)}`,
  );
  await logAdminAction(req, {
    actionType: "emergency_control",
    actionCategory: "security",
    description: `Emergency control updated: ${key}`,
    targetType: "platform_settings",
    riskLevel: "critical",
  });
  res.json({ ok: true, flags });
});

router.get("/admin/global-search", requireRole("moderator"), async (req, res): Promise<void> => {
  const q = normalizeGlobalSearchQuery(String(req.query.q ?? ""));
  if (q.length < 2) {
    res.status(400).json({ error: "Query must be at least 2 characters", results: [] });
    return;
  }
  const pattern = globalSearchIlikePattern(q);
  const idQuery = looksLikeIdQuery(q) ? parseInt(q, 10) : null;
  const limit = 8;
  const admin = req.user!;
  const buckets = adminSearchBuckets(getRole(admin));
  const userScope = getUserScopeConditions(admin);
  const listingScope = getListingScopeConditions(admin);
  const phoneDigits = q.replace(/\D/g, "");

  const [users, listings, orders, deliveries, reports] = await Promise.all([
    buckets.users ? db
      .select({
        id: usersTable.id,
        name: usersTable.name,
        email: usersTable.email,
        phone: usersTable.phone,
        country: usersTable.country,
        isBanned: usersTable.isBanned,
      })
      .from(usersTable)
      .where(and(...userScope,
        idQuery != null
          ? eq(usersTable.id, idQuery)
          : or(
              ilike(usersTable.name, pattern),
              ilike(usersTable.email, pattern),
              ...(phoneDigits.length >= 3 ? [sql`regexp_replace(coalesce(${usersTable.phone}, ''), '[^0-9]', '', 'g') LIKE ${`%${phoneDigits}%`}`] : []),
            ),
      ))
      .limit(limit) : Promise.resolve([]),
    buckets.listings ? db
      .select({
        id: listingsTable.id,
        title: listingsTable.title,
        status: listingsTable.status,
        country: listingsTable.country,
        sellerId: listingsTable.sellerId,
      })
      .from(listingsTable)
      .where(and(...listingScope,
        idQuery != null
          ? eq(listingsTable.id, idQuery)
          : or(ilike(listingsTable.title, pattern), sql`${listingsTable.id}::text ILIKE ${pattern}`),
      ))
      .limit(limit) : Promise.resolve([]),
    buckets.orders ? db
      .select({
        id: transactionsTable.id,
        status: transactionsTable.paymentStatus,
        orderStatus: transactionsTable.orderStatus,
        amount: transactionsTable.amount,
        userId: transactionsTable.userId,
        listingId: transactionsTable.listingId,
      })
      .from(transactionsTable)
      .where(idQuery != null ? eq(transactionsTable.id, idQuery) : sql`${transactionsTable.id}::text ILIKE ${pattern}`)
      .limit(limit) : Promise.resolve([]),
    buckets.deliveries ? db
      .select({
        id: deliveriesTable.id,
        status: deliveriesTable.status,
        country: deliveriesTable.country,
        buyerId: deliveriesTable.buyerId,
        driverId: deliveriesTable.driverId,
      })
      .from(deliveriesTable)
      .where(idQuery != null ? eq(deliveriesTable.id, idQuery) : sql`${deliveriesTable.id}::text ILIKE ${pattern}`)
      .limit(limit) : Promise.resolve([]),
    buckets.reports ? db
      .select({
        id: reportsTable.id,
        reason: reportsTable.reason,
        status: reportsTable.status,
        targetType: reportsTable.targetType,
        targetId: reportsTable.targetId,
      })
      .from(reportsTable)
      .where(
        idQuery != null
          ? eq(reportsTable.id, idQuery)
          : or(ilike(reportsTable.reason, pattern), sql`${reportsTable.id}::text ILIKE ${pattern}`),
      )
      .limit(limit) : Promise.resolve([]),
  ]);

  const results = [
    ...users.map((u) => ({
      bucket: "users" as const,
      id: u.id,
      title: u.name || u.email || `User #${u.id}`,
      subtitle: [u.email, u.phone, u.country].filter(Boolean).join(" · "),
      href: `/admin/users?userId=${u.id}`,
      meta: { isBanned: u.isBanned },
      score: rankSearchHit({ query: q, id: u.id, title: u.name }),
    })),
    ...listings.map((l) => ({
      bucket: "listings" as const,
      id: l.id,
      title: l.title || `Listing #${l.id}`,
      subtitle: [l.status, l.country].filter(Boolean).join(" · "),
      href: `/admin/listings?listingId=${l.id}`,
      meta: { sellerId: l.sellerId },
      score: rankSearchHit({ query: q, id: l.id, title: l.title }),
    })),
    ...orders.map((o) => ({
      bucket: "orders" as const,
      id: o.id,
      title: `Order #${o.id}`,
      subtitle: [o.status, o.orderStatus, o.amount != null ? String(o.amount) : null].filter(Boolean).join(" · "),
      href: `/admin?tab=orders&orderId=${o.id}`,
      meta: { userId: o.userId, listingId: o.listingId },
      score: rankSearchHit({ query: q, id: o.id, title: `Order #${o.id}` }),
    })),
    ...deliveries.map((d) => ({
      bucket: "deliveries" as const,
      id: d.id,
      title: `Delivery #${d.id}`,
      subtitle: [d.status, d.country].filter(Boolean).join(" · "),
      href: `/admin/deliveries?id=${d.id}`,
      meta: { buyerId: d.buyerId, driverId: d.driverId },
      score: rankSearchHit({ query: q, id: d.id, title: `Delivery #${d.id}` }),
    })),
    ...reports.map((r) => ({
      bucket: "reports" as const,
      id: r.id,
      title: r.reason || `Report #${r.id}`,
      subtitle: [r.status, r.targetType ? `${r.targetType} #${r.targetId}` : null].filter(Boolean).join(" · "),
      href: `/admin/reports?reportId=${r.id}`,
      meta: { targetType: r.targetType, targetId: r.targetId },
      score: rankSearchHit({ query: q, id: r.id, title: r.reason }),
    })),
  ].sort((a, b) => b.score - a.score);

  const [people, products] = await Promise.all([
    userPreviews(users.map((u) => u.id)),
    listingPreviews([...listings.map((l) => l.id), ...orders.map((o) => o.listingId)]),
  ]);
  const withPreviews = results.map((hit) => ({
    ...hit,
    avatar: hit.bucket === "users" ? people.get(hit.id)?.avatar ?? null : null,
    thumbnail: hit.bucket === "listings" ? products.get(hit.id)?.thumbnail ?? null
      : hit.bucket === "orders" && hit.meta.listingId ? products.get(hit.meta.listingId)?.thumbnail ?? null : null,
  }));
  res.json({ q, count: results.length, results: withPreviews, buckets });
});

router.get("/admin/notifications/feed", requireRole("moderator"), async (req, res): Promise<void> => {
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? "20"), 10) || 20));
  const rows = await db
    .select({
      id: adminLogsTable.id,
      adminId: adminLogsTable.adminId,
      action: adminLogsTable.action,
      targetType: adminLogsTable.targetType,
      targetId: adminLogsTable.targetId,
      details: adminLogsTable.details,
      createdAt: adminLogsTable.createdAt,
    })
    .from(adminLogsTable)
    .where(ownActivityOnly(getRole(req.user)) ? eq(adminLogsTable.adminId, req.userId!) : undefined)
    .orderBy(desc(adminLogsTable.createdAt))
    .limit(limit);
  const reviewNotices = ["admin", "superadmin"].includes(getRole(req.user)) ? await db.select({
    id: notificationsTable.id, body: notificationsTable.message, createdAt: notificationsTable.createdAt, deliveryId: deliveriesTable.id,
  }).from(notificationsTable).innerJoin(deliveriesTable, eq(deliveriesTable.id, notificationsTable.referenceId)).where(and(
    eq(notificationsTable.userId, req.userId!), eq(notificationsTable.type, DELIVERY_FORCE_REVIEW_TYPE),
    operationalScopeWhere(req.user, deliveriesTable.country, deliveriesTable.deliveryCity),
  )).orderBy(desc(notificationsTable.createdAt)).limit(limit) : [];
  res.json({
    items: [...rows.map((r) => ({
      id: r.id,
      title: r.action,
      body: r.details || [r.targetType, r.targetId].filter(Boolean).join(" #"),
      createdAt: r.createdAt,
      href:
        r.targetType === "user" && r.targetId
          ? `/admin/users?userId=${r.targetId}`
          : r.targetType === "listing" && r.targetId
            ? `/admin/listings?listingId=${r.targetId}`
            : "/admin/security",
    })), ...reviewNotices.map(r => ({id: -r.id, title: "Flexa Control", body: r.body, createdAt: r.createdAt, href: forceReviewHref(r.deliveryId)}))]
      .sort((a,b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0,limit),
  });
});

// ─── Administrative MFA (required for admins and super admins) ──────────────

const adminMfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `admin-mfa:${req.userId}`,
  skipSuccessfulRequests: true,
  message: { error: "Too many incorrect codes. Try again in 15 minutes." },
  standardHeaders: true,
  legacyHeaders: false,
});

const newMfaSessionToken = (userId: number) => generateToken(userId, Math.floor(Date.now() / 1000));

router.get("/admin/mfa/status", requireMfaStaff, async (req, res): Promise<void> => {
  const status = await getAdminMfaStatus(req.userId!);
  res.json({
    ...status,
    required: hasRole(req.mfaPendingUser ?? req.user, "admin"),
    verified: !req.mfaPendingUser,
  });
});

/** Pass the authenticator check for this session. Recovery codes work once. */
router.post("/admin/mfa/verify", requireMfaStaff, adminMfaLimiter, async (req, res): Promise<void> => {
  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const status = await getAdminMfaStatus(req.userId!);
  if (!status.enabled) {
    res.status(409).json({ error: "Set up two-step verification first", code: "mfa_not_enrolled" });
    return;
  }
  const mfaErr = await requireAdminMfaIfEnrolled(req.userId!, code, { failClosed: true });
  if (mfaErr) { res.status(403).json({ error: "Invalid authenticator or recovery code" }); return; }
  res.json({ ok: true, token: newMfaSessionToken(req.userId!) });
});

router.post("/admin/mfa/enroll", requireMfaStaff, async (req, res): Promise<void> => {
  const existing = await getAdminMfaStatus(req.userId!);
  if (existing.enabled) {
    res.status(409).json({ error: "MFA already enabled. Disable before re-enrolling." });
    return;
  }
  const secret = generateTotpSecret();
  await upsertPendingMfaSecret(req.userId!, secret);
  const otpauthUrl = buildOtpauthUrl({ email: req.user!.email, secret });
  // Secret returned once during enrollment only — never after confirmation.
  res.json({
    ok: true,
    secret,
    otpauthUrl,
    message: "Scan with an authenticator app, then confirm with POST /api/admin/mfa/confirm",
  });
});

router.post("/admin/mfa/confirm", requireMfaStaff, adminMfaLimiter, async (req, res): Promise<void> => {
  const code = String((req.body ?? {}).code ?? "");
  const pending = await getPendingSecret(req.userId!);
  if (!pending) {
    res.status(400).json({ error: "No pending MFA enrollment. Call /admin/mfa/enroll first." });
    return;
  }
  if (!verifyTotp(pending, code)) {
    res.status(400).json({ error: "Invalid authenticator code" });
    return;
  }
  const recoveryCodes = generateRecoveryCodes(8);
  await enableMfa(req.userId!);
  await replaceRecoveryCodes(req.userId!, recoveryCodes);
  await logAdminAction(req, {
    actionType: "admin_mfa_enabled",
    actionCategory: "security",
    description: `Administrator ${req.userId} enabled MFA`,
    targetType: "user",
    targetId: req.userId!,
    riskLevel: "high",
  });
  // Recovery codes shown once.
  res.json({
    ok: true,
    enabled: true,
    recoveryCodes,
    token: newMfaSessionToken(req.userId!),
    message: "Store recovery codes securely. They will not be shown again.",
  });
});

// ─── Marketplace Category & Subcategory Administration ────────────────────────
router.get("/admin/categories", requireRole("moderator"), async (_req, res): Promise<void> => {
  const rows = await db
    .select()
    .from(categoriesTable)
    .orderBy(asc(categoriesTable.name));
  res.json({ categories: rows });
});

router.post("/admin/categories", requireAdmin, async (req, res): Promise<void> => {
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const rawSlug = typeof req.body?.slug === "string" ? req.body.slug.trim().toLowerCase() : "";
  const slug = (rawSlug || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")).slice(0, 80);
  const icon = typeof req.body?.icon === "string" && req.body.icon.trim() ? req.body.icon.trim().slice(0, 16) : "📦";
  const parentId = req.body?.parentId != null && req.body.parentId !== "" ? Number(req.body.parentId) : null;
  const commissionRateRaw = req.body?.commissionRate;
  const commissionRate =
    commissionRateRaw === null || commissionRateRaw === undefined || commissionRateRaw === ""
      ? null
      : Number(commissionRateRaw);

  if (!name || name.length > 80) {
    res.status(400).json({ error: "Category name is required (max 80 chars)" });
    return;
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    res.status(400).json({ error: "Slug must use lowercase letters, numbers, and hyphens" });
    return;
  }
  if (parentId !== null && (!Number.isInteger(parentId) || parentId <= 0)) {
    res.status(400).json({ error: "Invalid parentId" });
    return;
  }
  if (commissionRate !== null && (!Number.isFinite(commissionRate) || commissionRate < 0 || commissionRate > 1)) {
    res.status(400).json({ error: "commissionRate must be between 0 and 1" });
    return;
  }

  const [existingSlug] = await db
    .select({ id: categoriesTable.id })
    .from(categoriesTable)
    .where(eq(categoriesTable.slug, slug));
  if (existingSlug) {
    res.status(409).json({ error: "A category with this slug already exists" });
    return;
  }

  if (parentId !== null) {
    const [parent] = await db
      .select({ id: categoriesTable.id, parentId: categoriesTable.parentId })
      .from(categoriesTable)
      .where(eq(categoriesTable.id, parentId));
    if (!parent) {
      res.status(404).json({ error: "Parent category not found" });
      return;
    }
    if (parent.parentId !== null) {
      res.status(400).json({ error: "Parent category cannot itself be a subcategory" });
      return;
    }
  }

  const [created] = await db
    .insert(categoriesTable)
    .values({ name, slug, icon, parentId, commissionRate })
    .returning();

  await logAdminAction(req, {
    actionType: "category_create",
    actionCategory: "moderation",
    description: `Created category ${created.name} (${created.slug})`,
    targetType: "category",
    targetId: created.id,
    riskLevel: "medium",
  });
  res.status(201).json({ category: created });
});

router.patch("/admin/categories/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(routeParam(req.params.id));
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid category id" });
    return;
  }
  const [existing] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Category not found" });
    return;
  }

  const patch: Partial<typeof categoriesTable.$inferInsert> = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim();
    if (!name || name.length > 80) {
      res.status(400).json({ error: "Category name must be 1..80 characters" });
      return;
    }
    patch.name = name;
  }
  if (req.body?.icon !== undefined) {
    const icon = String(req.body.icon).trim();
    if (icon) patch.icon = icon.slice(0, 16);
  }
  if (req.body?.parentId !== undefined) {
    const nextParent = req.body.parentId === null || req.body.parentId === "" ? null : Number(req.body.parentId);
    if (nextParent === id) {
      res.status(400).json({ error: "Category cannot be its own parent" });
      return;
    }
    if (nextParent !== null) {
      if (!Number.isInteger(nextParent) || nextParent <= 0) {
        res.status(400).json({ error: "Invalid parentId" });
        return;
      }
      const [parent] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, nextParent));
      if (!parent) {
        res.status(404).json({ error: "Parent category not found" });
        return;
      }
      if (parent.parentId !== null) {
        res.status(400).json({ error: "Parent category cannot itself be a subcategory" });
        return;
      }
    }
    patch.parentId = nextParent;
  }
  if (req.body?.commissionRate !== undefined) {
    const rate = req.body.commissionRate === null || req.body.commissionRate === "" ? null : Number(req.body.commissionRate);
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 1)) {
      res.status(400).json({ error: "commissionRate must be between 0 and 1" });
      return;
    }
    patch.commissionRate = rate;
  }

  const [updated] = await db
    .update(categoriesTable)
    .set(patch)
    .where(eq(categoriesTable.id, id))
    .returning();

  await logAdminAction(req, {
    actionType: "category_update",
    actionCategory: "moderation",
    description: `Updated category #${id} (${updated.slug})`,
    targetType: "category",
    targetId: id,
    riskLevel: "medium",
  });
  res.json({ category: updated });
});

router.delete("/admin/categories/:id", requireSuperAdmin, async (req, res): Promise<void> => {
  const id = Number(routeParam(req.params.id));
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Invalid category id" });
    return;
  }
  const [existing] = await db.select().from(categoriesTable).where(eq(categoriesTable.id, id));
  if (!existing) {
    res.status(404).json({ error: "Category not found" });
    return;
  }
  const [child] = await db
    .select({ id: categoriesTable.id })
    .from(categoriesTable)
    .where(eq(categoriesTable.parentId, id))
    .limit(1);
  if (child) {
    res.status(409).json({ error: "Cannot delete category with active subcategories" });
    return;
  }
  const [listingRef] = await db
    .select({ id: listingsTable.id })
    .from(listingsTable)
    .where(or(eq(listingsTable.categoryId, id), eq(listingsTable.subcategoryId, id)))
    .limit(1);
  if (listingRef) {
    res.status(409).json({ error: "Cannot delete category still referenced by listings" });
    return;
  }

  await db.delete(categoriesTable).where(eq(categoriesTable.id, id));
  await logAdminAction(req, {
    actionType: "category_delete",
    actionCategory: "moderation",
    description: `Deleted empty category ${existing.name} (${existing.slug})`,
    targetType: "category",
    targetId: id,
    riskLevel: "high",
  });
  res.json({ ok: true, deletedId: id });
});

export default router;
