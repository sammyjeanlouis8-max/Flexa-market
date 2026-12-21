import pg from "pg";
import * as schema from "./schema";
import { databaseTransport } from "./transport";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Pool sizing: default 15 (was 10). Override with PG_POOL_MAX for DO capacity planning.
// Keep well under managed Postgres connection limits when running multiple app instances.
const poolMax = Math.min(
  40,
  Math.max(5, Number.parseInt(process.env.PG_POOL_MAX ?? "15", 10) || 15),
);

export const pool = new Pool({
  ...databaseTransport(process.env.DATABASE_URL),
  keepAlive: true,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  max: poolMax,
});

pool.on("error", (_err) => {
  // Prevent crash on idle client errors; pool reconnects automatically
});

import { drizzle } from "drizzle-orm/node-postgres";
export const db = drizzle(pool, { schema });

export * from "./schema";
