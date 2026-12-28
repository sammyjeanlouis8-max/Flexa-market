import { afterEach, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { db } from "@workspace/db";
import { operationalScopeWhere, operationalTargetAllowed } from "../lib/adminOperationalScope";
import adminRouter from "../routes/admin";
import deliveryRouter from "../routes/delivery";
import { requireAdmin, requireSuperAdmin } from "../middlewares/auth";
import { adminPermissions } from "../lib/adminAccessPolicy";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const admin = (fields: Record<string, unknown> = {}) => ({ role: "admin", country: "USA", ...fields }) as any;
const query = (staff: any) => new PgDialect().sqlToQuery(operationalScopeWhere(staff, sql`country`, sql`city`));
const resp = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() });
const handler = (router: typeof adminRouter, path: string) =>
  router.stack.find(layer => layer.route?.path === path)!.route!.stack.at(-1)!.handle as any;

afterEach(() => vi.restoreAllMocks());

describe("assigned operations geography", () => {
  it("reserves financial delivery adjustments for Super Admin on both API and clients", () => {
    for (const role of ["user", "support", "moderator", "admin", "superadmin"] as const) {
      expect(adminPermissions(role, true).deliveryFinancialActions).toBe(role === "superadmin");
    }
    for (const path of ["/admin/deliveries/:id/cancel", "/admin/deliveries/:id/force-complete"]) {
      expect(deliveryRouter.stack.find(l => l.route?.path === path)!.route!.stack[0].handle).toBe(requireSuperAdmin);
    }
    for (const path of ["/admin/deliveries", "/admin/delivery/list"]) {
      expect(deliveryRouter.stack.find(l => l.route?.path === path)!.route!.stack[0].handle).toBe(requireAdmin);
    }
    const web = readFileSync(resolve(__dirname, "../../../marketplace/src/components/AdminDeliveryPanel.tsx"), "utf8");
    expect(web.match(/if \(!canAdjustDelivery\) return;/g)).toHaveLength(2);
    expect(web).toContain('{canAdjustDelivery && (d.status === "waiting"');
    expect(web).toContain('{canAdjustDelivery && d.forceReview?.status === "requested"');
    const native = readFileSync(resolve(__dirname, "../../../mobile/components/admin/AdminActionList.tsx"), "utf8");
    const groups = native.match(/\{isSuperAdmin && <View style=\{styles.actions\}>[\s\S]*?<\/View>\}/g) ?? [];
    expect(groups.filter(group => group.includes("/force-complete") && group.includes("/cancel"))).toHaveLength(1);
    expect(native.match(/\{deliveryReviewActions\(d\)\}/g)).toHaveLength(2);
    expect(native).toContain('eligible && review?.status === "requested"');
  });
  it("preserves explicit global and superadmin scope, not personal profile country", () => {
    expect(query(admin()).sql).toBe("true");
    expect(query(admin({ role: "superadmin" })).sql).toBe("true");
    expect(operationalTargetAllowed(admin(), "Haiti", "Delmas")).toBe(true);
  });
  it("country, city and department match only their assigned geography", () => {
    const country = admin({ adminScopeCountry: "Haiti" });
    expect(operationalTargetAllowed(country, "Haiti", "Delmas")).toBe(true);
    expect(operationalTargetAllowed(country, "USA", "Delmas")).toBe(false);
    expect(query(country).params).toEqual(["Haiti"]);
    const city = admin({ adminScopeCountry: "Haiti", adminScopeCity: "Delmas" });
    expect(operationalTargetAllowed(city, "Haiti", "Delmas")).toBe(true);
    expect(operationalTargetAllowed(city, "Haiti", "Jacmel")).toBe(false);
    expect(operationalTargetAllowed(city, "Haiti", null)).toBe(false);
    expect(query(city).params).toEqual(["Haiti", "Delmas"]);
    const department = admin({ adminScopeCountries: '["Haiti","USA"]', adminScopeDepartment: "Ouest" });
    expect(operationalTargetAllowed(department, "Haiti", "Delmas")).toBe(true);
    expect(operationalTargetAllowed(department, "USA", "Delmas")).toBe(false);
    expect(query(department).params).toContain("Delmas");
    expect(query(department).params).not.toContain("USA");
  });
  it.each([
    admin({ adminScopeCountries: "{" }),
    admin({ adminScopeCity: "Delmas" }),
    admin({ adminScopeCountry: "Haiti", adminScopeDepartment: "Unknown" }),
    admin({ role: "moderator", isSuperAdmin: true }),
    admin({ role: "support", isAdmin: true }),
    admin({ isAdminSuspended: true }),
    null,
  ])("denies invalid scope, wrong or suspended role (%j)", staff => {
    expect(query(staff).sql).toBe("false");
    expect(operationalTargetAllowed(staff, "Haiti", "Delmas")).toBe(false);
  });
  it("composes selected country, assigned scope and limit in order-list SQL", async () => {
    const execute = vi.spyOn(db, "execute").mockResolvedValue({ rows: [] } as any);
    const res = resp();
    await handler(adminRouter, "/admin/orders-overview")({
      user: admin({ adminScopeCountry:"Haiti", adminScopeCity: "Delmas" }), query: { country: "USA", limit: "10" },
    }, res);
    const rendered = new PgDialect().sqlToQuery(execute.mock.calls[0][0] as any);
    expect(rendered.params).toEqual(expect.arrayContaining(["USA", "Haiti", "Delmas", 10]));
    expect(rendered.sql).toContain("t.listing_country");
    expect(rendered.sql).toContain("l.city IN");
    expect(rendered.sql.indexOf("l.city IN")).toBeLessThan(rendered.sql.lastIndexOf("LIMIT"));
    expect(res.json).toHaveBeenCalledWith([]);
  });
  it.each(["/admin/deliveries", "/admin/delivery/list"])("applies full assigned geography before pagination for %s", async path => {
    const chain: any = { from: vi.fn(), leftJoin: vi.fn(), where: vi.fn(), orderBy: vi.fn(), limit: vi.fn().mockResolvedValue([]) };
    for (const name of ["from", "leftJoin", "where", "orderBy"]) chain[name].mockReturnValue(chain);
    vi.spyOn(db, "select").mockReturnValue(chain);
    const res = resp();
    await handler(deliveryRouter, path)({ user: admin({ adminScopeCountry:"Haiti", adminScopeCity:"Delmas" }), query: {} }, res);
    const compiled = new PgDialect().sqlToQuery(chain.where.mock.calls[0][0]);
    expect(compiled.params).toEqual(["Haiti", "Delmas"]);
    expect(compiled.sql).toContain("delivery_city");
    expect(res.json).toHaveBeenCalledWith({deliveries: []});
  });
  it.each(["cancel", "force-complete"])("rejects out-of-scope %s before any mutation", async action => {
    const chain: any = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue([{id: 5, country:"USA", deliveryCity:"Miami, FL", status:"waiting"}]) };
    chain.from.mockReturnValue(chain); chain.where.mockReturnValue(chain);
    vi.spyOn(db, "select").mockReturnValue(chain);
    const tx = vi.spyOn(db, "transaction");
    const res = resp();
    await handler(deliveryRouter, `/admin/deliveries/:id/${action}`)({
      user: admin({ adminScopeCountry:"Haiti" }), params:{id:"5"},
    }, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(tx).not.toHaveBeenCalled();
  });
  it("a losing force-completion never starts funds release or wallet mutations", async () => {
    const chain: any = { from: vi.fn(), where: vi.fn(), limit: vi.fn().mockResolvedValue([{id:5, country:"Haiti", deliveryCity:"Delmas", status:"waiting"}]) };
    chain.from.mockReturnValue(chain); chain.where.mockReturnValue(chain);
    const select = vi.spyOn(db, "select").mockReturnValue(chain);
    vi.spyOn(db, "transaction").mockResolvedValue([] as any);
    const update = vi.spyOn(db, "update");
    const res = resp();
    await handler(deliveryRouter, "/admin/deliveries/:id/force-complete")({
      user: admin({ role: "superadmin" }), params: {id:"5"}
    }, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(select).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
  });
});
