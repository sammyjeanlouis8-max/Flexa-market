import { recoveryTarget, reverseSellerTransfer } from "./sellerTransferRecovery";
import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import {
  db,
  settlementRecoveryReservationsTable,
  sellerTransferRecoveriesTable,
  transactionsTable,
  usersTable,
} from "@workspace/db";
import { getStripeClient } from "./stripeClient";
import { requireActiveStripeDestination } from "./usSellerPayoutPolicy";
import { sellerSettlementUsd, sellerTransferParams, matchingSellerTransfer, escrowTransferIdempotencyKey, withVerifiedSellerTransferSource } from "./escrowSettlement";
import { hasSettlementHold } from "./settlementHold";
import { recordSellerSettlement } from "./sellerSettlementLedger";
import { getEmergencyBlock } from "./emergencyControls";
import { isPayoutBlocked } from "./settlementEligibility";
import { logger } from "./logger";

// Advance past failed rows so a batch of long-lived Stripe errors cannot
// starve later orders. Correctness relies only on the database locks.
let recoveryCursor = 0;
const STALE_AFTER_MS = 10 * 60 * 1000;

export function staleSettlementRecoveryAction(input: {
  providerTransferFound: boolean;
  payoutEligibilityBlocked: boolean;
}): "finalize_provider_transfer" | "retry_with_idempotency_key" | "hold_for_recovery" {
  if (input.providerTransferFound) return "finalize_provider_transfer";
  if (input.payoutEligibilityBlocked) return "hold_for_recovery";
  return "retry_with_idempotency_key";
}

export function shouldDeferSettlementMutation(settlementStatus: string | null | undefined): boolean {
  return settlementStatus === "processing";
}

export function aggregateRefundPaymentStatus(
  totalCents: number,
  successfulRefundCents: number,
): "refunded" | "partially_refunded" {
  return successfulRefundCents >= totalCents ? "refunded" : "partially_refunded";
}

export async function resolveRecoveryProviderTransfer(input: {
  providerTransferId: string | null;
  payoutEligibilityBlocked: boolean;
  createTransfer: () => Promise<string>;
}): Promise<{
  action: "finalize_provider_transfer" | "retry_with_idempotency_key" | "hold_for_recovery";
  transferId: string | null;
}> {
  const action = staleSettlementRecoveryAction({
    providerTransferFound: !!input.providerTransferId,
    payoutEligibilityBlocked: input.payoutEligibilityBlocked,
  });
  if (action === "hold_for_recovery") return { action, transferId: null };
  if (input.providerTransferId) return { action, transferId: input.providerTransferId };
  return { action, transferId: await input.createTransfer() };
}

const PROVIDER_STATUS_RANK: Record<string, number> = {
  failed: 0,
  canceled: 0,
  pending: 10,
  approval_required: 20,
  processing: 30,
  reconciliation_required: 30,
  paid: 90,
  succeeded: 100,
};

export function monotonicProviderStatus(previous: string | null | undefined, incoming: string): string {
  return (PROVIDER_STATUS_RANK[incoming] ?? 10) >= (PROVIDER_STATUS_RANK[previous ?? ""] ?? -1)
    ? incoming
    : previous!;
}

export async function upsertSettlementRecoveryReservationInTransaction(
  tx: any,
  input: {
    transactionId: number;
    kind: "refund" | "dispute" | "provider";
    referenceId: string;
    reason: string;
    payload?: Record<string, unknown>;
  },
): Promise<void> {
  const [existing] = await tx.select().from(settlementRecoveryReservationsTable).where(and(
    eq(settlementRecoveryReservationsTable.transactionId, input.transactionId),
    eq(settlementRecoveryReservationsTable.kind, input.kind),
    eq(settlementRecoveryReservationsTable.referenceId, input.referenceId),
  )).for("update");
  const incomingPayload = input.payload ?? {};
  const previousPayload = (existing?.payload as Record<string, unknown> | null) ?? {};
  const payload = {
    ...previousPayload,
    ...incomingPayload,
    ...(incomingPayload.providerStatus || previousPayload.providerStatus
      ? { providerStatus: monotonicProviderStatus(
        String(previousPayload.providerStatus ?? ""),
        String(incomingPayload.providerStatus ?? previousPayload.providerStatus),
      ) }
      : {}),
  };
  const previousStatus = String(previousPayload.providerStatus ?? "");
  const mergedProviderStatus = String(payload.providerStatus ?? "");
  if (existing) {
    const remainsResolved = existing.status === "resolved" && mergedProviderStatus === previousStatus;
    await tx.update(settlementRecoveryReservationsTable).set({
      status: remainsResolved ? "resolved" : "pending",
      reason: input.reason,
      payload,
      resolvedAt: remainsResolved ? existing.resolvedAt : null,
    }).where(eq(settlementRecoveryReservationsTable.id, existing.id));
  } else {
    await tx.insert(settlementRecoveryReservationsTable).values({
      transactionId: input.transactionId,
      kind: input.kind,
      referenceId: input.referenceId,
      reason: input.reason,
      payload,
    });
  }
}

export async function recordSettlementRecoveryReservation(input: {
  transactionId: number;
  kind: "refund" | "dispute" | "provider";
  referenceId: string;
  reason: string;
  payload?: Record<string, unknown>;
}): Promise<void> {
  await db.transaction(async tx => upsertSettlementRecoveryReservationInTransaction(tx, input));
}

export async function applyDeferredRecoveryForSettlement(transactionId: number): Promise<void> {
  // Commit the exact request before contacting Stripe. Hold the purchase
  // lock again through execution so competing workers resume the same plan.
  for (;;) {
    const again = await db.transaction(async recoveryTx => {
      const [order] = await recoveryTx.select().from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId)).for("update");
      if (!order || (!order.escrowReleased && order.settlementStatus !== "paid")) return false;
      const reservations = await recoveryTx.select().from(settlementRecoveryReservationsTable)
        .where(eq(settlementRecoveryReservationsTable.transactionId, transactionId))
        .orderBy(settlementRecoveryReservationsTable.id).for("update");
      const eligible = reservations.filter(r => {
        const p = r.payload as Record<string, unknown> | null;
        return r.kind === "refund" ? p?.providerStatus === "succeeded"
          : r.kind === "dispute" && p?.disputeStatus === "lost";
      });
      const ids = eligible.filter(r => r.status === "pending").map(r => r.id);
      if (!eligible.length) return false;
      const total = Math.round((order.buyerTotal ?? (order.amount + (order.deliveryFeeUsd ?? 0) + (order.buyerFeeAmount ?? 0))) * 100);
      let refunds = 0;
      let disputes = 0;
      for (const r of eligible) {
        const p = r.payload as Record<string, unknown>;
        const amount = Number(p.amountCents ?? Math.round(Number(p.amountUsd) * 100));
        if (!Number.isSafeInteger(amount) || amount < 0 || String(p.currency ?? order.currency).toUpperCase() !== "USD") {
          throw new Error("Invalid recovery source");
        }
        if (r.kind === "refund") refunds += amount;
        else disputes += amount;
      }
      if (ids.length && refunds && !disputes && order.paymentStatus !== "disputed") {
        await recoveryTx.update(transactionsTable).set({
          paymentStatus: aggregateRefundPaymentStatus(total, refunds),
        }).where(eq(transactionsTable.id, transactionId));
      }
      if (!order.stripeTransferId || !order.sellerUserId || order.type !== "purchase" ||
          order.currency.toUpperCase() !== "USD") return false;
      const ledger = await recoveryTx.select().from(sellerTransferRecoveriesTable)
        .where(eq(sellerTransferRecoveriesTable.transactionId, transactionId))
        .orderBy(sellerTransferRecoveriesTable.targetCents).for("update");
      const original = Math.round(sellerSettlementUsd(order) * 100);
      const transferId = order.stripeTransferId;
      const recovered = ledger.reduce((n, row) => n + row.recoveredCents, 0);
      const booked = recovered + ledger.reduce((n, row) => n + row.debtCents, 0);
      if (ledger.some(row => row.transferId !== transferId || row.originalCents !== original ||
          row.sellerId !== order.sellerUserId)) throw new Error("Recovery ledger mismatch");
      // Only advance the Stripe key after a definitive insufficient balance.
      // A timeout or failed SQL commit reuses the exact same key and amount.
      const pending = ledger.find(row => row.status === "pending") ??
        ledger.find(row => row.status === "seller_debt" && row.retryAt && row.retryAt <= new Date());
      if (pending) {
        // Different orders can draw on the same connected balance.
        await recoveryTx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${pending.accountId}, 936))`);
        const reversalId = await reverseSellerTransfer(await getStripeClient(), {
          orderId: transactionId, account: pending.accountId, transferId, original,
          paymentIntentId: order.stripePaymentIntentId,
          recovered, amount: pending.amountCents,
          key: pending.insufficientCount ? `${pending.recoveryKey}-debt-${pending.insufficientCount}` : pending.recoveryKey,
        });
        await recoveryTx.update(sellerTransferRecoveriesTable).set({
          status: reversalId ? "reversed" : "seller_debt",
          reversalId, completedAt: reversalId ? new Date() : null,
          insufficientCount: pending.insufficientCount + (reversalId ? 0 : 1),
          debtRecordedAt: pending.debtRecordedAt ?? (reversalId ? null : new Date()),
          retryAt: reversalId ? null : new Date(Date.now() + 3600_000 * Math.min(24, 2 ** pending.insufficientCount)),
          recoveredCents: reversalId ? pending.amountCents : 0,
          debtCents: reversalId ? 0 : pending.amountCents,
        }).where(eq(sellerTransferRecoveriesTable.recoveryKey, pending.recoveryKey));
        return true;
      }
      const target = refunds + disputes ? recoveryTarget(original, refunds + disputes, total) : 0;
      if (target < booked) throw new Error("Recovery source mismatch");
      if (target > booked) {
        const [seller] = await recoveryTx.select({ account: usersTable.stripeAccountId })
          .from(usersTable).where(eq(usersTable.id, order.sellerUserId));
        if (!seller?.account) throw new Error("Missing seller destination");
        await recoveryTx.insert(sellerTransferRecoveriesTable).values({
          recoveryKey: `seller-recovery-${transferId}-${target}`,
          transactionId, sellerId: order.sellerUserId, transferId, accountId: seller.account,
          originalCents: original, targetCents: target, amountCents: target - booked,
          sources: eligible.map(r => ({ kind: r.kind, reference: r.referenceId, payload: r.payload })),
        });
        return true;
      }
      if (!ids.length) return false;
      await recoveryTx.update(settlementRecoveryReservationsTable).set({
        status: "resolved", resolvedAt: new Date(),
      }).where(inArray(settlementRecoveryReservationsTable.id, ids));
      return false;
    });
    if (!again) return;
  }
}

async function reconcileOne(transactionId: number, staleBefore: Date): Promise<void> {
  const [candidate] = await db.select().from(transactionsTable)
    .where(and(
      eq(transactionsTable.id, transactionId),
      eq(transactionsTable.settlementStatus, "processing"),
      or(isNull(transactionsTable.settlementAttemptedAt), lt(transactionsTable.settlementAttemptedAt, staleBefore)),
    ));
  if (!candidate) return;

  if (!candidate.sellerUserId ||
      !["stripe_connect", "fm_wallet", "legacy_checkout"].includes(candidate.settlementMethod ?? "") ||
      (candidate.settlementMethod === "fm_wallet" && ["moncash","natcash"].includes(candidate.paymentMethod)) ||
      (candidate.requiresStripePayout && candidate.settlementMethod !== "stripe_connect")) {
    logger.error({ transactionId }, "Inconsistent settlement destination; held for review");
    return;
  }
  const sellerEarnings = sellerSettlementUsd(candidate);
  let existingTransferId: string | null = null;
  let destination: string | null = null;
  if (candidate.settlementMethod === "stripe_connect") {
    const [seller] = await db.select({ stripeAccountId: usersTable.stripeAccountId })
      .from(usersTable).where(eq(usersTable.id, candidate.sellerUserId));
    if (!seller?.stripeAccountId) return;
    destination = seller.stripeAccountId;
    const params = sellerTransferParams(transactionId, destination, sellerEarnings);
    const stripe = await getStripeClient();
    const transfers = await stripe.transfers.list({ transfer_group: params.transfer_group, limit: 2 });
    existingTransferId = matchingSellerTransfer(transfers.data, params);
    if (candidate.stripeTransferId && existingTransferId !== candidate.stripeTransferId) {
      logger.error({ transactionId }, "Stripe transfer reference mismatch; held for review");
      return;
    }
  } else if (candidate.stripeTransferId) {
    return;
  }

  // Re-lock immediately before any new provider side effect. A refund,
  // dispute, or other eligibility mutation may have won after the transfer
  // lookup. A committed processing claim remains held for recovery when no
  // provider transfer exists; it must never be reset/retried blindly.
  if (!existingTransferId) {
    if (await getEmergencyBlock("payouts")) return;
    const providerCallAllowed = await db.transaction(async tx => {
      const [locked] = await tx.select().from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .for("update");
      if (!locked || locked.settlementStatus !== "processing" || locked.escrowReleased ||
          (locked.settlementAttemptedAt && locked.settlementAttemptedAt >= staleBefore)) {
        return false;
      }
      const payoutEligibilityBlocked = locked.paymentStatus !== "completed" ||
        isPayoutBlocked(locked.orderStatus, locked.paymentStatus) ||
        candidate.sellerUserId !== locked.sellerUserId || locked.settlementMethod !== candidate.settlementMethod ||
        sellerEarnings !== sellerSettlementUsd(locked) || await hasSettlementHold(tx, locked);
      const action = staleSettlementRecoveryAction({
        providerTransferFound: false,
        payoutEligibilityBlocked,
      });
      if (action === "hold_for_recovery") {
        await tx.update(transactionsTable).set({
          settlementError: "Stale settlement claim is no longer payout-eligible; held for recovery",
        }).where(and(
          eq(transactionsTable.id, transactionId),
          eq(transactionsTable.settlementStatus, "processing"),
          eq(transactionsTable.escrowReleased, false),
        ));
        return false;
      }
      return action === "retry_with_idempotency_key";
    });
    if (!providerCallAllowed) return;
  }

  if (!existingTransferId && candidate.settlementMethod === "stripe_connect") {
    if (!destination) return;
    try {
      await requireActiveStripeDestination(destination);
      const stripe = await getStripeClient();
      const sourced = await withVerifiedSellerTransferSource(
        stripe, sellerTransferParams(transactionId, destination, sellerEarnings),
        candidate.stripePaymentIntentId, Math.round((candidate.buyerTotal ?? candidate.amount) * 100),
      );
      const transfer = await stripe.transfers.create(
        sourced, { idempotencyKey: escrowTransferIdempotencyKey(transactionId) },
      );
      existingTransferId = transfer.id;
    } catch (error) {
      logger.warn({ error, transactionId }, "Stale settlement idempotent Stripe payout failed");
      return;
    }
  }

  {
    const finalized = await db.transaction(async tx => {
      const [locked] = await tx.select().from(transactionsTable)
        .where(eq(transactionsTable.id, transactionId))
        .for("update");
      if (!locked || locked.settlementStatus !== "processing" || locked.escrowReleased ||
          (locked.settlementAttemptedAt && locked.settlementAttemptedAt >= staleBefore) ||
          locked.sellerUserId !== candidate.sellerUserId || locked.settlementMethod !== candidate.settlementMethod ||
          sellerSettlementUsd(locked) !== sellerEarnings) return false;
      const blocked = locked.paymentStatus !== "completed" ||
        isPayoutBlocked(locked.orderStatus, locked.paymentStatus) || await hasSettlementHold(tx, locked);
      if (blocked && !existingTransferId) return false;
      const updated = await tx.update(transactionsTable).set({
        stripeTransferId: existingTransferId,
        escrowReleased: true,
        escrowReleasedAt: new Date(),
        settlementStatus: "paid",
        orderStatus: blocked ? locked.orderStatus : "completed",
        deliveredAt: locked.deliveredAt ?? new Date(),
        settlementError: blocked ? "Provider transfer found after claim; seller recovery/debt workflow required" : null,
      }).where(and(
        eq(transactionsTable.id, transactionId),
        eq(transactionsTable.settlementStatus, "processing"),
        eq(transactionsTable.escrowReleased, false),
        or(isNull(transactionsTable.settlementAttemptedAt), lt(transactionsTable.settlementAttemptedAt, staleBefore)),
      )).returning({ id: transactionsTable.id });
      if (!updated.length) return false;
      await recordSellerSettlement(tx, locked, locked.settlementMethod!, existingTransferId, blocked);
      return true;
    });
    if (finalized) await applyDeferredRecoveryForSettlement(transactionId);
    return;
  }
}

export async function reconcileStaleSettlementClaims(): Promise<number> {
  const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
  const rows = await db.select({ id: transactionsTable.id }).from(transactionsTable)
    .where(and(
      eq(transactionsTable.settlementStatus, "processing"),
      or(isNull(transactionsTable.settlementAttemptedAt), lt(transactionsTable.settlementAttemptedAt, staleBefore)),
    ))
    .orderBy(asc(transactionsTable.settlementAttemptedAt))
    .limit(25);
  let count = 0;
  for (const row of rows) {
    try {
      await reconcileOne(row.id, staleBefore);
      count++;
    } catch (error) {
      logger.error({ error, transactionId: row.id }, "Stale settlement reconciliation failed");
    }
  }
  const deferred = await db.selectDistinct({ transactionId: settlementRecoveryReservationsTable.transactionId })
    .from(settlementRecoveryReservationsTable)
    .innerJoin(transactionsTable, eq(transactionsTable.id, settlementRecoveryReservationsTable.transactionId))
    .where(and(
      or(eq(settlementRecoveryReservationsTable.status, "pending"),
        sql`EXISTS (SELECT 1 FROM seller_transfer_recoveries debt
          WHERE debt.transaction_id = ${transactionsTable.id}
          AND debt.status = 'seller_debt' AND debt.retry_at <= NOW())`),
      or(eq(transactionsTable.escrowReleased, true), eq(transactionsTable.settlementStatus, "paid")),
      sql`${settlementRecoveryReservationsTable.transactionId} > ${recoveryCursor}`,
      sql`transactions.stripe_transfer_id IS NOT NULL AND (
        (kind = 'refund' AND payload->>'providerStatus' = 'succeeded') OR
        (kind = 'dispute' AND payload->>'disputeStatus' = 'lost'))`,
    ))
    .orderBy(asc(settlementRecoveryReservationsTable.transactionId))
    .limit(25);
  recoveryCursor = deferred.length === 25 ? deferred[24]!.transactionId : 0;
  for (const row of deferred) {
    await applyDeferredRecoveryForSettlement(row.transactionId).catch(error =>
      logger.error({ error, transactionId: row.transactionId }, "Deferred settlement recovery failed"),
    );
  }
  return count;
}

export function startSettlementRecoveryWorker(): void {
  const intervalMs = Math.max(5, Number(process.env.SETTLEMENT_RECOVERY_INTERVAL_MINUTES ?? 5)) * 60_000;
  const run = () => { void reconcileStaleSettlementClaims(); };
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
}