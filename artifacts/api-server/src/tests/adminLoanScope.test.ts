import { afterEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { db } from "@workspace/db";
import loanRouter from "../routes/loans";
import translationRouter from "../routes/translation";
import { requireAdmin } from "../middlewares/auth";

const actor = { id: 42, role: "admin", isAdmin: true, adminScopeCountry: "Haiti", adminScopeCity: "Delmas" };
const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() });
const route = (router: typeof loanRouter, path: string, method: string) =>
  router.stack.find(layer => layer.route?.path === path && layer.route.methods[method])!.route!.stack;
const handler = (path: string, method: string) => route(loanRouter, path, method).at(-1)!.handle as any;
const compiled = (value: any) => new PgDialect().sqlToQuery(value);
afterEach(() => vi.restoreAllMocks());

describe("loan assigned admin scope (mock database)", () => {
  it("scopes list and count by assigned country and city before pagination", async () => {
    const execute = vi.spyOn(db, "execute").mockResolvedValue({ rows: [] } as any);
    await handler("/admin/loans", "get")({ user: actor, query: {} }, response());
    expect(execute).toHaveBeenCalledTimes(2);
    for (const [query] of execute.mock.calls) {
      const q = compiled(query);
      expect(q.sql).toContain("la.country");
      expect(q.sql).toContain("la.city IN");
      expect(q.params).toEqual(expect.arrayContaining(["Haiti", "Delmas"]));
    }
  });
  it.each([
    ["/admin/loans/:id/installments", "get"],
    ["/admin/loans/:id/installments/:instId/retry", "post"],
    ["/admin/loans/:id", "patch"],
  ])("denies nonexistent/out-of-scope loan before any sensitive read or write: %s", async (path, method) => {
    const execute = vi.spyOn(db, "execute").mockResolvedValue({ rows: [] } as any);
    const res = response();
    await handler(path, method)({ user: actor, params: { id: "10", instId: "15" }, body: { status: "approved" } }, res);
    expect(execute).toHaveBeenCalledTimes(1);
    const q = compiled(execute.mock.calls[0][0]);
    expect(q.sql).toContain("la.city IN");
    expect(q.params).toEqual(expect.arrayContaining([10, "Haiti", "Delmas"]));
    expect(res.status).toHaveBeenCalledWith(404);
    expect(q.sql).not.toMatch(/UPDATE|INSERT/);
  });
  it("allows an assigned loan detail", async () => {
    const execute = vi.spyOn(db, "execute").mockResolvedValueOnce({ rows: [{ id: 10 }] } as any)
      .mockResolvedValueOnce({ rows: [{ id: 15 }] } as any);
    const res = response();
    await handler("/admin/loans/:id/installments", "get")({ user: actor, params: { id: "10" } }, res);
    expect(execute).toHaveBeenCalledTimes(2);
    expect(res.json).toHaveBeenCalledWith({ installments: [{ id: 15 }] });
  });
  it("uses the canonical admin middleware on both translation settings routes", () => {
    for (const method of ["get", "patch"]) {
      expect(route(translationRouter, "/admin/translation-settings", method)[0].handle).toBe(requireAdmin);
    }
  });
});
