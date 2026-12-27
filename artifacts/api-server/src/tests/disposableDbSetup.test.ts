import { afterAll, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, pool } from "@workspace/db";
import { runStartupMigrations } from "../lib/migrations";

const enabled = process.env.FLEXA_DISPOSABLE_DB_SETUP === "1";
it.skipIf(!enabled)("initializes only the disposable CI database", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.pathname !== "/flexa_qa") {
    throw new Error("Refusing to run setup migrations outside the disposable CI database");
  }
  await runStartupMigrations();
  const result = await db.execute(sql`
    SELECT to_regclass('public.digital_service_settlements') IS NOT NULL AS settlements,
      to_regclass('public.digital_chat_checkout_sessions') IS NOT NULL AS payment_sessions,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='restaurant_reservations' AND column_name='payment_status') AS reservation_payment,
      EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
        AND table_name='digital_service_orders' AND column_name='buyer_accepted_at') AS buyer_acceptance
  `);
  expect(result.rows[0]).toMatchObject({
    settlements: true, payment_sessions: true, reservation_payment: true, buyer_acceptance: true,
  });
}, 180_000);
afterAll(async () => { if (enabled) await pool.end(); });
