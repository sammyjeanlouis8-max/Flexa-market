/**
 * Referral monetary commissions — separate from referral_points ranking.
 * All money math uses integer minor units (USD cents by default).
 */
import { db, promoPurchaseCommissionsTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { logger } from "./logger";

export const REFERRAL_COMMISSION_MINOR = 40; // $0.40
export const REFERRAL_MIN_PURCHASE_MINOR = 1500; // $15.00 threshold (product > $14.99)
export const REFERRAL_SURCHARGE_MINOR = 50; // $0.50 buyer surcharge

export type ReferralPayoutMode = "stripe" | "web" | "unavailable";

export function toMinor(amount: number): number {
  return Math.round((Number(amount) || 0) * 100);
}

export function fromMinor(minor: number, currency = "USD"): number {
  const n = (Number(minor) || 0) / 100;
  return currency === "USD" ? Math.round(n * 100) / 100 : n;
}

export function currentCycleMonth(d = new Date()): string {
  return d.toISOString().slice(0, 7);
}

/** Account country from profile — never device locale. */
export function normalizeAccountCountry(country: string | null | undefined): string {
  return String(country || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function resolveReferralPayoutMode(input: {
  country: string | null | undefined;
  stripeAccountId?: string | null;
  stripeAccountStatus?: string | null;
}): ReferralPayoutMode {
  const c = normalizeAccountCountry(input.country);
  if (!c) return "unavailable";
  // Haiti / DR: payout requests only on flexamarket.com (web)
  if (
    c === "haiti" ||
    c === "ht" ||
    c.includes("dominican") ||
    c === "do" ||
    c === "republica dominicana"
  ) {
    return "web";
  }
  // US (+ common Connect markets): Stripe Connect when ready; else web onboard
  if (
    c === "united states" ||
    c === "usa" ||
    c === "us" ||
    c === "united states of america" ||
    c === "canada" ||
    c === "ca"
  ) {
    if (input.stripeAccountId && input.stripeAccountStatus === "active") {
      return "stripe";
    }
    // Eligible for Connect but not onboarded — send to web settings
    return "web";
  }
  return "unavailable";
}

export function commissionMinorOf(row: {
  commissionAmountMinor?: number | null;
  commissionAmount?: number | null;
}): number {
  if (row.commissionAmountMinor != null && Number.isFinite(row.commissionAmountMinor)) {
    return Math.max(0, Math.floor(Number(row.commissionAmountMinor)));
  }
  return toMinor(Number(row.commissionAmount) || 0);
}

/** Effective ledger status for UI (derives available from pending + past month). */
export function effectiveCommissionStatus(
  row: { status: string; cycleMonth: string },
  month = currentCycleMonth(),
): string {
  const s = String(row.status || "pending");
  if (s === "withdrawn") return "paid";
  if (s === "pending" && row.cycleMonth < month) return "available";
  if (s === "available") return "available";
  return s;
}

export function isPayoutEligibleStatus(status: string): boolean {
  return status === "available" || status === "failed";
}

/**
 * Award one commission per purchase transaction (idempotent via unique transaction_id).
 * Skips self-referral and sub-threshold purchases.
 */
export async function awardReferralCommission(input: {
  referrerUserId: number;
  buyerUserId: number;
  transactionId: number;
  purchaseAmount: number;
  currency?: string;
}): Promise<{ awarded: boolean; reason?: string }> {
  const { referrerUserId, buyerUserId, transactionId, purchaseAmount } = input;
  if (!referrerUserId || !buyerUserId || !transactionId) {
    return { awarded: false, reason: "missing_ids" };
  }
  if (referrerUserId === buyerUserId) {
    return { awarded: false, reason: "self_referral" };
  }
  const purchaseMinor = toMinor(purchaseAmount);
  if (purchaseMinor <= REFERRAL_MIN_PURCHASE_MINOR - 1) {
    // productPrice > 14.99 → minor >= 1500 when rounded; keep > 14.99 semantics
    if (purchaseAmount <= 14.99) {
      return { awarded: false, reason: "below_threshold" };
    }
  }

  const cycleMonth = currentCycleMonth();
  const currency = (input.currency || "USD").toUpperCase().slice(0, 8);

  try {
    await db.insert(promoPurchaseCommissionsTable).values({
      referrerUserId,
      buyerUserId,
      transactionId,
      purchaseAmount,
      commissionAmount: fromMinor(REFERRAL_COMMISSION_MINOR),
      purchaseAmountMinor: purchaseMinor,
      commissionAmountMinor: REFERRAL_COMMISSION_MINOR,
      currency,
      cycleMonth,
      status: "pending",
    });
    return { awarded: true };
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err);
    if (/unique|duplicate|promo_purchase_commissions_tx_uidx/i.test(msg)) {
      return { awarded: false, reason: "duplicate" };
    }
    logger.error({ err, transactionId }, "awardReferralCommission failed");
    throw err;
  }
}

/** Reverse commissions tied to a refunded / cancelled purchase. */
export async function reverseReferralCommissionForTransaction(
  transactionId: number,
): Promise<number> {
  const rows = await db
    .select()
    .from(promoPurchaseCommissionsTable)
    .where(eq(promoPurchaseCommissionsTable.transactionId, transactionId));

  let n = 0;
  for (const row of rows) {
    const eff = effectiveCommissionStatus(row);
    if (eff === "paid" || eff === "processing" || row.status === "reversed") continue;
    await db
      .update(promoPurchaseCommissionsTable)
      .set({ status: "reversed", updatedAt: new Date() })
      .where(eq(promoPurchaseCommissionsTable.id, row.id));
    n += 1;
  }
  return n;
}

export async function loadAvailableCommissionRows(userId: number) {
  const month = currentCycleMonth();
  const rows = await db
    .select()
    .from(promoPurchaseCommissionsTable)
    .where(eq(promoPurchaseCommissionsTable.referrerUserId, userId))
    .orderBy(desc(promoPurchaseCommissionsTable.createdAt));

  return rows.filter((r) => {
    const eff = effectiveCommissionStatus(r, month);
    return isPayoutEligibleStatus(eff) || (r.status === "pending" && r.cycleMonth < month);
  });
}

export async function sumCommissionBuckets(userId: number) {
  const month = currentCycleMonth();
  const rows = await db
    .select()
    .from(promoPurchaseCommissionsTable)
    .where(eq(promoPurchaseCommissionsTable.referrerUserId, userId));

  let pendingMinor = 0;
  let availableMinor = 0;
  let paidMinor = 0;
  let processingMinor = 0;
  let reversedMinor = 0;
  let currency = "USD";

  for (const r of rows) {
    const minor = commissionMinorOf(r);
    currency = r.currency || currency;
    const eff = effectiveCommissionStatus(r, month);
    if (eff === "pending") pendingMinor += minor;
    else if (eff === "available" || eff === "failed") availableMinor += minor;
    else if (eff === "processing") processingMinor += minor;
    else if (eff === "paid" || r.status === "withdrawn") paidMinor += minor;
    else if (eff === "reversed") reversedMinor += minor;
  }

  return {
    currency,
    pendingMinor,
    availableMinor,
    paidMinor,
    processingMinor,
    reversedMinor,
    totalEarnedMinor: pendingMinor + availableMinor + processingMinor + paidMinor,
    month,
  };
}
