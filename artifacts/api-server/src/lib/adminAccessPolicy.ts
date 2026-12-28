import type { Role } from "../middlewares/auth";

/** Roles reflect server guards, not the visibility of navigation buttons. */
export function adminPermissions(role: Role, financeAccess: boolean) {
  const superadmin = role === "superadmin";
  const admin = superadmin || role === "admin";
  const moderator = admin || role === "moderator";
  return {
    users: admin, bans: admin, restrictions: moderator, moderation: moderator,
    listings: moderator, payments: admin, finance: financeAccess, refunds: superadmin,
    boosts: admin, adminTeam: superadmin, resetPasswords: superadmin,
    logs: admin, activityLogs: moderator, globalAudit: superadmin,
    // Legacy "reports" also gates support tickets in already-installed native builds.
    // Keep it compatible; new clients use explicit permissions for moderation/support.
    reports: role !== "user", moderationReports: moderator, supportTickets: role !== "user",
    setScope: superadmin, globalSearch: moderator,
    mfa: moderator, staffAccess: role !== "user", deliveries: admin, deliveryFinancialActions: superadmin, orders: admin,
  };
}

/** Search cannot grant access beyond the underlying module. Financial,
 * delivery and report search are super-admin only until their target-level
 * country/department/city authorization can be shared with the search API. */
export function adminSearchBuckets(role: Role) {
  const p = adminPermissions(role, false);
  return { users: p.users, listings: p.listings, orders: p.globalAudit,
    deliveries: p.globalAudit, reports: p.globalAudit };
}

export function ownActivityOnly(role: Role): boolean {
  return role !== "superadmin";
}

type ScopeFields = {
  adminScopeCountry?: string | null;
  adminScopeCountries?: string | null;
  adminScopeDepartment?: string | null;
  adminScopeCity?: string | null;
};

/** Invalid persisted scopes must never be interpreted as all countries. */
export function validSearchScope(scope: ScopeFields): boolean {
  let countries: string[] = [];
  if (scope.adminScopeCountries != null) {
    try {
      const parsed: unknown = JSON.parse(scope.adminScopeCountries);
      if (!Array.isArray(parsed) || parsed.some(c => typeof c !== "string" || !c.trim())) return false;
      countries = parsed;
    } catch { return false; }
  }
  if ((scope.adminScopeCity || scope.adminScopeDepartment) && !scope.adminScopeCountry && !countries.length) return false;
  return true;
}
