import { afterEach, expect, it, vi } from "vitest";
import { db, adminLogsTable, notificationsTable } from "@workspace/db";
import { requireAdmin, requireSuperAdmin } from "../middlewares/auth";
import router from "../routes/admin";

afterEach(() => vi.restoreAllMocks());

function stack(path: string) {
  return router.stack.find(layer => layer.route?.path === path)!.route!.stack;
}
it("permits admin order reads and reserves cancellation and refunds for super admins", () => {
  expect(stack("/admin/orders-overview")[0].handle).toBe(requireAdmin);
  expect(stack("/admin/orders/:id/cancel")[0].handle).toBe(requireSuperAdmin);
  expect(stack("/admin/payments/:id/refund")[0].handle).toBe(requireSuperAdmin);
});

it.each(["/admin/stats/online", "/admin/analytics/traffic"])("does not substitute global counts at %s", async path => {
  const handler = stack(path).at(-1)!.handle as any;
  for (const request of [
    {user:{role:"admin", adminScopeCountry:"Haiti"},query:{}},
    {user:{role:"admin", adminScopeCountries:'["Haiti","Canada"]'},query:{}},
    {user:{isSuperAdmin:true}, query:{country:"Haiti"}},
  ]) {
    const json = vi.fn();
    await handler(request,{json});
    expect(json).toHaveBeenCalledWith(expect.objectContaining({trafficRestricted:true}));
    expect(json.mock.calls[0][0].summary).toBeUndefined();
  }
});

it.each(["delivered", "ready"])("locks the order and handles %s delivery safely on retry", async status => {
  const order = {orderStatus:"ready_to_ship",userId:5};
  const writes: unknown[] = [];
  const store = {
    select: () => ({from: () => ({where: () => ({for: async (lock: string) => {
      expect(lock).toBe("update");
      return [order];
    }})})}),
    execute: async () => ({rows:[{status}]}),
    update: () => ({set: (patch: object) => ({where: async () => Object.assign(order,patch)})}),
    insert: (table: unknown) => ({values: async () => writes.push(table)}),
  };
  vi.spyOn(db,"transaction").mockImplementation(async (run:any) => run(store));
  const handler = stack("/admin/orders/:id/cancel").at(-1)!.handle as any;
  const res = {status:vi.fn().mockReturnThis(),json:vi.fn()};
  for (let i=0;i<2;i++) await handler({params:{id:"3"},userId:1},res);
  expect(res.status).toHaveBeenCalledWith(409);
  expect(order.orderStatus).toBe(status === "ready" ? "cancelled" : "ready_to_ship");
  expect(writes).toEqual(status === "ready" ? [notificationsTable,adminLogsTable] : []);
});
