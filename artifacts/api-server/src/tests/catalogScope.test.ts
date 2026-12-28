import { expect, it, vi } from "vitest";
import { catalogCountries, matchesCatalogCountry, mayManageCatalog, selectedCatalogCountries } from "../lib/catalogScope";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import beauty from "../routes/beauty";
import auto from "../routes/autoparts";
import wholesale from "../routes/wholesale";
import commerce from "../routes/wholesaleQuotes";

const regional = { role: "admin", adminScopeCountry: "Haiti" };
it("respects country assignments and rejects malformed regional scopes", () => {
  expect(catalogCountries(regional)).toEqual(["Haiti"]);
  expect(catalogCountries({ ...regional, adminScopeCountries: '["Canada"," Haiti "]' })).toEqual([
    "Canada",
    "Haiti",
  ]);
  for (const invalid of ["[null]", "invalid", "{}", '[""]']) {
    expect(catalogCountries({ ...regional, adminScopeCountries: invalid })).toEqual([]);
  }
  expect(catalogCountries({ ...regional, role: "superadmin" })).toBeNull();
  expect(catalogCountries({ ...regional, role: "moderator", isSuperAdmin: true })).toEqual(["Haiti"]);
});
it("rejects invalid table, module and id even for global staff", async () => {
  const staff = { role: "superadmin" };
  expect(await mayManageCatalog(staff, "services", "beauty_services", 1)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "toString", 1)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "services_offerings", 0)).toBe(false);
  expect(await mayManageCatalog(staff, "services", "services_offerings", 1)).toBe(true);
  expect(await mayManageCatalog(regional, "services", "services_offerings", 1, "Canada")).toBe(false);
});

it.runIf(process.env.CATALOG_DB_TEST === "1")("checks regional filters against the catalog schema", async () => {
  for (const [module, tables] of Object.entries({
    beauty: ["beauty_businesses", "beauty_services"],
    services: ["services_businesses", "services_offerings"],
    wholesale: ["wholesale_products", "wholesale_warehouses"],
    restaurant: ["restaurants", "restaurant_dish_models", "restaurant_daily_menu_items"],
    autoparts: ["autoparts_stores", "autoparts_listings"],
  })) {
    for (const table of tables) {
      expect(
        await mayManageCatalog({ ...regional, adminScopeCountry: "nonexistent-test-country" }, module, table, 1),
      ).toBe(false);
    }
  }
});

it.runIf(process.env.CATALOG_DB_TEST === "1")(
  "keeps regional counts and badges empty outside the assignment",
  async () => {
    const { getModuleReviewCounters, getModuleUnderReviewBadges } =
      await import("../lib/modulePublicationReviewSweep");
    const counts = await getModuleReviewCounters({ countries: ["Haiti"], country: "Canada" });
    expect(counts).toHaveLength(5);
    expect(counts.every((c) => c.totalSubmitted === 0)).toBe(true);
    expect(Object.values(await getModuleUnderReviewBadges(["nonexistent-test-country"]))).toEqual([0, 0, 0, 0, 0]);
  },
);

it("matches aliases in either direction without accepting another country", () => {
  expect(catalogCountries({ role: "admin" })).toBeNull();
  for (const name of ["HT", "Ht", "haiti", " Haiti ", "HTI"]) {
    expect(matchesCatalogCountry(["Haiti"], name)).toBe(true);
    expect(matchesCatalogCountry([name], "Haiti")).toBe(true);
  }
  expect(matchesCatalogCountry(["HT"], "Canada")).toBe(false);
  expect(matchesCatalogCountry([], "HT")).toBe(false);
});

it.runIf(process.env.CATALOG_DB_TEST === "1")(
  "restricts regional lists, aggregates and direct decisions in PostgreSQL",
  async () => {
    await db.transaction(async (tx) => {
      for (const table of [
        "beauty_businesses",
        "beauty_services",
        "beauty_reports",
        "autoparts_stores",
        "autoparts_listings",
        "autoparts_catalog_products",
        "wholesale_products",
        "wholesale_warehouses",
        "wholesale_orders",
        "wholesale_quotation_items",
        "wholesale_quotations",
        "wholesale_payment_requests",
        "wholesale_disputes",
        "wholesale_reports",
        "wholesale_inquiries",
        "conversations",
      ]) {
        await tx.execute(
          sql`create temp table ${sql.identifier(table)} on commit drop as select * from public.${sql.identifier(table)} with no data`,
        );
      }
      for (const table of [
        "beauty_businesses",
        "autoparts_stores",
        "wholesale_products",
        "wholesale_warehouses",
      ]) {
        await tx.execute(
          sql`insert into pg_temp.${sql.identifier(table)}(id,country) values (1,'HT'),(2,'Canada'),(3,' hAiTi ')`,
        );
      }
      await tx.execute(sql`update pg_temp.wholesale_warehouses
        set is_active = true, verification_status = case when id = 1 then 'verified' else 'pending' end`);
      await tx.execute(sql`update pg_temp.wholesale_products set status = 'active', review_status = 'approved'`);
      await tx.execute(sql`insert into pg_temp.wholesale_products(id,country,status,review_status)
        values (4,'HT','draft','approved'),(5,'Haiti','active','under_review')`);
      await tx.execute(sql`insert into pg_temp.wholesale_quotations(id,seller_id,buyer_id,status)
        values (2,12,11,'draft')`);
      await tx.execute(sql`insert into pg_temp.beauty_services(id,business_id) values(1,1),(2,2)`);
      await tx.execute(
        sql`insert into pg_temp.beauty_reports(id,business_id,status) values(1,1,'open'),(2,2,'open')`,
      );
      await tx.execute(sql`insert into pg_temp.autoparts_catalog_products(id) values(1),(2)`);
      await tx.execute(
        sql`insert into pg_temp.autoparts_listings(id,catalog_product_id,country) values(1,1,'HT'),(2,2,'CA')`,
      );
      await tx.execute(
        sql`insert into pg_temp.wholesale_quotation_items(quotation_id,product_id) values (1,1),(2,2),(3,1),(3,2)`,
      );
      await tx.execute(
        sql`insert into pg_temp.wholesale_orders(id,quotation_id,buyer_id,seller_id) values (1,1,11,12),(2,2,11,12),(3,3,11,12)`,
      );
      await tx.execute(
        sql`insert into pg_temp.wholesale_reports(id,product_id,status,created_at) values (1,1,'open',now()),(2,2,'open',now())`,
      );
      await tx.execute(
        sql`insert into pg_temp.wholesale_inquiries(conversation_id,product_id) values (1,1),(2,2),(3,1),(3,2)`,
      );
      await tx.execute(
        sql`insert into pg_temp.conversations(id,conversation_type) values (1,'wholesale'),(2,'wholesale'),(3,'wholesale')`,
      );
      const spies = [
        vi.spyOn(db, "select").mockImplementation(tx.select.bind(tx)),
        vi.spyOn(db, "selectDistinct").mockImplementation(tx.selectDistinct.bind(tx)),
        vi.spyOn(db, "execute").mockImplementation(tx.execute.bind(tx)),
        vi.spyOn(db, "update").mockImplementation(tx.update.bind(tx)),
      ];
      async function request(
        router: typeof beauty,
        path: string,
        user: object = { ...regional, isAdmin: true },
        method = "get",
        query: Record<string, string> = {},
      ) {
        const stack = router.stack.find(
          (layer) =>
            layer.route?.path === path && layer.route.stack.some((item) => (item as any).method === method),
        )!.route!.stack;
        const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
        await (stack.at(-1)!.handle as any)(
          {
            user,
            userId: 99,
            query,
            params: { id: 2 },
            body: { verificationStatus: "suspend", decision: "resolved" },
          },
          res,
        );
        return { status: res.status.mock.calls[0]?.[0] ?? 200, data: res.json.mock.calls[0][0] };
      }
      try {
        for (const id of [1, 3])
          expect(await mayManageCatalog(regional, "beauty", "beauty_businesses", id)).toBe(true);
        expect(await mayManageCatalog(regional, "beauty", "beauty_businesses", 2)).toBe(false);
        const globalStaff = { role: "superadmin" };
        expect(await mayManageCatalog(globalStaff, "beauty", "beauty_businesses", 1, "Haiti")).toBe(true);
        expect(await mayManageCatalog(globalStaff, "beauty", "beauty_businesses", 2, "Haiti")).toBe(false);
        expect((await request(beauty, "/beauty/admin/businesses/:id/decide", regional, "post")).status).toBe(403);
        expect(
          (await request(beauty, "/beauty/admin/reports/:id/decide", { ...regional, role: "moderator" }, "patch"))
            .status,
        ).toBe(403);
        for (const action of ["reject", "delete"]) {
          expect((await request(beauty, "/beauty/admin/services/:id/" + action, regional, "post")).status).toBe(
            403,
          );
        }
        expect((await request(wholesale, "/wholesale/warehouses/:id", regional, "patch")).status).toBe(403);
        expect((await request(beauty, "/beauty/admin/reports")).data.reports.map((r: any) => r.id)).toEqual([1]);
        expect((await request(beauty, "/beauty/admin/overview")).data).toMatchObject({
          businesses: { total: 2 },
          openReports: 1,
        });
        expect((await request(beauty, "/beauty/admin/overview", { role: "admin" })).data.businesses.total).toBe(3);
        expect(
          (await request(beauty, "/beauty/admin/overview", { ...regional, adminScopeCountries: "bad" })).data
            .businesses.total,
        ).toBe(0);
        expect((await request(auto, "/autoparts/admin/metrics")).data).toMatchObject({
          stores: { total: 2 },
          catalog: { total: 1 },
          listings: { total: 1 },
        });
        expect((await request(auto, "/autoparts/admin/catalog")).data.products.map((r: any) => r.id)).toEqual([1]);
        expect((await request(auto, "/autoparts/admin/stores")).data.stores).toHaveLength(2);
        expect((await request(wholesale, "/wholesale/admin/overview")).data.products.total).toBe(4);
        expect((await request(wholesale, "/wholesale/admin/countries")).data.countries).toEqual([
          { country: "Haiti", warehouses: 2, verified: 1, products: 2 },
        ]);
        // Record 2 belongs to Canada. Only authorized staff reach the business-state checks.
        for (const [route, allowedStatus] of [
          ["/wholesale/orders/:id/ship", 400],
          ["/wholesale/quotations/:id/payment-request", 409],
        ] as const) {
          const local = { role: "admin", adminScopeCountry: "Canada" };
          expect((await request(commerce, route, regional, "post")).status).toBe(403);
          expect((await request(commerce, route, { ...local, role: "moderator" }, "post")).status).toBe(403);
          for (const role of ["moderator", "support"]) {
            const legacy = { ...local, role, isAdmin: true };
            expect((await request(commerce, route, legacy, "post")).status).toBe(403);
          }
          expect((await request(commerce, route, local, "post")).status).toBe(allowedStatus);
        }
        expect((await request(wholesale, "/wholesale/admin/reports")).data.overview.totalReports).toBe(1);
        expect(
          (await request(wholesale, "/wholesale/admin/chats")).data.conversations.map((c: any) => c.id),
        ).toEqual([1]);
        expect((await request(commerce, "/wholesale/admin/commerce")).data.orders.total).toBe(1);
        expect(
          (await request(commerce, "/wholesale/admin/commerce", { role: "superadmin" })).data.orders.total,
        ).toBe(3);
        expect((await request(commerce, "/wholesale/orders/:id")).status).toBe(404);
        expect((await request(wholesale, "/wholesale/warehouses/:id")).status).toBe(403);
        for (const route of ["countries", "sellers", "categories", "flags"]) {
          expect((await request(wholesale, "/wholesale/admin/" + route)).status).toBe(200);
        }

        // Tied counts and timestamps must not duplicate or skip rows at page boundaries.
        await tx.execute(sql`insert into pg_temp.wholesale_warehouses(id,seller_id,country)
          select n,n,'HT' from generate_series(10,110) n`);
        await tx.execute(sql`insert into pg_temp.wholesale_products(id,category,country,status)
          select n,'group-' || n,'HT','active' from generate_series(10,60) n`);
        await tx.execute(sql`insert into pg_temp.conversations(id,conversation_type,last_message_at)
          select n,'wholesale',now() from generate_series(10,60) n`);
        await tx.execute(sql`insert into pg_temp.wholesale_inquiries(conversation_id,product_id)
          select n,1 from generate_series(10,60) n`);
        for (const [path, key, field, size] of [
          ["sellers", "sellers", "sellerId", 100],
          ["categories", "categories", "category", 50],
          ["chats", "conversations", "id", 50],
        ] as const) {
          const read = async (page: string) => (await request(
            wholesale, "/wholesale/admin/" + path, undefined, "get", { page },
          )).data;
          const first = await read("1");
          const second = await read("2");
          expect(first.hasMore).toBe(true);
          expect(first[key]).toHaveLength(size);
          expect(second.hasMore).toBe(false);
          expect(second[key]).toHaveLength(2);
          const ids = [...first[key], ...second[key]].map(row => row[field]);
          expect(new Set(ids).size).toBe(size + 2);
          expect((await read("0"))[key]).toEqual(first[key]);
          expect((await read("3"))[key]).toEqual([]);
        }
      } finally {
        spies.forEach((spy) => spy.mockRestore());
      }
    });
  },
);

it("country drilldowns can narrow but never broaden a regional role", () => {
  expect(selectedCatalogCountries(regional, "HT")).toEqual(["Haiti"]);
  expect(selectedCatalogCountries(regional, "Canada")).toEqual([]);
  expect(selectedCatalogCountries(regional, "all")).toEqual(["Haiti"]);
  expect(selectedCatalogCountries({ ...regional, adminScopeCountries: "invalid" }, "Haiti")).toEqual([]);
  expect(selectedCatalogCountries({ role: "superadmin" }, "Canada")).toEqual(["Canada"]);
  expect(selectedCatalogCountries({ role: "superadmin" }, "all")).toBeNull();
});
