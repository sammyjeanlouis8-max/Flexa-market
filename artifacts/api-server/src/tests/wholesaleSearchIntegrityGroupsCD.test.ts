import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  buildWholesaleSearchCatalog,
  collectWholesaleSearchPages,
  filterWholesaleFixtures,
  paginateWholesaleFixtures,
} from "../lib/wholesaleSearchPagination";
import {
  parseWholesaleTiers,
  priceForWholesaleQty,
  validateWholesaleQuantity,
} from "../lib/wholesalePackaging";
import { calculateWholesaleQuoteTotals } from "../lib/wholesalePricing";

process.env.DATABASE_URL ??= "postgres://localhost:5432/flexa_test";
process.env.SESSION_SECRET ??= "test-only-session-secret-wholesale-integrity";

const { db } = await import("@workspace/db");

const SCHEMA = `ws_integrity_${Date.now()}`;

async function exec(statement: string) {
  await db.execute(sql.raw(statement));
}

describe("wholesale integrity Group C — search pagination fixtures", () => {
  const stamp = 9_000_000;
  const catalog = buildWholesaleSearchCatalog(120, stamp);

  it("builds more than 100 isolated fixtures", () => {
    expect(catalog.length).toBe(120);
  });

  it("finds a match located after product 40 via server filters + pagination", async () => {
    const marker = `Integrity Marker After40 ${stamp}`;
    const page1 = await collectWholesaleSearchPages({
      catalog,
      filters: { q: marker },
      startOffset: 0,
      limit: 40,
    });
    expect(page1.products.some((p) => p.title === marker)).toBe(true);
    expect(page1.products[0]?.id).toBe(stamp + 50);
  });

  it("finds a match located after product 80", async () => {
    const marker = `Integrity Marker After80 ${stamp}`;
    const result = await collectWholesaleSearchPages({
      catalog,
      filters: { q: marker },
      limit: 40,
    });
    expect(result.products.map((p) => p.title)).toContain(marker);
  });

  it("supports combined category + price filters", () => {
    const rows = filterWholesaleFixtures(catalog, {
      category: "food-beverages",
      minPrice: 10,
      maxPrice: 20,
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((p) => p.category === "food-beverages")).toBe(true);
    expect(rows.every((p) => p.unitPrice >= 10 && p.unitPrice <= 20)).toBe(true);
  });

  it("filters by MOQ and in-stock while hiding private inventory", () => {
    const moq = filterWholesaleFixtures(catalog, { maxMoq: 10 });
    expect(moq.every((p) => p.minOrderQty <= 10)).toBe(true);

    const stock = filterWholesaleFixtures(catalog, {
      inStockOnly: true,
      hidePrivateStock: true,
    });
    expect(stock.every((p) => p.stockQuantity > 0 && p.showStock)).toBe(true);
    expect(stock.some((p) => !p.showStock)).toBe(false);
  });

  it("skips empty intermediate pages and never duplicates ids", async () => {
    const sorted = filterWholesaleFixtures(catalog, {});
    const dropIds = new Set(sorted.slice(0, 40).map((p) => p.id));
    const result = await collectWholesaleSearchPages({
      catalog,
      filters: {},
      limit: 40,
      dropIds,
    });
    expect(result.pages).toBeGreaterThan(1);
    const ids = result.products.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.some((id) => dropIds.has(id))).toBe(false);
    expect(result.offset % 40).toBe(0);
  });

  it("reports stable end-of-results using server offset/limit", () => {
    const filtered = filterWholesaleFixtures(catalog, { category: "packaging-supplies" });
    const first = paginateWholesaleFixtures(filtered, 0, 40);
    const second = paginateWholesaleFixtures(filtered, first.pagination.offset + first.pagination.limit, 40);
    expect(first.pagination.hasMore).toBe(true);
    expect(second.pagination.offset).toBe(40);
    const end = paginateWholesaleFixtures(filtered, Math.max(0, filtered.length - 10), 40);
    expect(end.pagination.hasMore).toBe(false);
  });
});

describe("wholesale integrity Group A/B helpers still hold", () => {
  it("rejects invalid quantity steps", () => {
    expect(validateWholesaleQuantity(12, 10, 5, 20)).toBe(false);
    expect(validateWholesaleQuantity(15, 10, 5, 20)).toBe(true);
  });

  it("applies MOQ tier pricing and keeps negotiated quote prices", () => {
    const product = {
      unitPrice: 10,
      tiers: [
        { minQuantity: 20, maxQuantity: 49, unitPrice: 8 },
        { minQuantity: 50, maxQuantity: null, unitPrice: 6 },
      ],
    };
    expect(priceForWholesaleQty(product, 20) * 20).toBe(160);
    const negotiated = calculateWholesaleQuoteTotals({
      lines: [{ quantity: 20, unitPrice: 7.5, minOrderQty: 20 }],
    });
    expect(negotiated.lines[0]?.unitPrice).toBe(7.5);
    expect(negotiated.lines[0]?.quantity).toBe(20);
    expect(negotiated.subtotal).toBe(150);
  });

  it("does not silently raise quote quantities to MOQ", () => {
    const totals = calculateWholesaleQuoteTotals({
      lines: [{ quantity: 3, unitPrice: 10, minOrderQty: 10 }],
    });
    expect(totals.lines[0]?.quantity).toBe(3);
  });
});

describe("wholesale integrity Group D — disposable DB transactions", () => {
  beforeAll(async () => {
    await exec(`CREATE SCHEMA ${SCHEMA}`);
    await exec(`
      CREATE TABLE ${SCHEMA}.products (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        stock_quantity INTEGER NOT NULL DEFAULT 0,
        unit_price REAL NOT NULL
      )
    `);
    await exec(`
      CREATE TABLE ${SCHEMA}.inventory (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES ${SCHEMA}.products(id) ON DELETE CASCADE,
        stock_quantity INTEGER NOT NULL DEFAULT 0
      )
    `);
    await exec(`
      CREATE TABLE ${SCHEMA}.tiers (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES ${SCHEMA}.products(id) ON DELETE CASCADE,
        min_quantity INTEGER NOT NULL,
        max_quantity INTEGER,
        unit_price REAL NOT NULL CHECK (unit_price > 0)
      )
    `);
  });

  afterAll(async () => {
    await exec(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  });

  it("rolls back product + inventory when tier insert fails", async () => {
    const beforeProducts = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.products`));
    const beforeCount = Number((beforeProducts as any).rows?.[0]?.c ?? 0);

    let failed = false;
    try {
      await db.transaction(async (tx) => {
        const inserted = await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.products (title, stock_quantity, unit_price)
          VALUES ('Rollback Product', 20, 10)
          RETURNING id
        `));
        const productId = Number((inserted as any).rows?.[0]?.id);
        expect(productId).toBeGreaterThan(0);

        await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.inventory (product_id, stock_quantity)
          VALUES (${productId}, 20)
        `));

        // Force tier failure (CHECK unit_price > 0).
        await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.tiers (product_id, min_quantity, max_quantity, unit_price)
          VALUES (${productId}, 10, 20, -1)
        `));
      });
    } catch {
      failed = true;
    }

    expect(failed).toBe(true);
    const afterProducts = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.products`));
    const afterInventory = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.inventory`));
    const afterTiers = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.tiers`));
    expect(Number((afterProducts as any).rows?.[0]?.c ?? 0)).toBe(beforeCount);
    expect(Number((afterInventory as any).rows?.[0]?.c ?? 0)).toBe(0);
    expect(Number((afterTiers as any).rows?.[0]?.c ?? 0)).toBe(0);
  });

  it("rolls back inventory failure so no orphaned product remains", async () => {
    let failed = false;
    try {
      await db.transaction(async (tx) => {
        const inserted = await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.products (title, stock_quantity, unit_price)
          VALUES ('Orphan Guard', 5, 8)
          RETURNING id
        `));
        const productId = Number((inserted as any).rows?.[0]?.id);
        await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.tiers (product_id, min_quantity, max_quantity, unit_price)
          VALUES (${productId}, 5, NULL, 7)
        `));
        // Force inventory failure with invalid FK product id.
        await tx.execute(sql.raw(`
          INSERT INTO ${SCHEMA}.inventory (product_id, stock_quantity)
          VALUES (999999999, 5)
        `));
      });
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
    const orphans = await db.execute(
      sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.products WHERE title = 'Orphan Guard'`),
    );
    const tiers = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.tiers`));
    expect(Number((orphans as any).rows?.[0]?.c ?? 0)).toBe(0);
    expect(Number((tiers as any).rows?.[0]?.c ?? 0)).toBe(0);
  });

  it("keeps existing tiers when omitted and clears when explicitly empty", () => {
    expect(parseWholesaleTiers(undefined as unknown)).toBeNull();
    expect(parseWholesaleTiers([])).toEqual([]);
    expect(parseWholesaleTiers([{ minQuantity: 10, maxQuantity: 5, unitPrice: 3 }])).toBeNull();
    expect(
      parseWholesaleTiers([{ minQuantity: 10, maxQuantity: 20, unitPrice: 3 }]),
    ).toEqual([{ minQuantity: 10, maxQuantity: 20, unitPrice: 3 }]);
  });

  it("commits a successful create atomically", async () => {
    await db.transaction(async (tx) => {
      const inserted = await tx.execute(sql.raw(`
        INSERT INTO ${SCHEMA}.products (title, stock_quantity, unit_price)
        VALUES ('Committed Product', 40, 12)
        RETURNING id
      `));
      const productId = Number((inserted as any).rows?.[0]?.id);
      await tx.execute(sql.raw(`
        INSERT INTO ${SCHEMA}.inventory (product_id, stock_quantity)
        VALUES (${productId}, 40)
      `));
      await tx.execute(sql.raw(`
        INSERT INTO ${SCHEMA}.tiers (product_id, min_quantity, max_quantity, unit_price)
        VALUES (${productId}, 20, 49, 10), (${productId}, 50, NULL, 8)
      `));
    });

    const products = await db.execute(
      sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.products WHERE title = 'Committed Product'`),
    );
    const inventory = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.inventory`));
    const tiers = await db.execute(sql.raw(`SELECT count(*)::int AS c FROM ${SCHEMA}.tiers`));
    expect(Number((products as any).rows?.[0]?.c ?? 0)).toBe(1);
    expect(Number((inventory as any).rows?.[0]?.c ?? 0)).toBe(1);
    expect(Number((tiers as any).rows?.[0]?.c ?? 0)).toBe(2);
  });
});
