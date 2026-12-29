import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { db, type transactionsTable } from "@workspace/db";
import { hasSettlementHold } from "../lib/settlementHold";
import { recordSellerSettlement } from "../lib/sellerSettlementLedger";

// Same-connection temporary relations shadow all referenced tables. The test
// never calls a payment service or writes to any public table.
const sale = {
  id: 41,
  type: "purchase",
  userId: 10,
  sellerUserId: 12,
  deliveryMethod: "self_delivery",
  paymentMethod: "wallet",
  orderStatus: "delivered",
  amount: 100,
  sellerEarnings: 91,
  deliveryFeeUsd: 8,
} as typeof transactionsTable.$inferSelect;

describe("seller settlement on PostgreSQL", () => {
  it("requires proof and five business days even with positive buyer consent, including on recovery", async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`CREATE TEMP TABLE market_handoffs (
        order_id integer, buyer_id integer, seller_id integer, stage text, delivered_at timestamptz,
        release_at timestamptz, claim text, decision text, rating integer, rated_at timestamptz, final_at timestamptz
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE stripe_refund_ledger (
        transaction_id integer, provider_status text
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE settlement_recovery_reservations (
        transaction_id integer, status text, kind text
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE deliveries (
        transaction_id integer, status text, delivered_at timestamptz, code_verified_at timestamptz,
        buyer_id integer, seller_id integer
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE shipments (
        order_id integer, tracking_status text, last_update timestamptz,
        buyer_id integer, seller_id integer, raw_snapshot jsonb
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE chargebacks (
        stripe_payment_intent_id text, status text
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE order_returns (
        order_id integer, status text
      ) ON COMMIT DROP`);
      const held = () => hasSettlementHold(tx, sale);
      expect(await held()).toBe(true);
      await tx.execute(sql`INSERT INTO pg_temp.market_handoffs VALUES
        (41,10,12,'delivered',now()-interval '2 days',now()+interval '3 days',NULL,'yes',5,now(),now())`);
      expect(await held()).toBe(true);
      await tx.execute(
        sql`UPDATE pg_temp.market_handoffs SET rated_at = now() - interval '24 hours'`,
      );
      // A positive rating and a later confirmation cannot shorten the protection window.
      expect(await held()).toBe(true);
      await tx.execute(
        sql`UPDATE pg_temp.market_handoffs SET delivered_at = now() - interval '10 days', release_at = now() - interval '1 minute'`,
      );
      expect(await held()).toBe(false);
      await tx.execute(
        sql`UPDATE pg_temp.market_handoffs SET claim = 'open'`,
      );
      expect(await held()).toBe(true);
      await tx.execute(
        sql`UPDATE pg_temp.market_handoffs SET claim = 'dismissed'`,
      );
      expect(await held()).toBe(false);
      await tx.execute(
        sql`INSERT INTO pg_temp.stripe_refund_ledger VALUES (41,'pending')`,
      );
      expect(await held()).toBe(true);
      await tx.execute(
        sql`UPDATE pg_temp.stripe_refund_ledger SET provider_status = 'failed'`,
      );
      expect(await held()).toBe(false);
      await tx.execute(
        sql`INSERT INTO pg_temp.settlement_recovery_reservations VALUES (41,'pending','dispute')`,
      );
      expect(await held()).toBe(true);
      await tx.execute(sql`UPDATE pg_temp.settlement_recovery_reservations SET status = 'resolved'`);
      expect(await held()).toBe(false);
      await tx.execute(sql`INSERT INTO pg_temp.order_returns VALUES (41,'requested')`);
      expect(await held()).toBe(true);
      await tx.execute(sql`UPDATE pg_temp.order_returns SET status = 'admin_rejected'`);
      expect(await held()).toBe(false);
      const stripeSale = {
        ...sale, paymentMethod: "stripe", stripePaymentIntentId: "pi_test",
        currency: "USD", stripeVerifiedStatus: "succeeded", stripeVerifiedCurrency: "USD",
        stripeVerifiedAmountCents: 10000,
      };
      await tx.execute(sql`INSERT INTO pg_temp.chargebacks VALUES ('pi_test','open')`);
      expect(await hasSettlementHold(tx, stripeSale)).toBe(true);
      await tx.execute(sql`UPDATE pg_temp.chargebacks SET status = 'lost'`);
      expect(await hasSettlementHold(tx, stripeSale)).toBe(true);
      await tx.execute(sql`UPDATE pg_temp.chargebacks SET status = 'won'`);
      expect(await hasSettlementHold(tx, stripeSale)).toBe(false);
    });
  });
  it("credits the wallet once and never duplicates Stripe or manual funds", async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`CREATE TEMP TABLE wallet_transactions (
        id serial PRIMARY KEY, user_id integer, type text, amount_usd real, amount_htg real,
        rate_used real, bonus_pct real, payment_ref text UNIQUE, status text, note text,
        to_user_id integer, confirmed_by integer, confirmed_at timestamptz,
        user_transfer_ref text, screenshot_url text, created_at timestamptz
      ) ON COMMIT DROP`);
      await tx.execute(sql`CREATE TEMP TABLE promo_wallets (
        id serial PRIMARY KEY, user_id integer UNIQUE, balance_usd real, pending_balance_usd real,
        referral_spend_total real, code_user_spend_total real, account_number text, promo_balance real,
        unlocked_balance real, security_balance real, first_recharge_done boolean, updated_at timestamptz
      ) ON COMMIT DROP`);
      for (let i = 0; i < 2; i++) {
        await recordSellerSettlement(tx, sale, "fm_wallet", null);
        await recordSellerSettlement(
          tx,
          { ...sale, id: 42 },
          "stripe_connect",
          "tr_test",
        );
        await recordSellerSettlement(
          tx,
          { ...sale, id: 43 },
          "manual_mobile",
          null,
        );
      }
      const balances = await tx.execute(
        sql`SELECT user_id,balance_usd FROM pg_temp.promo_wallets`,
      );
      expect(balances.rows).toEqual([{ user_id: 12, balance_usd: 97.4 }]);
      const entries = await tx.execute(
        sql`SELECT payment_ref,amount_usd FROM pg_temp.wallet_transactions ORDER BY id`,
      );
      expect(entries.rows).toEqual([
        { payment_ref: "order-41", amount_usd: 91 },
        { payment_ref: "self-delivery-order-41", amount_usd: 6.4 },
        { payment_ref: "order-42-stripe-release", amount_usd: 97.4 },
      ]);
    });
  });
});
