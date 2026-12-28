import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

let listingReactionsReady: Promise<void> | null = null;

/** True when Postgres reports a missing relation / undefined table. */
export function isMissingRelationError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const code = (err as { code?: string } | null)?.code;
  return (
    code === "42P01" ||
    /relation .* does not exist/i.test(msg) ||
    /undefined_table/i.test(msg)
  );
}

/**
 * Idempotent DDL for product thumbs-up / thumbs-down.
 * Startup migrations mark this block non-fatal; if comment_reactions failed in the
 * same multi-statement query, listing_reactions can be missing while GET engagement
 * (no auth) still returns 200 — then POST /reactions 500s as "Internal server error".
 */
export async function ensureListingReactionsSchema(): Promise<void> {
  if (!listingReactionsReady) {
    listingReactionsReady = (async () => {
      await db.execute(sql.raw(`
        CREATE TABLE IF NOT EXISTS listing_reactions (
          id SERIAL PRIMARY KEY,
          listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          reaction TEXT NOT NULL CHECK (reaction IN ('like','dislike')),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (user_id, listing_id)
        )
      `));
      await db.execute(sql.raw(`
        CREATE INDEX IF NOT EXISTS listing_reactions_listing_idx
          ON listing_reactions(listing_id)
      `));
      await db.execute(sql.raw(`
        CREATE UNIQUE INDEX IF NOT EXISTS listing_reactions_user_listing_uidx
          ON listing_reactions(user_id, listing_id)
      `));
      // Best-effort aggregates — missing cols must not block likes.
      try {
        await db.execute(sql.raw(`
          ALTER TABLE listings
            ADD COLUMN IF NOT EXISTS like_count INTEGER NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS dislike_count INTEGER NOT NULL DEFAULT 0
        `));
      } catch {
        /* non-fatal */
      }
    })().catch((err) => {
      listingReactionsReady = null;
      throw err;
    });
  }
  await listingReactionsReady;
}

/** Test helper — reset memoization between cases. */
export function resetListingReactionsSchemaCache(): void {
  listingReactionsReady = null;
}
