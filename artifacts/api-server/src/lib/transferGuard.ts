import { pool } from "@workspace/db";
import type Stripe from "stripe";
import {
  escrowTransferGroup,
  escrowTransferIdempotencyKey,
} from "./escrowSettlement";
import { deriveStripeConnectStatus } from "./stripeConnectStatus";
import { requireSupportedStripeSellerCountry } from "./usSellerPayoutPolicy";

type Claim = {
  transaction: number;
  seller: number;
  destination: string;
  amount: number;
};
export function verifyTransfer(t: Stripe.Transfer, claim: Claim) {
  const destination =
    typeof t.destination === "string" ? t.destination : t.destination?.id;
  if (
    !t.id ||
    destination !== claim.destination ||
    t.amount !== claim.amount ||
    t.currency !== "usd" ||
    t.reversed ||
    t.amount_reversed !== 0 ||
    t.transfer_group !== escrowTransferGroup(claim.transaction) ||
    t.metadata?.transactionId !== String(claim.transaction)
  )
    throw Error("TRANSFER_MISMATCH");
  return t.id;
}

// A retry must never silently follow a changed payout account. Serialize a
// single immutable destination and amount before any Stripe side effect.
export async function guardedTransfer(
  stripe: Stripe,
  claim: Claim,
  operation: "release" | "lookup" | "retry",
  known?: string | null,
) {
  const { transaction, seller, destination, amount } = claim;
  if (!Number.isSafeInteger(amount) || amount <= 0 || !destination || !seller)
    throw Error("INVALID_TRANSFER");
  const group = escrowTransferGroup(transaction);
  const transfers = await stripe.transfers.list({
    transfer_group: group,
    limit: 2,
  });
  if (transfers.has_more || transfers.data.length > 1)
    throw Error("MULTIPLE_TRANSFERS");
  if (transfers.data[0]) {
    const id = verifyTransfer(transfers.data[0], claim);
    if (known && id !== known) throw Error("TRANSFER_MISMATCH");
    return id;
  }
  if (known) throw Error("TRANSFER_NOT_FOUND");
  if (operation === "lookup") return null;
  const account = await stripe.accounts.retrieve(destination);
  if (
    account.metadata?.flexaUserId !== String(seller) ||
    deriveStripeConnectStatus(account) !== "active"
  )
    throw Error("UNVERIFIED_TRANSFER_DESTINATION");
  const {
    rows: [current],
  } = await pool.query(
    `SELECT s.country FROM users s JOIN transactions t ON t.seller_user_id=s.id
     WHERE t.id=$1 AND s.id=$2 AND s.stripe_account_id=$3 AND NOT s.is_banned
       AND t.type='purchase' AND t.payment_status='completed' AND t.settlement_status='processing'
       AND t.settlement_method='stripe_connect' AND NOT t.escrow_released
       AND round(coalesce(t.seller_earnings,t.amount)::numeric*100)=$4`,
    [transaction, seller, destination, amount],
  );
  if (
    !current ||
    account.country !==
      (await requireSupportedStripeSellerCountry(current.country))
  )
    throw Error("STALE_TRANSFER");
  const args = [transaction, seller, destination, amount];
  if (operation === "release")
    await pool.query(
      "INSERT INTO market_transfer_claims(transaction_id,seller,destination,amount_minor) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      args,
    );
  const bound = await pool.query(
    `SELECT 1 FROM market_transfer_claims WHERE transaction_id=$1 AND seller=$2 AND destination=$3
      AND amount_minor=$4 AND created_at > now()-interval '23 hours'`,
    args,
  );
  if (!bound.rowCount) throw Error("TRANSFER_RECONCILIATION_REQUIRED");
  const transfer = await stripe.transfers.create(
    {
      amount,
      currency: "usd",
      destination,
      transfer_group: group,
      description: `FlexaMarket escrow release — order #${transaction}`,
      metadata: { transactionId: String(transaction) },
    },
    { idempotencyKey: escrowTransferIdempotencyKey(transaction) },
  );
  return verifyTransfer(transfer, claim);
}
