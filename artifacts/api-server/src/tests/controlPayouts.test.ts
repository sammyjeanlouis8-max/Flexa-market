import { it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { requireFinanceAdmin, hasFinanceAdminAccess } from "../middlewares/auth";
import router from "../routes/admin";
import { queryControlPayouts } from "../lib/controlPayouts";

it("keeps seller payouts read only behind finance access", () => {
  const route = router.stack.find((layer) => layer.route?.path === "/admin/control-payouts")!.route!;
  expect(route.stack[0].handle).toBe(requireFinanceAdmin);
  expect(route.stack.every((s: any) => s.method === "get")).toBe(true);
  for (const role of ["user", "support", "moderator"]) {
    expect(hasFinanceAdminAccess({ role } as any)).toBe(false);
  }
  expect(hasFinanceAdminAccess({ role: "admin", isAdmin: true, isAdminSuspended: true } as any)).toBe(false);
});

it("projects real scoped purchases and keeps payout data separate from buyer data", async () => {
  await db.transaction(async (store) => {
    await store.execute(sql`create temporary table users (id int, name text, avatar text) on commit drop`);
    await store.execute(sql`create temporary table transactions (
      id int, user_id int, seller_user_id int, type text default 'purchase', payment_status text default 'completed',
      listing_country text, shipping_city text, amount real default 100, currency text default 'USD',
      commission_amount real default 9, seller_earnings real default 91, delivery_method text default 'self_delivery',
      delivery_fee_usd real default 8, order_status text default 'delivered',settlement_status text default 'pending',
      escrow_released boolean default false, created_at timestamptz,delivered_at timestamptz,escrow_released_at timestamptz, auto_release_at timestamptz
    ) on commit drop`);
    await store.execute(sql`create temporary table market_handoffs(order_id int,claim text) on commit drop`);
    await store.execute(
      sql`create temporary table stripe_refund_ledger(transaction_id int,provider_status text) on commit drop`,
    );
    await store.execute(
      sql`create temporary table settlement_recovery_reservations(transaction_id int,status text,kind text) on commit drop`,
    );
    await store.execute(sql`insert into pg_temp.users values(1,'Buyer',null),(2,'Shop',null)`);
    await store.execute(sql`insert into pg_temp.transactions(id,user_id,seller_user_id,listing_country,shipping_city) values
      (1,1,2,'Haiti','Delmas'),(2,1,2,'Haiti','Delmas'),(3,1,2,'Haiti','Delmas'),(4,1,2,'Canada','Montreal'),(5,1,2,'Haiti','Jacmel'),(6,1,2,'Haiti','Delmas')`);
    await store.execute(
      sql`update pg_temp.transactions set escrow_released=true,settlement_status='paid',delivery_method='pickup' where id=2`,
    );
    await store.execute(sql`update pg_temp.transactions set payment_status='failed' where id=6`);
    await store.execute(sql`insert into pg_temp.market_handoffs values(3,'open')`);
    const user = { role: "admin", adminScopeCountry: "Haiti", adminScopeCity: "Delmas" };
    const get = async (query: object, staff: object = user) => {
      const res = { json: vi.fn(), status: vi.fn().mockReturnThis() };
      await queryControlPayouts(store, { user: staff, query } as any, res as any);
      return { status: res.status.mock.calls[0]?.[0] ?? 200, ...res.json.mock.calls[0][0] };
    };
    const result = await get({});
    expect(result.items.map((r: any) => [r.id, r.status, r.net, r.handoff])).toEqual([
      [3, "blocked", 97.4, true],
      [2, "paid", 91, false],
      [1, "pending", 97.4, false],
    ]);
    expect(result.items[2]).toMatchObject({ commission: 9, shipping: 6.4, sellerName: "Shop" });
    expect(JSON.stringify(result)).not.toContain("Buyer");
    expect((await get({ before: 2 })).items).toHaveLength(1);
    expect((await get({ country: "Canada" })).status).toBe(403);
    expect((await get({ before: "broken" })).status).toBe(400);
    expect((await get({ country: "Canada" }, { isSuperAdmin: true })).items).toHaveLength(1);
    expect((await get({}, { ...user, adminScopeCity: null, adminScopeDepartment: "unknown" })).status).toBe(
      403,
    );
    await store.execute(sql`insert into pg_temp.transactions(id,user_id,seller_user_id,listing_country,shipping_city)
      select n,1,2,'Haiti','Delmas' from generate_series(7,61) as n`);
    const first = await get({});
    expect(first.items).toHaveLength(50);
    expect(first.next).toBe(12);
    expect((await get({ before: first.next })).items[0].id).toBe(11);
  });
});
