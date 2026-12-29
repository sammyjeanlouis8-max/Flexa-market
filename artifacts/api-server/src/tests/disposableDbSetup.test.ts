import { afterAll, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { runStartupMigrations } from "../lib/migrations";
import { logger } from "../lib/logger";

const enabled = process.env.FLEXA_DISPOSABLE_DB_SETUP === "1";
it.skipIf(!enabled)("initializes only the disposable CI database", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") {
    throw new Error("Refusing to run setup migrations outside the disposable CI database");
  }
  // Exercise real PostgreSQL, not a mocked migration: spy calls through to the database.
  vi.stubEnv("FLEXA_MUSIC_ENABLED", "false");
  // Drizzle returns a lazy PgRaw thenable. Awaiting the spy results again
  // would execute SQL twice. Observe the original execution instead.
  let rejectedExecutions = 0;
  const originalExecute = db.execute.bind(db);
  const execute = vi.spyOn(db, "execute").mockImplementation((query) => {
    const raw = originalExecute(query);
    const run = raw.execute.bind(raw);
    raw.execute = () => {
      try {
        const pending = run();
        void pending.catch(() => { rejectedExecutions += 1; });
        return pending;
      } catch (error) {
        rejectedExecutions += 1;
        throw error;
      }
    };
    return raw;
  });
  const migrationInfo = vi.spyOn(logger, "info");
  try {
    await runStartupMigrations();
    const summaries = migrationInfo.mock.calls.filter((args) => args[1] === "Startup migrations complete");
    expect(summaries).toHaveLength(1);
    const summary = summaries[0]?.[0];
    console.info("DISPOSABLE_POSTGRES_MIGRATION_SUMMARY", JSON.stringify(summary));
    expect(summary).toMatchObject({ failed: 0, applied: expect.any(Number) });
    expect(execute.mock.results.filter((entry) => entry.type === "throw")).toHaveLength(0);
    expect(rejectedExecutions).toBe(0);
    const dialect = new PgDialect();
    const queries = execute.mock.calls.map(([query]) =>
      typeof query === "string" ? query : dialect.sqlToQuery(query.getSQL()).sql,
    );
    expect(queries.some((query) => /CREATE TABLE IF NOT EXISTS music_purchases/i.test(query))).toBe(true);
    expect(queries.some((query) => /INSERT INTO music_earnings/i.test(query))).toBe(false);
    expect(queries.some((query) => /UPDATE music_tracks SET is_active = TRUE WHERE is_active = FALSE/i.test(query))).toBe(false);
  } finally {
    migrationInfo.mockRestore();
    execute.mockRestore();
    vi.unstubAllEnvs();
  }
  const result = await db.execute(sql`
    SELECT to_regclass('public.digital_service_settlements') IS NOT NULL AS settlements,
      to_regclass('public.music_purchases') IS NOT NULL AS music_purchases,
      to_regclass('public.music_earnings') IS NOT NULL AS music_earnings,
      to_regclass('public.digital_chat_checkout_sessions') IS NOT NULL AS payment_sessions,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='restaurant_reservations' AND column_name='payment_status') AS reservation_payment,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='digital_service_orders' AND column_name='buyer_accepted_at') AS buyer_acceptance
  `);
  expect(result.rows[0]).toMatchObject({
    settlements: true, payment_sessions: true, reservation_payment: true, buyer_acceptance: true,
    music_purchases: true, music_earnings: true,
  });
}, 180_000);
afterAll(async () => { if (enabled) await pool.end(); });
