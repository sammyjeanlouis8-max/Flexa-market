import { db, listingsTable, usersTable } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { marketLimitPayload, resolveSellerEntitlement } from "./sellerPlans";

const ACTIVE_MARKET = and(
  eq(listingsTable.status, "available"),
  eq(listingsTable.moderationStatus, "approved"),
  sql`coalesce(${listingsTable.lifecycleStatus}, 'published') NOT IN ('suspended', 'archived')`,
);

export async function countActiveMarketListings(sellerId: number, client: typeof db = db): Promise<number> {
  const [row] = await client
    .select({ count: sql<number>`COUNT(*)` })
    .from(listingsTable)
    .where(and(eq(listingsTable.sellerId, sellerId), ACTIVE_MARKET));
  return Number(row?.count ?? 0);
}

type QuotaOk = {
  ok: true;
  entitlement: ReturnType<typeof resolveSellerEntitlement>;
  activeCount: number;
};
type QuotaFail = {
  ok: false;
  status: number;
  body: ReturnType<typeof marketLimitPayload>;
};

async function evaluateQuota(opts: {
  sellerId: number;
  isAdmin?: boolean;
  lang?: string | null;
  alreadyActive?: boolean;
  client: typeof db;
}): Promise<QuotaOk | QuotaFail> {
  const [u] = await opts.client
    .select({ plan: usersTable.subscriptionPlan, end: usersTable.subscriptionExpiresAt })
    .from(usersTable)
    .where(eq(usersTable.id, opts.sellerId));
  const entitlement = resolveSellerEntitlement(u?.plan, u?.end);
  const activeCount = await countActiveMarketListings(opts.sellerId, opts.client);
  if (opts.isAdmin) return { ok: true, entitlement, activeCount };
  const cap = entitlement.marketListingLimit;
  if (cap !== null && !opts.alreadyActive && activeCount >= cap) {
    return { ok: false, status: 403, body: marketLimitPayload(cap, opts.lang, activeCount) };
  }
  return { ok: true, entitlement, activeCount };
}

/**
 * Ensure publishing one more Market listing would not exceed the seller's
 * verified entitlement. Uses an advisory lock per seller unless the caller
 * already holds one (`opts.client` inside an open transaction with lock).
 */
export async function assertCanActivateMarketListing(opts: {
  sellerId: number;
  isAdmin?: boolean;
  lang?: string | null;
  /** When republishing an already-active listing, skip the count bump. */
  alreadyActive?: boolean;
  client?: typeof db;
  /** Set when caller already took `pg_advisory_xact_lock(sellerId)`. */
  lockHeld?: boolean;
}): Promise<QuotaOk | QuotaFail> {
  if (opts.isAdmin) {
    return evaluateQuota({ ...opts, client: opts.client ?? db, isAdmin: true });
  }

  if (opts.lockHeld && opts.client) {
    return evaluateQuota({ ...opts, client: opts.client });
  }

  const client = opts.client ?? db;
  return client.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${opts.sellerId})`);
    const [u] = await tx
      .select({ plan: usersTable.subscriptionPlan, end: usersTable.subscriptionExpiresAt })
      .from(usersTable)
      .where(eq(usersTable.id, opts.sellerId))
      .for("update");
    const entitlement = resolveSellerEntitlement(u?.plan, u?.end);
    const activeCount = await countActiveMarketListings(opts.sellerId, tx as any);
    const cap = entitlement.marketListingLimit;
    if (cap !== null && !opts.alreadyActive && activeCount >= cap) {
      return { ok: false as const, status: 403, body: marketLimitPayload(cap, opts.lang, activeCount) };
    }
    return { ok: true as const, entitlement, activeCount };
  });
}
