import type Stripe from "stripe";
import { escrowTransferGroup } from "./escrowSettlement";

export function recoveryTarget(transfer: number, loss: number, total: number) {
  if (
    ![transfer, loss, total].every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(transfer * Math.min(loss, total))
  ) {
    throw new Error("Invalid recovery amounts");
  }
  // Round once on cumulative losses so split refunds cannot accumulate rounding errors.
  return Math.round((transfer * Math.min(loss, total)) / total);
}

export async function reverseSellerTransfer(
  stripe: Stripe,
  plan: {
    orderId: number;
    paymentIntentId?: string | null;
    account: string;
    transferId: string;
    original: number;
    recovered: number;
    amount: number;
    key: string;
  },
) {
  const { orderId, account, transferId, original, recovered, amount, key } =
    plan;
  const transfer = await stripe.transfers.retrieve(transferId);
  const destination =
    typeof transfer.destination === "string"
      ? transfer.destination
      : transfer.destination?.id;
  if (
    transfer.id !== transferId ||
    transfer.amount !== original ||
    transfer.currency !== "usd" ||
    transfer.metadata.transactionId !== String(orderId) ||
    destination !== account ||
    amount <= 0 ||
    recovered + amount > original
  ) {
    throw new Error("Seller transfer mismatch");
  }
  // Stripe assigns the same transfer group to all transfers backed by
  // one shared charge. Verify its binding to this purchase independently.
  if (transfer.transfer_group !== escrowTransferGroup(orderId)) {
    const source =
      typeof transfer.source_transaction === "string"
        ? transfer.source_transaction
        : transfer.source_transaction?.id;
    if (!source || !plan.paymentIntentId || !transfer.transfer_group) {
      throw new Error("Unverified shared seller transfer");
    }
    const charge = await stripe.charges.retrieve(source);
    const intent =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id;
    if (
      charge.id !== source ||
      intent !== plan.paymentIntentId ||
      charge.transfer_group !== transfer.transfer_group ||
      charge.currency !== "usd" ||
      charge.livemode !== transfer.livemode ||
      !charge.captured ||
      !charge.paid
    ) {
      throw new Error("Shared transfer source mismatch");
    }
  }
  // A previous request may have committed at Stripe before the local commit.
  // Check provider history even after Stripe has expired its idempotency key.
  if (transfer.amount_reversed !== recovered) {
    if (transfer.amount_reversed === recovered + amount) {
      for await (const row of stripe.transfers.listReversals(transferId, {
        limit: 100,
      })) {
        if (
          row.metadata?.recoveryKey === key &&
          row.amount === amount &&
          row.currency === "usd"
        ) {
          return row.id;
        }
      }
    }
    throw new Error("Unreconciled Stripe reversal");
  }
  // Connect can allow a reversal to overdraw a connected account. Reconcile
  // receipts first: the current balance may already reflect a lost response.
  const balance = await stripe.balance.retrieve({}, { stripeAccount: account });
  const available =
    balance.available.find((row) => row.currency === "usd")?.amount ?? 0;
  if (
    balance.livemode !== transfer.livemode ||
    !Number.isSafeInteger(available)
  ) {
    throw new Error("Invalid connected account balance");
  }
  if (available < amount) return null;
  try {
    const reversal = await stripe.transfers.createReversal(
      transferId,
      {
        amount,
        metadata: { recoveryKey: key, transactionId: String(orderId) },
      },
      { idempotencyKey: key },
    );
    if (
      reversal.amount !== amount ||
      reversal.currency !== "usd" ||
      !reversal.id
    ) {
      throw new Error("Invalid reversal receipt");
    }
    return reversal.id;
  } catch (error) {
    // Timeouts, authorization errors and ambiguous outcomes must stay retryable.
    if ((error as { code?: string })?.code === "balance_insufficient")
      return null;
    throw error;
  }
}

// Allocate an unscoped provider loss in stable order. Differences between
// rounded cumulative boundaries preserve the exact number of cents.
export function purchaseShares(
  rows: readonly { id: number; buyerTotal: number | null; amount: number }[],
  cents: number,
) {
  const weights = rows.map((row) =>
    Math.round((row.buyerTotal ?? row.amount) * 100),
  );
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (
    !Number.isSafeInteger(cents) ||
    cents <= 0 ||
    !Number.isSafeInteger(total * cents) ||
    weights.some((w) => w <= 0)
  )
    throw new Error("Invalid purchase allocation");
  let prefix = 0;
  return new Map(
    rows.map((row, i) => {
      const start = Math.round((cents * prefix) / total);
      prefix += weights[i]!;
      return [row.id, Math.round((cents * prefix) / total) - start] as const;
    }),
  );
}
