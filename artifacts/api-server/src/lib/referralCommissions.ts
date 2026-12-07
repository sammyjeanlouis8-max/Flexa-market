/**
 * Referral monetary commissions — separate from referral_points ranking.
 * Money is always integer minor units (USD cents).
 *
 * Rules (product):
 * - Commission = referral_pct × Flexa Market net revenue (transactions.commission_amount)
 * - One successful commission per referred user (first qualifying purchase OR sale)
 * - Available after delivery completion + validation (refund) period
 * - Cancelled / refunded / fraudulent → reverse (not payable)
 */
import { db, promoPurchaseCommissionsTable, platformSettingsTable } from "@workspace/db";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { logger } from "./logger";

export const DEFAULT_REFERRAL_OF_NET_PCT = 0.05; // 5% of platform net revenue
export const DEFAULT_MIN_PAYOUT_MINOR = 500; // $5.00
export const DEFAULT_VALIDATION_DAYS = 14;
export const DEFAULT_PAYOUT_METHODS = "stripe,fm_card";

export type ReferralPayoutMethod = "stripe" | "fm_card";

export type ReferralSettings = {
  referralOfNetPct: number;
  minPayoutMinor: number;
  validationDays: number;
  /** Comma list: stripe,fm_card */
  payoutMethods: string;
  /** Comma list of account countries allowed; empty = all with methods */
  countryAllowlist: string;
  requirePayoutApproval: boolean;
};

const settingsCache: { at: number; value: ReferralSettings | null } = { at: 0, value: null };
const CACHE_MS = 30_000;

async function readSetting(key: string, fallback: string): Promise<string> {
  const [row] = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, key))
    .limit(1);
  return row?.value != null ? String(row.value) : fallback;
}

export async function writeReferralSetting(key: string, value: string): Promise<void> {
  const existing = await db
    .select()
    .from(platformSettingsTable)
    .where(eq(platformSettingsTable.key, key))
    .limit(1);
  if (existing.length === 0) {
    await db.insert(platformSettingsTable).values({ key, value });
  } else {
    await db
      .update(platformSettingsTable)
      .set({ value, updatedAt: new Date() })
      .where(eq(platformSettingsTable.key, key));
  }
  settingsCache.value = null;
}

export async function getReferralSettings(): Promise<ReferralSettings> {
  if (settingsCache.value && Date.now() - settingsCache.at < CACHE_MS) {
    return settingsCache.value;
  }
  const [
    pctRaw,
    minRaw,
    daysRaw,
    methodsRaw,
    countriesRaw,
    approvalRaw,
  ] = await Promise.all([
    readSetting("referral_of_net_revenue_pct", String(DEFAULT_REFERRAL_OF_NET_PCT)),
    readSetting("referral_min_payout_minor", String(DEFAULT_MIN_PAYOUT_MINOR)),
    readSetting("referral_validation_days", String(DEFAULT_VALIDATION_DAYS)),
    readSetting("referral_payout_methods", DEFAULT_PAYOUT_METHODS),
    readSetting("referral_payout_countries", ""),
    readSetting("referral_payout_require_approval", "false"),
  ]);
  let pct = parseFloat(pctRaw);
  if (!Number.isFinite(pct) || pct < 0 || pct > 0.5) pct = DEFAULT_REFERRAL_OF_NET_PCT;
  let minPayoutMinor = parseInt(minRaw, 10);
  if (!Number.isFinite(minPayoutMinor) || minPayoutMinor < 0) minPayoutMinor = DEFAULT_MIN_PAYOUT_MINOR;
  let validationDays = parseInt(daysRaw, 10);
  if (!Number.isFinite(validationDays) || validationDays < 0 || validationDays > 90) {
    validationDays = DEFAULT_VALIDATION_DAYS;
  }
  const value: ReferralSettings = {
    referralOfNetPct: pct,
    minPayoutMinor,
    validationDays,
    payoutMethods: methodsRaw || DEFAULT_PAYOUT_METHODS,
    countryAllowlist: countriesRaw || "",
    requirePayoutApproval: approvalRaw === "true" || approvalRaw === "1",
  };
  settingsCache.value = value;
  settingsCache.at = Date.now();
  return value;
}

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

export function isHaitiAccount(country: string | null | undefined): boolean {
  const c = normalizeAccountCountry(country);
  return c === "haiti" || c === "ht";
}

/**
 * Methods offered on the website payout sheet.
 * Haiti: both Stripe Connect and FM Card stay selectable (Stripe verifies eligibility).
 * Native apps never receive fm_card as executable — UI redirects to web.
 */
export function resolveAvailablePayoutMethods(input: {
  country: string | null | undefined;
  settings: ReferralSettings;
  stripeAccountId?: string | null;
  stripeAccountStatus?: string | null;
}): {
  methods: ReferralPayoutMethod[];
  stripeConnectReady: boolean;
  primaryHint: "stripe" | "fm_card" | "onboard_stripe";
} {
  const allowed = new Set(
    input.settings.payoutMethods
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
  const allowlist = input.settings.countryAllowlist
    .split(",")
    .map((s) => normalizeAccountCountry(s))
    .filter(Boolean);
  const country = normalizeAccountCountry(input.country);
  if (allowlist.length > 0 && country && !allowlist.includes(country)) {
    return { methods: [], stripeConnectReady: false, primaryHint: "onboard_stripe" };
  }

  const methods: ReferralPayoutMethod[] = [];
  if (allowed.has("stripe")) methods.push("stripe");
  if (allowed.has("fm_card")) methods.push("fm_card");

  // Haiti / DR: both remain visible when enabled in settings (do not auto-hide Stripe).
  const stripeConnectReady =
    !!input.stripeAccountId && input.stripeAccountStatus === "active";

  let primaryHint: "stripe" | "fm_card" | "onboard_stripe" = "fm_card";
  if (methods.includes("stripe") && stripeConnectReady) primaryHint = "stripe";
  else if (methods.includes("stripe") && !stripeConnectReady) primaryHint = "onboard_stripe";
  else if (methods.includes("fm_card")) primaryHint = "fm_card";

  return { methods, stripeConnectReady, primaryHint };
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

export function effectiveCommissionStatus(
  row: {
    status: string;
    cycleMonth?: string | null;
    availableAt?: Date | string | null;
  },
  now = new Date(),
): string {
  const s = String(row.status || "pending");
  if (s === "withdrawn") return "paid";
  if (s === "reversed" || s === "paid" || s === "processing" || s === "failed" || s === "available") {
    return s === "withdrawn" ? "paid" : s;
  }
  if (s === "pending") {
    if (row.availableAt) {
      const at = new Date(row.availableAt);
      if (!Number.isNaN(at.getTime()) && at.getTime() <= now.getTime()) return "available";
    }
    // Legacy month lock fallback
    if (row.cycleMonth && row.cycleMonth < currentCycleMonth(now)) return "available";
    return "pending";
  }
  return s;
}

export function isPayoutEligibleStatus(status: string): boolean {
  return status === "available" || status === "failed";
}

export function computeReferralCommissionMinor(
  platformRevenueAmount: number,
  referralOfNetPct: number,
): number {
  const platformMinor = toMinor(platformRevenueAmount);
  if (platformMinor <= 0 || referralOfNetPct <= 0) return 0;
  return Math.max(0, Math.floor(platformMinor * referralOfNetPct));
}

/**
 * Award at most one commission per referred user (idempotent per transaction_id + referred user).
 */
export async function awardReferralCommission(input: {
  referrerUserId: number;
  /** The invited user (buyer on purchase, seller on first sale). */
  referredUserId: number;
  transactionId: number;
  /** Flexa Market net revenue for this order (transactions.commission_amount). */
  platformRevenueAmount: number;
  purchaseAmount: number;
  currency?: string;
  sourceType?: "purchase" | "sale";
  /** When order completed / delivered — starts validation window. */
  completedAt?: Date | null;
}): Promise<{ awarded: boolean; reason?: string; amountMinor?: number }> {
  const {
    referrerUserId,
    referredUserId,
    transactionId,
    platformRevenueAmount,
    purchaseAmount,
  } = input;
  if (!referrerUserId || !referredUserId || !transactionId) {
    return { awarded: false, reason: "missing_ids" };
  }
  if (referrerUserId === referredUserId) {
    return { awarded: false, reason: "self_referral" };
  }

  // One successful (non-reversed) commission per referred user.
  const [existingForUser] = await db
    .select({ id: promoPurchaseCommissionsTable.id })
    .from(promoPurchaseCommissionsTable)
    .where(
      and(
        eq(promoPurchaseCommissionsTable.buyerUserId, referredUserId),
        ne(promoPurchaseCommissionsTable.status, "reversed"),
      ),
    )
    .limit(1);
  if (existingForUser) {
    return { awarded: false, reason: "already_awarded_for_referred_user" };
  }

  const settings = await getReferralSettings();
  const amountMinor = computeReferralCommissionMinor(
    platformRevenueAmount,
    settings.referralOfNetPct,
  );
  if (amountMinor <= 0) {
    return { awarded: false, reason: "zero_commission" };
  }

  const completedAt = input.completedAt ?? null;
  const availableAt = completedAt
    ? new Date(completedAt.getTime() + settings.validationDays * 24 * 60 * 60 * 1000)
    : null;
  const status = availableAt && availableAt.getTime() <= Date.now() ? "available" : "pending";
  const cycleMonth = currentCycleMonth();
  const currency = (input.currency || "USD").toUpperCase().slice(0, 8);

  try {
    await db.insert(promoPurchaseCommissionsTable).values({
      referrerUserId,
      buyerUserId: referredUserId,
      transactionId,
      purchaseAmount,
      commissionAmount: fromMinor(amountMinor),
      purchaseAmountMinor: toMinor(purchaseAmount),
      commissionAmountMinor: amountMinor,
      currency,
      cycleMonth,
      status,
      availableAt: availableAt ?? undefined,
      platformRevenueMinor: toMinor(platformRevenueAmount),
      referralRateBps: Math.round(settings.referralOfNetPct * 10_000),
      sourceType: input.sourceType || "purchase",
    } as any);
    return { awarded: true, amountMinor };
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err);
    if (/unique|duplicate|promo_purchase_commissions_tx/i.test(msg)) {
      return { awarded: false, reason: "duplicate" };
    }
    logger.error({ err, transactionId }, "awardReferralCommission failed");
    throw err;
  }
}

/** Mark pending commissions available after delivery + validation window start. */
export async function scheduleReferralCommissionAvailability(
  transactionId: number,
  completedAt = new Date(),
): Promise<number> {
  const settings = await getReferralSettings();
  const availableAt = new Date(
    completedAt.getTime() + settings.validationDays * 24 * 60 * 60 * 1000,
  );
  const result = await db
    .update(promoPurchaseCommissionsTable)
    .set({
      availableAt,
      updatedAt: new Date(),
      status: availableAt.getTime() <= Date.now() ? "available" : "pending",
    } as any)
    .where(
      and(
        eq(promoPurchaseCommissionsTable.transactionId, transactionId),
        eq(promoPurchaseCommissionsTable.status, "pending"),
      ),
    )
    .returning({ id: promoPurchaseCommissionsTable.id });
  return result.length;
}

/** Reverse commissions tied to a refunded / cancelled purchase (not yet paid). */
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

/**
 * After partial refund: scale unpaid commission by remaining platform revenue ratio.
 */
export async function recalculateReferralCommissionAfterPartialRefund(input: {
  transactionId: number;
  /** Remaining Flexa net revenue after partial refund (USD). */
  remainingPlatformRevenue: number;
}): Promise<void> {
  const [row] = await db
    .select()
    .from(promoPurchaseCommissionsTable)
    .where(eq(promoPurchaseCommissionsTable.transactionId, input.transactionId))
    .limit(1);
  if (!row) return;
  const eff = effectiveCommissionStatus(row);
  if (eff === "paid" || eff === "processing" || row.status === "reversed") return;

  const settings = await getReferralSettings();
  const newMinor = computeReferralCommissionMinor(
    input.remainingPlatformRevenue,
    settings.referralOfNetPct,
  );
  if (newMinor <= 0) {
    await db
      .update(promoPurchaseCommissionsTable)
      .set({ status: "reversed", updatedAt: new Date(), commissionAmountMinor: 0 } as any)
      .where(eq(promoPurchaseCommissionsTable.id, row.id));
    return;
  }
  await db
    .update(promoPurchaseCommissionsTable)
    .set({
      commissionAmountMinor: newMinor,
      commissionAmount: fromMinor(newMinor),
      platformRevenueMinor: toMinor(input.remainingPlatformRevenue),
      updatedAt: new Date(),
    } as any)
    .where(eq(promoPurchaseCommissionsTable.id, row.id));
}

export async function loadAvailableCommissionRows(userId: number) {
  const rows = await db
    .select()
    .from(promoPurchaseCommissionsTable)
    .where(eq(promoPurchaseCommissionsTable.referrerUserId, userId))
    .orderBy(desc(promoPurchaseCommissionsTable.createdAt));

  return rows.filter((r) => isPayoutEligibleStatus(effectiveCommissionStatus(r)));
}

export async function sumCommissionBuckets(userId: number) {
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
    currency = (r as any).currency || currency;
    const eff = effectiveCommissionStatus(r);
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
    month: currentCycleMonth(),
  };
}
