import { describe, expect, it } from "vitest";
import { adminPermissions, adminSearchBuckets, ownActivityOnly, validSearchScope } from "../lib/adminAccessPolicy";
import { aggregateCountryDistribution } from "../lib/adminCountryDistribution";
import { getRole } from "../middlewares/auth";
import { listingInAdminScope, userInAdminScope, hasGlobalCountryAdminScope } from "../lib/adminScope";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("Control access center and scoped search", () => {
  it("matches guards for each staff role, including finance flag", () => {
    expect(adminPermissions("user", false).staffAccess).toBe(false);
    expect(adminPermissions("support", false)).toMatchObject({ staffAccess: true, users: false, bans: false, listings: false, moderationReports: false, reports: true, supportTickets: true, mfa: false, payments: false });
    expect(adminPermissions("moderator", false)).toMatchObject({ users: false, bans: false, restrictions: true, listings: true, moderationReports: true, supportTickets: true, payments: false, globalAudit: false });
    expect(adminPermissions("admin", false)).toMatchObject({ users: true, bans: true, payments: true, finance: false, refunds: false, globalAudit: false });
    expect(adminPermissions("admin", true).finance).toBe(true);
    expect(adminPermissions("superadmin", true)).toMatchObject({ users: true, finance: true, refunds: true, globalAudit: true, adminTeam: true });
  });
  it("never returns PII/commerce buckets to moderators and support", () => {
    expect(adminSearchBuckets("support")).toEqual({ users: false, listings: false, orders: false, deliveries: false, reports: false });
    expect(adminSearchBuckets("moderator")).toEqual({ users: false, listings: true, orders: false, deliveries: false, reports: false });
    expect(adminSearchBuckets("admin")).toEqual({ users: true, listings: true, orders: false, deliveries: false, reports: false });
    expect(Object.values(adminSearchBuckets("superadmin"))).toEqual([true, true, true, true, true]);
  });
  it("keeps stale moderator flags from giving access to all staff history", () => {
    expect(ownActivityOnly(getRole({ role: "moderator", isSuperAdmin: true }))).toBe(true);
    expect(ownActivityOnly("admin")).toBe(true);
    expect(ownActivityOnly("superadmin")).toBe(false);
  });
  it.each(["{bad", "null", "{}", '[1]', '[""]'])("rejects malformed scope %s", value => {
    const admin = { role:"admin", adminScopeCountries:value } as any;
    expect(validSearchScope(admin)).toBe(false);
    expect(hasGlobalCountryAdminScope(admin)).toBe(false);
    expect(userInAdminScope(admin, { country:"Haiti" } as any)).toBe(false);
    expect(listingInAdminScope(admin, { country:"Haiti" })).toBe(false);
  });
  it("rejects city-only scope without a country", () => {
    expect(validSearchScope({ adminScopeCity: "Delmas" })).toBe(false);
    expect(validSearchScope({ adminScopeCountry:"Haiti", adminScopeCity:"Delmas" })).toBe(true);
  });
  it("respects moderator scope even when stale super flag is true", () => {
    const admin = { role:"moderator", isSuperAdmin:true, adminScopeCountry:"Haiti", adminScopeCity:"Delmas" } as any;
    expect(listingInAdminScope(admin,{country:"USA", city:"Delmas"})).toBe(false);
    expect(listingInAdminScope(admin,{country:"Haiti", city:"Delmas"})).toBe(true);
  });
  it("groups country aliases without losing accounts or changing scope", () => {
    expect(aggregateCountryDistribution([{country:"HT",count:13},{country:"Haiti",count:71},{country:"USA",count:10},{country:"US",count:5},{country:null,count:1}])).toEqual([
      {country:"Haiti",count:84,percent:84},{country:"USA",count:15,percent:15},{country:"Unknown",count:1,percent:1},
    ]);
    expect(aggregateCountryDistribution([])).toEqual([]);
  });
  it("applies search SQL restrictions before LIMIT and protects audit detail, timeline, stats and flag", () => {
    const admin = readFileSync(resolve(__dirname,"../routes/admin.ts"),"utf8");
    const search = admin.slice(admin.indexOf('router.get("/admin/global-search"'),admin.indexOf('router.get("/admin/notifications/feed"'));
    expect(search).toContain("where(and(...userScope");
    expect(search).toContain("where(and(...listingScope");
    expect(search).toContain("phoneDigits.length >= 3");
    expect(search).toContain("buckets.orders ? db");
    expect(admin).toContain("where(ownActivityOnly(getRole(req.user))");
    const audit = readFileSync(resolve(__dirname,"../routes/audit.ts"),"utf8");
    expect(audit).toContain("if (owner) conditions.push(owner)");
    expect(audit).toContain("where(and(auditOwner(req), or(");
    expect(audit).toContain("auditOwner(req),\n      or(");
    expect(audit).toContain("where(and(auditOwner(req), eq(adminAuditLogsTable.id, id)))");
    expect(audit).toContain("where(owner)");
  });
  it("registers web and native access-center routes", () => {
    const web = readFileSync(resolve(__dirname,"../../../marketplace/src/App.tsx"),"utf8");
    const native = readFileSync(resolve(__dirname,"../../../mobile/lib/adminModules.ts"),"utf8");
    expect(web).toContain('path="/admin/access" component={AdminAccessCenter}');
    expect(native).toContain('slug: "access"');
    expect(native).toContain('href: "/admin/access"');
  });
});
