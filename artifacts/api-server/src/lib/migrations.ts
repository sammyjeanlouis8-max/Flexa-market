import { handoffSchema } from "./handoffSchema";
import { forceReviewSchema } from "./deliveryForceReview";
import { supportAlertBudgetSchema } from "./staffSupportAlerts";
import { ensureTranslationIndex } from "./translationIndex";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";
import { musicEnabled } from "./musicFeature";
import { CARD_CANCELLATION_MIGRATIONS } from "./cardCancellation";

const REQUIRED_BOOST_VIDEO_MIGRATIONS: Array<{ name: string; sql: string }> = [
  {
    name: "boost_video_uploads.create",
    sql: `CREATE TABLE IF NOT EXISTS boost_video_uploads (
      id TEXT PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content_type TEXT NOT NULL,
      total_chunks INTEGER NOT NULL,
      total_bytes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'uploading',
      final_storage_key TEXT,
      error_code TEXT,
      error_message TEXT,
      processing_token TEXT,
      processing_started_at TIMESTAMPTZ,
      processing_heartbeat_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  },
  {
    name: "boost_video_upload_chunks.create",
    sql: `CREATE TABLE IF NOT EXISTS boost_video_upload_chunks (
      upload_id TEXT NOT NULL REFERENCES boost_video_uploads(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      storage_key TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      content_sha256 TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (upload_id, chunk_index)
    )`,
  },
  {
    name: "boost_video_upload_chunks.content_sha256",
    sql: `ALTER TABLE boost_video_upload_chunks ADD COLUMN IF NOT EXISTS content_sha256 TEXT`,
  },
  {
    name: "boost_video_upload_chunks.content_sha256.backfill",
    sql: `UPDATE boost_video_upload_chunks
      SET content_sha256 = 'legacy-unverified'
      WHERE content_sha256 IS NULL`,
  },
  {
    name: "boost_video_upload_chunks.content_sha256.required",
    sql: `ALTER TABLE boost_video_upload_chunks ALTER COLUMN content_sha256 SET NOT NULL`,
  },
  {
    name: "boost_video_uploads.owner_status_idx",
    sql: "CREATE INDEX IF NOT EXISTS boost_video_uploads_owner_status_idx ON boost_video_uploads(owner_id, status)",
  },
  {
    name: "boost_video_uploads.expires_idx",
    sql: "CREATE INDEX IF NOT EXISTS boost_video_uploads_expires_idx ON boost_video_uploads(expires_at)",
  },
  {
    // Bounded restart recovery scans filter by status and expiry, then prefer
    // recently updated manifests. This index avoids a full upload-history scan.
    name: "boost_video_uploads.recovery_idx",
    sql: "CREATE INDEX IF NOT EXISTS boost_video_uploads_recovery_idx ON boost_video_uploads(status, expires_at, updated_at DESC)",
  },
  {
    name: "boost_video_upload_chunks.upload_idx",
    sql: "CREATE INDEX IF NOT EXISTS boost_video_upload_chunks_upload_idx ON boost_video_upload_chunks(upload_id)",
  },
  {
    name: "boost_video_uploads.purpose",
    sql: "ALTER TABLE boost_video_uploads ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'listing'",
  },
  {
    name: "boost_video_uploads.max_seconds",
    sql: "ALTER TABLE boost_video_uploads ADD COLUMN IF NOT EXISTS max_seconds INTEGER NOT NULL DEFAULT 300",
  },
];

export async function ensureBoostVideoUploadSchema(): Promise<void> {
  for (const migration of REQUIRED_BOOST_VIDEO_MIGRATIONS) {
    try {
      await db.execute(sql.raw(migration.sql));
    } catch (err) {
      // Non-fatal: a migration may fail when its constraint already exists
      // (e.g. ADD COLUMN on an already-NOT NULL column, or SET NOT NULL when
      // stale null rows survived a prior partial run).  Log and continue so
      // the readiness flag is set and uploads can proceed.  New chunk rows
      // always carry a sha256 value so the schema stays self-healing.
      logger.warn(
        { err, migration: migration.name },
        "Boost video schema migration step skipped (non-fatal)",
      );
    }
  }
}

/**
 * Idempotent schema migrations that run at server startup.
 * Uses IF NOT EXISTS / IF EXISTS guards — safe to run multiple times.
 * Add new ALTER TABLE statements here whenever a new column is introduced.
 */
export async function runStartupMigrations(): Promise<void> {
  const migrations: Array<{ name: string; sql: string }> = [
    { name: "market.handoffs.v1", sql: handoffSchema },
    {
      name: "listings.requires_stripe_payout",
      sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS requires_stripe_payout boolean NOT NULL DEFAULT false",
    },
    {
      name: "transactions.requires_stripe_payout",
      sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS requires_stripe_payout boolean NOT NULL DEFAULT false",
    },
    { name: "users.eula_acceptance", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS eula_accepted_at TIMESTAMPTZ; ALTER TABLE users ADD COLUMN IF NOT EXISTS eula_version TEXT" },
    {
      name: "user_blocks.create",
      sql: `CREATE TABLE IF NOT EXISTS user_blocks (
        id SERIAL PRIMARY KEY,
        blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "user_blocks.blocker_blocked_unique",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS user_blocks_blocker_blocked_idx
        ON user_blocks(blocker_id, blocked_id)`,
    },
    {
      name: "promax_rotation_snapshots.create",
      sql: `CREATE TABLE IF NOT EXISTS promax_rotation_snapshots (
        id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        hour_key TEXT NOT NULL,
        generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        groups JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "promax_rotation_snapshots.hour_key_unique",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS promax_rotation_snapshots_hour_key_unique
        ON promax_rotation_snapshots(hour_key)`,
    },
    {
      name: "promax_rotation_snapshots.legacy_id_sequence",
      sql: `DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'promax_rotation_snapshots'
            AND column_name = 'id'
            AND is_identity = 'NO'
        ) THEN
          CREATE SEQUENCE IF NOT EXISTS promax_rotation_snapshots_id_seq;
          PERFORM setval(
            'promax_rotation_snapshots_id_seq',
            COALESCE((SELECT MAX(id) FROM promax_rotation_snapshots), 0) + 1,
            false
          );
          ALTER TABLE promax_rotation_snapshots
            ALTER COLUMN id SET DEFAULT nextval('promax_rotation_snapshots_id_seq');
        END IF;
      END $$`,
    },
    {
      name: "cross_app_wallet_transfers.create",
      sql: `CREATE TABLE IF NOT EXISTS cross_app_wallet_transfers (
        id SERIAL PRIMARY KEY,
        idempotency_key TEXT,
        source_app TEXT NOT NULL,
        destination_app TEXT NOT NULL,
        source_user_id TEXT NOT NULL,
        destination_user_id TEXT NOT NULL,
        local_user_id INTEGER REFERENCES users(id),
        amount_cents INTEGER NOT NULL,
        fee_cents INTEGER NOT NULL DEFAULT 0,
        net_cents INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        direction TEXT NOT NULL,
        note TEXT,
        last_error TEXT,
        attempt_count INTEGER NOT NULL DEFAULT 0,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "cross_app_wallet_transfers.idempotency_key",
      // CREATE TABLE IF NOT EXISTS does not evolve an older bridge table.
      // This must precede all key constraint, cleanup, and index statements.
      sql: `ALTER TABLE cross_app_wallet_transfers ADD COLUMN IF NOT EXISTS idempotency_key TEXT`,
    },
    {
      name: "cross_app_wallet_transfers.idempotency_nullable",
      sql: `ALTER TABLE cross_app_wallet_transfers ALTER COLUMN idempotency_key DROP NOT NULL`,
    },
    {
      name: "cross_app_wallet_transfers.idempotency_deduplicate",
      sql: `WITH ranked AS (
        SELECT id,
          ROW_NUMBER() OVER (
            PARTITION BY idempotency_key
            ORDER BY CASE WHEN status = 'completed' THEN 0 ELSE 1 END, id
          ) AS rn
        FROM cross_app_wallet_transfers
        WHERE idempotency_key IS NOT NULL
      )
      UPDATE cross_app_wallet_transfers t
      SET idempotency_key = NULL, updated_at = NOW()
      FROM ranked r
      WHERE t.id = r.id AND r.rn > 1`,
    },
    {
      name: "cross_app_wallet_transfers.idempotency",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS cross_app_transfers_idempotency_unique ON cross_app_wallet_transfers(idempotency_key) WHERE idempotency_key IS NOT NULL`,
    },
    {
      name: "cross_app_wallet_transfers.cents_columns",
      sql: `ALTER TABLE cross_app_wallet_transfers
        ADD COLUMN IF NOT EXISTS amount_cents INTEGER,
        ADD COLUMN IF NOT EXISTS fee_cents INTEGER,
        ADD COLUMN IF NOT EXISTS net_cents INTEGER`,
    },
    {
      name: "cross_app_wallet_transfers.cents_backfill",
      sql: `DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'cross_app_wallet_transfers' AND column_name = 'amount_usd') THEN
          UPDATE cross_app_wallet_transfers
          SET amount_cents = COALESCE(amount_cents, ROUND(amount_usd * 100)::INTEGER),
              fee_cents = COALESCE(fee_cents, ROUND(fee_usd * 100)::INTEGER),
              net_cents = COALESCE(net_cents, ROUND(net_amount_usd * 100)::INTEGER)
          WHERE amount_cents IS NULL OR fee_cents IS NULL OR net_cents IS NULL;
        END IF;
      END $$`,
    },
    // Databases created by the first bridge revision have required REAL columns.
    // Keep them for historical reads but make them nullable before new cents-only writes.
    {
      name: "cross_app_wallet_transfers.legacy_amount_nullable",
      sql: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cross_app_wallet_transfers' AND column_name='amount_usd') THEN ALTER TABLE cross_app_wallet_transfers ALTER COLUMN amount_usd DROP NOT NULL; END IF; END $$`,
    },
    {
      name: "cross_app_wallet_transfers.legacy_fee_nullable",
      sql: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cross_app_wallet_transfers' AND column_name='fee_usd') THEN ALTER TABLE cross_app_wallet_transfers ALTER COLUMN fee_usd DROP NOT NULL; END IF; END $$`,
    },
    {
      name: "cross_app_wallet_transfers.legacy_net_nullable",
      sql: `DO $$ BEGIN IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cross_app_wallet_transfers' AND column_name='net_amount_usd') THEN ALTER TABLE cross_app_wallet_transfers ALTER COLUMN net_amount_usd DROP NOT NULL; END IF; END $$`,
    },
    {
      name: "wallet_transfers.idempotency_key",
      sql: `ALTER TABLE wallet_transfers ADD COLUMN IF NOT EXISTS idempotency_key TEXT`,
    },
    {
      name: "wallet_transfers.idempotency_deduplicate",
      sql: `WITH ranked AS (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY idempotency_key ORDER BY created_at, id) AS rn
        FROM wallet_transfers
        WHERE idempotency_key IS NOT NULL
      )
      UPDATE wallet_transfers w SET idempotency_key = NULL
      FROM ranked r WHERE w.id = r.id AND r.rn > 1`,
    },
    {
      name: "wallet_transfers.idempotency_unique",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS wallet_transfers_idempotency_unique ON wallet_transfers(idempotency_key) WHERE idempotency_key IS NOT NULL`,
    },
    {
      name: "cross_app_wallet_transfers.pending",
      sql: `CREATE INDEX IF NOT EXISTS cross_app_transfers_pending_idx ON cross_app_wallet_transfers(direction, status, created_at)`,
    },
    {
      name: "cross_app_wallet_transfers.local_user",
      sql: `CREATE INDEX IF NOT EXISTS cross_app_transfers_local_user_idx ON cross_app_wallet_transfers(local_user_id, created_at)`,
    },
    {
      name: "cross_app_wallet_transfers.remote_user",
      sql: `CREATE INDEX IF NOT EXISTS cross_app_transfers_remote_user_idx ON cross_app_wallet_transfers(destination_app, destination_user_id)`,
    },
    {
      name: "users.subscription_plan",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_plan text NOT NULL DEFAULT 'basic'`,
    },
    {
      name: "users.subscription_expires_at",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz`,
    },
    {
      name: "users.admin_scope_country",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_scope_country text`,
    },
    {
      name: "users.admin_scope_department",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_scope_department text`,
    },
    {
      name: "users.admin_scope_city",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_scope_city text`,
    },
    {
      name: "users.preferred_language",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_language text`,
    },
    {
      name: "users.referral_code",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code text`,
    },
    {
      name: "users.referred_by_user_id",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by_user_id integer`,
    },
    {
      name: "users.referral_bonus_paid",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_bonus_paid boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.country_changed_at",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS country_changed_at timestamptz`,
    },
    {
      name: "users.country_locked_by",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS country_locked_by text`,
    },
    {
      name: "users.is_trusted",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_trusted boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.token_invalidated_at",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_invalidated_at timestamptz`,
    },
    {
      name: "users.stripe_account_id",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_account_id text`,
    },
    {
      name: "users.stripe_account_status",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_account_status text NOT NULL DEFAULT 'not_connected'`,
    },
    {
      name: "users.stripe_customer_id",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id text`,
    },
    {
      name: "users.is_flagged",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_flagged boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.flag_reason",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS flag_reason text`,
    },
    {
      name: "users.device_id",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS device_id text`,
    },
    {
      name: "users.registration_ip",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS registration_ip text`,
    },
    {
      name: "users.role",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user'`,
    },
    {
      name: "users.is_super_admin",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_super_admin boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.notify_push",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_push boolean NOT NULL DEFAULT true`,
    },
    {
      name: "users.notify_email",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_email boolean NOT NULL DEFAULT true`,
    },
    {
      name: "users.notify_sms",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS notify_sms boolean NOT NULL DEFAULT true`,
    },
    {
      name: "listings.stock_quantity",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS stock_quantity integer`,
    },
    {
      name: "listings.listing_video_url",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS listing_video_url text`,
    },
    {
      name: "vendor_subscriptions.create_table",
      sql: `CREATE TABLE IF NOT EXISTS vendor_subscriptions (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan text NOT NULL DEFAULT 'basic',
        status text NOT NULL DEFAULT 'active',
        started_at timestamptz NOT NULL DEFAULT NOW(),
        expires_at timestamptz,
        grace_until timestamptz,
        next_billing_date timestamptz,
        cancel_at_period_end boolean NOT NULL DEFAULT false,
        stripe_subscription_id text,
        stripe_customer_id text,
        amount_usd real,
        interval text DEFAULT 'month',
        cancelled_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "vendor_subscriptions.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS vendor_subscriptions_user_id_idx     ON vendor_subscriptions(user_id);
        CREATE INDEX IF NOT EXISTS vendor_subscriptions_status_idx       ON vendor_subscriptions(status);
        CREATE INDEX IF NOT EXISTS vendor_subscriptions_expires_at_idx   ON vendor_subscriptions(expires_at);
        CREATE INDEX IF NOT EXISTS vendor_subscriptions_grace_until_idx  ON vendor_subscriptions(grace_until);
        CREATE INDEX IF NOT EXISTS vendor_subscriptions_next_billing_idx ON vendor_subscriptions(next_billing_date)
      `,
    },
    {
      name: "users.preferred_theme",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_theme text DEFAULT 'light'`,
    },
    {
      name: "users.is_restricted",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_restricted boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.restricted_until",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS restricted_until timestamptz`,
    },
    {
      name: "users.restriction_reason",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS restriction_reason text`,
    },
    {
      name: "listings.boost_start_at",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_start_at timestamptz`,
    },
    {
      name: "promo_wallets.promo_balance",
      sql: `ALTER TABLE promo_wallets ADD COLUMN IF NOT EXISTS promo_balance real NOT NULL DEFAULT 0`,
    },
    {
      name: "promo_wallets.unlocked_balance",
      sql: `ALTER TABLE promo_wallets ADD COLUMN IF NOT EXISTS unlocked_balance real NOT NULL DEFAULT 0`,
    },
    // ── Transactions: newer columns added after initial schema ──────────────
    {
      name: "transactions.shipping_name",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_name text`,
    },
    {
      name: "transactions.shipping_phone",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_phone text`,
    },
    {
      name: "transactions.shipping_email",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_email text`,
    },
    {
      name: "transactions.shipping_street",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_street text`,
    },
    {
      name: "transactions.shipping_city",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_city text`,
    },
    {
      name: "transactions.shipping_region",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_region text`,
    },
    {
      name: "transactions.order_status",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS order_status text NOT NULL DEFAULT 'ready_to_ship'`,
    },
    {
      name: "transactions.shipped_at",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipped_at timestamptz`,
    },
    {
      name: "transactions.delivered_at",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivered_at timestamptz`,
    },
    {
      name: "transactions.buyer_confirmed_at",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS buyer_confirmed_at timestamptz`,
    },
    {
      name: "transactions.tracking_number",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tracking_number text`,
    },
    {
      name: "transactions.carrier",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS carrier text`,
    },
    {
      name: "transactions.tracking_status",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tracking_status text DEFAULT 'pending'`,
    },
    {
      name: "transactions.tracking_last_updated",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS tracking_last_updated timestamptz`,
    },
    {
      name: "transactions.delivery_description",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_description text`,
    },
    {
      name: "transactions.driver_name",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS driver_name text`,
    },
    {
      name: "transactions.driver_phone",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS driver_phone text`,
    },
    {
      name: "transactions.delivery_note",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_note text`,
    },
    {
      name: "transactions.auto_release_at",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS auto_release_at timestamptz`,
    },
    {
      name: "transactions.escrow_released",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS escrow_released boolean NOT NULL DEFAULT false`,
    },
    {
      name: "transactions.escrow_released_at",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS escrow_released_at timestamptz`,
    },
    {
      name: "transactions.listing_country",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS listing_country text`,
    },
    {
      name: "transactions.commission_rate",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_rate real`,
    },
    {
      name: "transactions.commission_amount",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS commission_amount real`,
    },
    {
      name: "transactions.seller_earnings",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS seller_earnings real`,
    },
    {
      name: "transactions.seller_user_id",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS seller_user_id integer REFERENCES users(id)`,
    },
    {
      name: "transactions.stripe_checkout_session_id",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_checkout_session_id text`,
    },
    {
      name: "transactions.stripe_payment_intent_id",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text`,
    },
    {
      name: "transactions.stripe_transfer_id",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_transfer_id text`,
    },
    {
      name: "transactions.settlement_state",
      sql: `
        ALTER TABLE transactions ADD COLUMN IF NOT EXISTS settlement_status text NOT NULL DEFAULT 'pending';
        ALTER TABLE transactions ADD COLUMN IF NOT EXISTS settlement_method text;
        ALTER TABLE transactions ADD COLUMN IF NOT EXISTS settlement_attempted_at timestamptz;
        ALTER TABLE transactions ADD COLUMN IF NOT EXISTS settlement_error text;
      `,
    },
    {
      name: "transactions.mark_legacy_stripe_settlements",
      sql: `
        CREATE TABLE IF NOT EXISTS app_data_migrations (
          name text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT NOW()
        );
        WITH claimed AS (
          INSERT INTO app_data_migrations (name)
          VALUES ('mark_legacy_stripe_settlements_v1')
          ON CONFLICT (name) DO NOTHING
          RETURNING name
        )
        UPDATE transactions
          SET settlement_status = 'legacy_review',
              settlement_method = 'legacy_review'
        WHERE EXISTS (SELECT 1 FROM claimed)
          AND payment_method = 'stripe'
          AND payment_status = 'completed'
          AND escrow_released = false
          AND settlement_status = 'pending';
      `,
    },
    // ── Seller payout tables ─────────────────────────────────────────────────
    {
      name: "seller_payout_accounts.create_table",
      sql: `CREATE TABLE IF NOT EXISTS seller_payout_accounts (
        id serial PRIMARY KEY,
        user_id integer NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
        moncash_number text,
        moncash_verified boolean NOT NULL DEFAULT false,
        moncash_verified_at timestamptz,
        moncash_verified_by integer REFERENCES users(id),
        moncash_rejected_reason text,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "listings.state_city_indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS listings_state_idx ON listings(state) WHERE state IS NOT NULL;
        CREATE INDEX IF NOT EXISTS listings_city_idx  ON listings(city)  WHERE city  IS NOT NULL;
        CREATE INDEX IF NOT EXISTS listings_country_state_idx ON listings(country, state) WHERE country IS NOT NULL AND state IS NOT NULL;
        CREATE INDEX IF NOT EXISTS listings_country_city_idx  ON listings(country, city)  WHERE country IS NOT NULL AND city  IS NOT NULL
      `,
    },
    {
      name: "marketplace_seller_payouts.create_table",
      sql: `CREATE TABLE IF NOT EXISTS marketplace_seller_payouts (
        id serial PRIMARY KEY,
        transaction_id integer NOT NULL UNIQUE REFERENCES transactions(id),
        seller_id integer NOT NULL REFERENCES users(id),
        gross_amount real NOT NULL,
        commission_rate real NOT NULL DEFAULT 0,
        commission_amount real NOT NULL DEFAULT 0,
        net_amount real NOT NULL,
        payment_method text NOT NULL,
        payout_moncash_number text,
        status text NOT NULL DEFAULT 'pending',
        paid_at timestamptz,
        paid_by_admin_id integer REFERENCES users(id),
        notes text,
        created_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "admin_messages.create_table",
      sql: `CREATE TABLE IF NOT EXISTS admin_messages (
        id serial PRIMARY KEY,
        from_admin_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        to_admin_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content text NOT NULL,
        is_read boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "security_questions.create_table",
      sql: `CREATE TABLE IF NOT EXISTS security_questions (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        question_key text NOT NULL,
        answer_hash text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "security_questions.indexes",
      sql: `CREATE INDEX IF NOT EXISTS security_questions_user_id_idx ON security_questions(user_id)`,
    },
    {
      name: "account_recovery_sessions.create_table",
      sql: `CREATE TABLE IF NOT EXISTS account_recovery_sessions (
        id serial PRIMARY KEY,
        session_token text NOT NULL UNIQUE,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        step text NOT NULL DEFAULT 'otp_pending',
        otp_hash text,
        otp_expires_at timestamptz,
        otp_attempts integer NOT NULL DEFAULT 0,
        otp_sent_via text,
        sq_attempts integer NOT NULL DEFAULT 0,
        locked_until timestamptz,
        ip text,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    {
      name: "account_recovery_sessions.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS account_recovery_sessions_token_idx   ON account_recovery_sessions(session_token);
        CREATE INDEX IF NOT EXISTS account_recovery_sessions_user_id_idx ON account_recovery_sessions(user_id);
        CREATE INDEX IF NOT EXISTS account_recovery_sessions_expires_idx ON account_recovery_sessions(expires_at)
      `,
    },
    {
      name: "offers.counter_amount",
      sql: `ALTER TABLE offers ADD COLUMN IF NOT EXISTS counter_amount real`,
    },
    {
      name: "offers.counter_message",
      sql: `ALTER TABLE offers ADD COLUMN IF NOT EXISTS counter_message text`,
    },
    {
      name: "seller_payout_accounts.bank_fields",
      sql: `
        ALTER TABLE seller_payout_accounts
          ADD COLUMN IF NOT EXISTS bank_name text,
          ADD COLUMN IF NOT EXISTS bank_account_name text,
          ADD COLUMN IF NOT EXISTS bank_account_number text,
          ADD COLUMN IF NOT EXISTS bank_verified boolean NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS bank_verified_at timestamptz,
          ADD COLUMN IF NOT EXISTS bank_verified_by integer REFERENCES users(id),
          ADD COLUMN IF NOT EXISTS bank_rejected_reason text
      `,
    },
    {
      name: "support_threads.country",
      sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS country text`,
    },
    {
      name: "support_messages.sender_role",
      sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS sender_role text NOT NULL DEFAULT 'user'`,
    },
    // ── Performance: indexes for support tables ──────────────────────────────
    {
      name: "support_threads.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS support_threads_user_id_idx        ON support_threads(user_id);
        CREATE INDEX IF NOT EXISTS support_threads_status_idx         ON support_threads(status);
        CREATE INDEX IF NOT EXISTS support_threads_country_idx        ON support_threads(country) WHERE country IS NOT NULL;
        CREATE INDEX IF NOT EXISTS support_threads_assigned_admin_idx ON support_threads(assigned_admin_id) WHERE assigned_admin_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS support_threads_last_msg_idx       ON support_threads(last_message_at DESC NULLS LAST)
      `,
    },
    {
      name: "support_messages.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS support_messages_thread_id_idx      ON support_messages(thread_id);
        CREATE INDEX IF NOT EXISTS support_messages_thread_created_idx ON support_messages(thread_id, created_at);
        CREATE INDEX IF NOT EXISTS support_messages_sender_id_idx      ON support_messages(sender_id);
        CREATE INDEX IF NOT EXISTS support_messages_is_read_idx        ON support_messages(thread_id, is_read) WHERE is_read = false
      `,
    },
    // ── Listing views — deduplicated event log ────────────────────────────────
    {
      name: "listing_views.table",
      sql: `
        CREATE TABLE IF NOT EXISTS listing_views (
          id            SERIAL PRIMARY KEY,
          listing_id    INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
          user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
          ip_hash       TEXT    NOT NULL,
          country       TEXT,
          viewed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
    },
    {
      name: "listing_views.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS listing_views_listing_id_idx    ON listing_views(listing_id);
        CREATE INDEX IF NOT EXISTS listing_views_ip_hash_idx       ON listing_views(ip_hash);
        CREATE INDEX IF NOT EXISTS listing_views_listing_time_idx  ON listing_views(listing_id, viewed_at);
        CREATE INDEX IF NOT EXISTS listing_views_country_idx       ON listing_views(country) WHERE country IS NOT NULL
      `,
    },
    // ── Boosted video post engagement columns ────────────────────────────────
    {
      name: "listings.shares_count",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS shares_count integer NOT NULL DEFAULT 0`,
    },
    {
      name: "boosts.impressions_clicks",
      sql: `
        ALTER TABLE boosts ADD COLUMN IF NOT EXISTS impressions integer NOT NULL DEFAULT 0;
        ALTER TABLE boosts ADD COLUMN IF NOT EXISTS clicks integer NOT NULL DEFAULT 0
      `,
    },
    {
      name: "comments.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS comments_listing_id_idx        ON comments(listing_id);
        CREATE INDEX IF NOT EXISTS comments_listing_created_idx   ON comments(listing_id, created_at);
        CREATE INDEX IF NOT EXISTS comments_parent_id_idx         ON comments(parent_id) WHERE parent_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS comments_user_id_idx           ON comments(user_id)
      `,
    },
    {
      name: "boosts.listing_id_idx",
      sql: `CREATE INDEX IF NOT EXISTS boosts_listing_id_idx ON boosts(listing_id)`,
    },
    // ── Performance: users lookup indexes ────────────────────────────────────
    {
      name: "users.perf_indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS users_country_idx      ON users(country) WHERE country IS NOT NULL;
        CREATE INDEX IF NOT EXISTS users_is_admin_idx     ON users(is_admin) WHERE is_admin = true;
        CREATE INDEX IF NOT EXISTS users_is_super_admin_idx ON users(is_super_admin) WHERE is_super_admin = true
      `,
    },
    // ── Restriction system ───────────────────────────────────────────────────
    {
      name: "users.is_restricted",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_restricted boolean NOT NULL DEFAULT false`,
    },
    {
      name: "users.restricted_until",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS restricted_until timestamptz`,
    },
    {
      name: "users.restriction_reason",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS restriction_reason text`,
    },
    {
      name: "user_restrictions.create_table",
      sql: `
        CREATE TABLE IF NOT EXISTS user_restrictions (
          id serial PRIMARY KEY,
          user_id integer NOT NULL REFERENCES users(id),
          admin_id integer NOT NULL REFERENCES users(id),
          reason text NOT NULL,
          duration_days integer,
          notes text,
          is_active boolean NOT NULL DEFAULT true,
          restricted_at timestamptz NOT NULL DEFAULT now(),
          expires_at timestamptz
        )
      `,
    },
    {
      name: "user_restrictions.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS user_restrictions_user_id_idx   ON user_restrictions(user_id);
        CREATE INDEX IF NOT EXISTS user_restrictions_is_active_idx ON user_restrictions(is_active) WHERE is_active = true
      `,
    },
    {
      name: "users.last_seen_at",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at timestamptz`,
    },
    {
      name: "users.admin_scope_countries",
      sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_scope_countries text`,
    },
    {
      name: "listings.boost_cta_type",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_cta_type text`,
    },
    {
      name: "listings.boost_external_link",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_external_link text`,
    },
    {
      name: "listings.boost_whatsapp_number",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_whatsapp_number text`,
    },
    {
      name: "listings.boost_cta_text",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_cta_text text`,
    },
    {
      name: "messages.is_listened",
      sql: `ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_listened boolean NOT NULL DEFAULT false`,
    },
    {
      name: "transactions.buyer_fee_rate",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS buyer_fee_rate real`,
    },
    {
      name: "transactions.buyer_fee_amount",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS buyer_fee_amount real`,
    },
    {
      name: "transactions.buyer_total",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS buyer_total real`,
    },
    {
      name: "transactions.listing_currency",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS listing_currency text`,
    },
    {
      name: "transactions.listing_price_original",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS listing_price_original real`,
    },
    {
      name: "transactions.exchange_rate_used",
      sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS exchange_rate_used real`,
    },
    {
      name: "seller_payout_accounts.card_payout_method",
      sql: `ALTER TABLE seller_payout_accounts ADD COLUMN IF NOT EXISTS card_payout_method text NOT NULL DEFAULT 'fm_wallet'`,
    },
    {
      name: "platform_settings.exchange_spread_default",
      sql: `INSERT INTO platform_settings (key, value) VALUES ('exchange_spread', '2') ON CONFLICT (key) DO NOTHING`,
    },
    {
      name: "platform_settings.buyer_fee_rate_stripe_default",
      sql: `INSERT INTO platform_settings (key, value) VALUES ('buyer_fee_rate_stripe', '0.025') ON CONFLICT (key) DO NOTHING`,
    },
    {
      name: "driver_applications.create_table",
      sql: `CREATE TABLE IF NOT EXISTS driver_applications (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id),
        status text NOT NULL DEFAULT 'pending',
        first_name text NOT NULL,
        last_name text NOT NULL,
        date_of_birth text NOT NULL,
        address text NOT NULL,
        city text NOT NULL,
        country text NOT NULL,
        whatsapp_number text NOT NULL,
        call_phone text NOT NULL,
        has_smartphone boolean NOT NULL DEFAULT false,
        has_stable_internet boolean NOT NULL DEFAULT false,
        has_fast_phone boolean NOT NULL DEFAULT false,
        phone_brand text,
        phone_model text,
        phone_os text,
        internet_provider text,
        photo_front text,
        photo_side text,
        photo_body text,
        photo_id_selfie text,
        admin_note text,
        reviewed_by_id integer REFERENCES users(id),
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "driver_applications.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS driver_applications_user_id_idx ON driver_applications(user_id);
        CREATE INDEX IF NOT EXISTS driver_applications_status_idx ON driver_applications(status)
      `,
    },
    {
      name: "drivers.create_table",
      sql: `CREATE TABLE IF NOT EXISTS drivers (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id),
        application_id integer REFERENCES driver_applications(id),
        status text NOT NULL DEFAULT 'active',
        country text NOT NULL,
        city text,
        vehicle_type text,
        rating real NOT NULL DEFAULT 0,
        delivery_count integer NOT NULL DEFAULT 0,
        earnings_total real NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "drivers.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS drivers_user_id_idx ON drivers(user_id);
        CREATE INDEX IF NOT EXISTS drivers_country_idx ON drivers(country)
      `,
    },
    {
      name: "deliveries.create_table",
      sql: `CREATE TABLE IF NOT EXISTS deliveries (
        id serial PRIMARY KEY,
        transaction_id integer REFERENCES transactions(id),
        seller_id integer NOT NULL REFERENCES users(id),
        buyer_id integer NOT NULL REFERENCES users(id),
        driver_id integer REFERENCES drivers(id),
        driver_user_id integer REFERENCES users(id),
        delivery_method text NOT NULL,
        pickup_address text,
        pickup_city text,
        delivery_address text,
        delivery_city text,
        country text NOT NULL,
        status text NOT NULL DEFAULT 'waiting',
        verification_code text,
        code_verified_at timestamptz,
        distance_miles real,
        price_per_mile real,
        total_amount real,
        driver_earnings real,
        commission_amount real,
        currency text NOT NULL DEFAULT 'USD',
        payment_held_until timestamptz,
        seller_payment_released boolean NOT NULL DEFAULT false,
        seller_payment_released_at timestamptz,
        seller_note text,
        accepted_at timestamptz,
        picked_up_at timestamptz,
        delivered_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "deliveries.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS deliveries_seller_id_idx ON deliveries(seller_id);
        CREATE INDEX IF NOT EXISTS deliveries_driver_user_id_idx ON deliveries(driver_user_id);
        CREATE INDEX IF NOT EXISTS deliveries_status_idx ON deliveries(status);
        CREATE INDEX IF NOT EXISTS deliveries_transaction_id_idx ON deliveries(transaction_id)
      `,
    },
    {
      name: "deliveries.fee_columns",
      sql: `
        ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS fee_local real;
        ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS fee_usd real;
        ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS distance_km real
      `,
    },
    {
      name: "wallet_transfers.create_table",
      sql: `CREATE TABLE IF NOT EXISTS wallet_transfers (
        id serial PRIMARY KEY,
        from_user_id integer NOT NULL REFERENCES users(id),
        to_user_id integer NOT NULL REFERENCES users(id),
        amount_usd real NOT NULL,
        fee_usd real NOT NULL DEFAULT 0,
        net_amount_usd real NOT NULL,
        currency text NOT NULL DEFAULT 'USD',
        note text,
        status text NOT NULL DEFAULT 'completed',
        daily_fee_charged boolean NOT NULL DEFAULT false,
        daily_fee_date text,
        from_country text,
        to_country text,
        is_international boolean NOT NULL DEFAULT false,
        international_fee_rate real,
        risk_score integer NOT NULL DEFAULT 0,
        is_flagged boolean NOT NULL DEFAULT false,
        flag_reason text,
        ip_address text,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "wallet_transfers.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS wallet_transfers_from_user_idx ON wallet_transfers(from_user_id);
        CREATE INDEX IF NOT EXISTS wallet_transfers_to_user_idx ON wallet_transfers(to_user_id);
        CREATE INDEX IF NOT EXISTS wallet_transfers_status_idx ON wallet_transfers(status);
        CREATE INDEX IF NOT EXISTS wallet_transfers_created_idx ON wallet_transfers(created_at)
      `,
    },
    {
      name: "transfer_daily_fees.create_table",
      sql: `CREATE TABLE IF NOT EXISTS transfer_daily_fees (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id),
        fee_date text NOT NULL,
        fee_usd real NOT NULL DEFAULT 3,
        paid boolean NOT NULL DEFAULT false,
        paid_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "transfer_daily_fees.index",
      sql: `CREATE INDEX IF NOT EXISTS transfer_daily_fees_user_date_idx ON transfer_daily_fees(user_id, fee_date)`,
    },
    {
      name: "agent_applications.create_table",
      sql: `CREATE TABLE IF NOT EXISTS agent_applications (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id),
        status text NOT NULL DEFAULT 'pending',
        full_name text NOT NULL,
        address text NOT NULL,
        country text NOT NULL,
        city text NOT NULL,
        phone text NOT NULL,
        whatsapp_number text NOT NULL,
        business_name text,
        business_location text,
        business_type text,
        exchange_activity_type text,
        gov_id_front text,
        gov_id_back text,
        selfie_with_id text,
        proof_of_address text,
        monthly_limit_usd real NOT NULL DEFAULT 15000,
        current_month_total_usd real NOT NULL DEFAULT 0,
        current_month_key text,
        admin_note text,
        reviewed_by_id integer REFERENCES users(id),
        reviewed_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "agent_applications.indexes",
      sql: `
        CREATE INDEX IF NOT EXISTS agent_applications_user_id_idx ON agent_applications(user_id);
        CREATE INDEX IF NOT EXISTS agent_applications_status_idx ON agent_applications(status)
      `,
    },
    {
      name: "transfer_monthly_usage.create_table",
      sql: `CREATE TABLE IF NOT EXISTS transfer_monthly_usage (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id),
        month_key text NOT NULL,
        total_sent_usd real NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )`,
    },
    {
      name: "transfer_monthly_usage.consolidate_duplicates",
      sql: `WITH ranked AS (
        SELECT id, user_id, month_key,
          SUM(total_sent_usd) OVER (PARTITION BY user_id, month_key) AS combined_total,
          ROW_NUMBER() OVER (PARTITION BY user_id, month_key ORDER BY created_at, id) AS rn
        FROM transfer_monthly_usage
      ),
      updated AS (
        UPDATE transfer_monthly_usage u SET total_sent_usd = r.combined_total, updated_at = NOW()
        FROM ranked r WHERE u.id = r.id AND r.rn = 1 RETURNING u.id
      )
      DELETE FROM transfer_monthly_usage u USING ranked r WHERE u.id = r.id AND r.rn > 1`,
    },
    {
      name: "transfer_monthly_usage.unique_index",
      sql: `CREATE UNIQUE INDEX IF NOT EXISTS transfer_monthly_usage_user_month_unique_idx ON transfer_monthly_usage(user_id, month_key)`,
    },
    {
      name: "drivers.latitude",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS latitude REAL`,
    },
    {
      name: "drivers.longitude",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS longitude REAL`,
    },
    {
      name: "drivers.commune",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS commune TEXT`,
    },
    {
      name: "drivers.zone",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS zone TEXT`,
    },
    {
      name: "drivers.is_online",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT false`,
    },
    {
      name: "drivers.last_location_at",
      sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS last_location_at TIMESTAMPTZ`,
    },
    {
      name: "listings.boost_audience_country",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_country text`,
    },
    {
      name: "listings.boost_audience_state",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_state text`,
    },
    {
      name: "listings.boost_audience_city",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_city text`,
    },
    {
      name: "listings.boost_audience_cities",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_cities text[]`,
    },
    {
      name: "listings.boost_audience_age_min",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_age_min integer`,
    },
    {
      name: "listings.boost_audience_age_max",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_age_max integer`,
    },
    {
      name: "listings.boost_audience_gender",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_gender text`,
    },
    {
      name: "listings.boost_audience_objective",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_objective text`,
    },
    {
      name: "listings.boost_audience_type",
      sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_audience_type text`,
    },
    // ── Driver vehicle fields on applications table ──────────────────────────
    { name: "driver_applications.vehicle_type",       sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS vehicle_type text` },
    { name: "driver_applications.vehicle_brand",      sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS vehicle_brand text` },
    { name: "driver_applications.vehicle_model",      sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS vehicle_model text` },
    { name: "driver_applications.vehicle_year",       sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS vehicle_year text` },
    { name: "driver_applications.vehicle_color",      sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS vehicle_color text` },
    { name: "driver_applications.license_plate_number", sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS license_plate_number text` },
    { name: "driver_applications.license_number",     sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS license_number text` },
    { name: "driver_applications.license_expiry",     sql: `ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS license_expiry text` },
    // ── Driver vehicle fields on drivers table ───────────────────────────────
    { name: "drivers.vehicle_brand",       sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle_brand text` },
    { name: "drivers.vehicle_model",       sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle_model text` },
    { name: "drivers.vehicle_year",        sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle_year text` },
    { name: "drivers.vehicle_color",       sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS vehicle_color text` },
    { name: "drivers.license_plate_number", sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS license_plate_number text` },
    { name: "drivers.photo_front",         sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS photo_front text` },
    { name: "drivers.photo_side",          sql: `ALTER TABLE drivers ADD COLUMN IF NOT EXISTS photo_side text` },
    {
      name: "repair.activate_paid_video_boosts_v1",
      sql: `
        UPDATE listings l
        SET
          is_boosted            = true,
          boost_start_at        = COALESCE(l.boost_start_at, b.created_at, NOW()),
          boost_expires_at      = COALESCE(b.expires_at, NOW() + INTERVAL '7 days'),
          boost_audience_country  = COALESCE(l.boost_audience_country, b.audience_country, l.country),
          boost_audience_state    = COALESCE(l.boost_audience_state,   b.audience_state),
          boost_audience_city     = COALESCE(l.boost_audience_city,    b.audience_city),
          boost_audience_age_min  = COALESCE(l.boost_audience_age_min, b.audience_age_min, 18),
          boost_audience_age_max  = COALESCE(l.boost_audience_age_max, b.audience_age_max, 65),
          boost_audience_gender   = COALESCE(l.boost_audience_gender,  b.audience_gender, 'all'),
          boost_audience_objective = COALESCE(l.boost_audience_objective, b.objective, 'auto'),
          boost_audience_type     = COALESCE(l.boost_audience_type, b.audience_type, 'advantage_plus')
        FROM boosts b
        WHERE b.listing_id    = l.id
          AND b.payment_status = 'paid'
          AND l.is_boosted     = false
          AND l.boost_video_url IS NOT NULL
          AND b.expires_at     > NOW()
      `,
    },
    { name: "reports.priority", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal'` },
    { name: "reports.assigned_admin_id", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS assigned_admin_id integer REFERENCES users(id)` },
    { name: "reports.resolution", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolution text` },
    { name: "reports.resolved_by_id", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_by_id integer REFERENCES users(id)` },
    { name: "reports.resolved_at", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolved_at timestamptz` },
    { name: "reports.updated_at", sql: `ALTER TABLE reports ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT NOW()` },
    { name: "reports.action_queue_indexes", sql: `CREATE INDEX IF NOT EXISTS reports_pending_priority_idx ON reports(status, priority, created_at DESC); CREATE INDEX IF NOT EXISTS reports_assignee_idx ON reports(assigned_admin_id) WHERE assigned_admin_id IS NOT NULL` },
    {
      name: "admin_appeals.create",
      sql: `CREATE TABLE IF NOT EXISTS admin_appeals (
        id serial PRIMARY KEY, target_type text NOT NULL, target_id integer NOT NULL,
        requested_by_id integer NOT NULL REFERENCES users(id), original_actor_id integer REFERENCES users(id),
        reason text NOT NULL, original_state text, status text NOT NULL DEFAULT 'pending',
        decision text, decided_by_id integer REFERENCES users(id), decided_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(), updated_at timestamptz NOT NULL DEFAULT NOW()
      )`,
    },
    { name: "admin_appeals.indexes", sql: `CREATE INDEX IF NOT EXISTS admin_appeals_status_created_idx ON admin_appeals(status, created_at DESC); CREATE INDEX IF NOT EXISTS admin_appeals_target_idx ON admin_appeals(target_type, target_id)` },
    { name: "admin_appeals.decision_reason", sql: `ALTER TABLE admin_appeals ADD COLUMN IF NOT EXISTS decision_reason text` },
  ];

  // Face-profile photo columns — driver applications
  migrations.push({ name: "add_face_photo_front_to_driver_applications",    sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS face_photo_front TEXT" });
  migrations.push({ name: "add_face_photo_left_to_driver_applications",     sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS face_photo_left TEXT" });
  migrations.push({ name: "add_face_photo_right_to_driver_applications",    sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS face_photo_right TEXT" });
  migrations.push({ name: "add_face_photo_holding_id_to_driver_applications", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS face_photo_holding_id TEXT" });
  // Face-profile photo columns — drivers
  migrations.push({ name: "add_face_photo_front_to_drivers",    sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS face_photo_front TEXT" });
  migrations.push({ name: "add_face_photo_left_to_drivers",     sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS face_photo_left TEXT" });
  migrations.push({ name: "add_face_photo_right_to_drivers",    sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS face_photo_right TEXT" });
  migrations.push({ name: "add_face_photo_holding_id_to_drivers", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS face_photo_holding_id TEXT" });
  // ── Driver suspension details ──────────────────────────────────────────────
  migrations.push({ name: "drivers.suspension_reason",  sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS suspension_reason TEXT" });
  migrations.push({ name: "drivers.suspended_until",    sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ" });
  migrations.push({ name: "drivers.suspended_by",       sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS suspended_by INTEGER" });
  migrations.push({ name: "drivers.suspended_at",       sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ" });
  // ── Agent application suspension details ──────────────────────────────────
  migrations.push({ name: "agent_applications.suspension_reason", sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS suspension_reason TEXT" });
  migrations.push({ name: "agent_applications.suspended_until",   sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS suspended_until TIMESTAMPTZ" });
  migrations.push({ name: "agent_applications.suspended_by",      sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS suspended_by INTEGER" });
  migrations.push({ name: "agent_applications.suspended_at",      sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ" });
  // ── Admin/Moderator suspension by super admin ──────────────────────────────
  migrations.push({ name: "users.is_admin_suspended",       sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_admin_suspended BOOLEAN NOT NULL DEFAULT FALSE" });
  migrations.push({ name: "users.admin_suspended_until",    sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_suspended_until TIMESTAMPTZ" });
  migrations.push({ name: "users.admin_suspension_reason",  sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_suspension_reason TEXT" });
  migrations.push({ name: "users.admin_suspended_by",       sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_suspended_by INTEGER" });
  migrations.push({ name: "users.admin_suspended_at",       sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS admin_suspended_at TIMESTAMPTZ" });

  // ── Agent online availability ──────────────────────────────────────────────
  migrations.push({ name: "agent_applications.is_online",    sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT FALSE" });
  migrations.push({ name: "agent_applications.last_seen_at", sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ" });

  // ── Direct (agent-recharge) conversations — make listing_id nullable ───────
  migrations.push({ name: "conversations.listing_id_nullable", sql: "ALTER TABLE conversations ALTER COLUMN listing_id DROP NOT NULL" });
  migrations.push({ name: "conversations.conversation_type",   sql: "ALTER TABLE conversations ADD COLUMN IF NOT EXISTS conversation_type TEXT NOT NULL DEFAULT 'listing'" });

  // ── Admin Audit Logs ──────────────────────────────────────────────────────
  migrations.push({ name: "admin_audit_logs.create_table", sql: `
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id SERIAL PRIMARY KEY,
      audit_id TEXT NOT NULL UNIQUE,
      trace_id TEXT NOT NULL UNIQUE,
      actor_id INTEGER NOT NULL,
      actor_name TEXT,
      actor_role TEXT,
      action_type TEXT NOT NULL,
      action_category TEXT NOT NULL,
      target_type TEXT,
      target_id INTEGER,
      target_name TEXT,
      description TEXT NOT NULL,
      before_state JSONB,
      after_state JSONB,
      metadata JSONB,
      ip_address TEXT,
      user_agent TEXT,
      device_fingerprint TEXT,
      geolocation TEXT,
      session_id TEXT,
      risk_level TEXT NOT NULL DEFAULT 'low',
      status TEXT NOT NULL DEFAULT 'completed',
      flagged BOOLEAN NOT NULL DEFAULT FALSE,
      flag_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `});
  migrations.push({ name: "admin_audit_logs.idx_actor",    sql: "CREATE INDEX IF NOT EXISTS idx_aal_actor ON admin_audit_logs(actor_id)" });
  migrations.push({ name: "admin_audit_logs.idx_category", sql: "CREATE INDEX IF NOT EXISTS idx_aal_category ON admin_audit_logs(action_category)" });
  migrations.push({ name: "admin_audit_logs.idx_target",   sql: "CREATE INDEX IF NOT EXISTS idx_aal_target ON admin_audit_logs(target_id, target_type)" });
  migrations.push({ name: "admin_audit_logs.idx_created",  sql: "CREATE INDEX IF NOT EXISTS idx_aal_created ON admin_audit_logs(created_at DESC)" });

  // ── Authorized-agent withdrawal flow ──────────────────────────────────────
  migrations.push({ name: "cashout_requests.assigned_agent_app_id", sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS assigned_agent_app_id integer" });
  migrations.push({ name: "cashout_requests.screenshot_url",        sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS screenshot_url text" });
  migrations.push({ name: "cashout_requests.user_note",             sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS user_note text" });
  migrations.push({ name: "cashout_requests.payout_method_note",    sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS payout_method_note text" });
  migrations.push({ name: "cashout_requests.idempotency_key",        sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS idempotency_key text" });
  migrations.push({ name: "cashout_requests.idempotency_idx",        sql: "CREATE UNIQUE INDEX IF NOT EXISTS cashout_requests_idempotency_key_unique_idx ON cashout_requests(idempotency_key) WHERE idempotency_key IS NOT NULL" });
  migrations.push({ name: "cashout_requests.idx_agent_app",         sql: "CREATE INDEX IF NOT EXISTS idx_cashout_assigned_agent ON cashout_requests(assigned_agent_app_id) WHERE assigned_agent_app_id IS NOT NULL" });
  migrations.push({ name: "cashout_requests.gross_amount_usd",       sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS gross_amount_usd numeric(12,2)" });
  migrations.push({ name: "cashout_requests.payout_amount_htg",      sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS payout_amount_htg numeric(14,2)" });
  migrations.push({ name: "cashout_requests.payout_rate",            sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS payout_rate numeric(12,4)" });
  migrations.push({ name: "cashout_requests.recipient_first_name",  sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS recipient_first_name text" });
  migrations.push({ name: "cashout_requests.recipient_last_name",   sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS recipient_last_name text" });
  migrations.push({ name: "cashout_requests.provider_reference",     sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS provider_reference text" });
  migrations.push({ name: "cashout_requests.provider_transaction_id", sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS provider_transaction_id text" });
  migrations.push({ name: "cashout_requests.provider_status",        sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS provider_status text" });
  migrations.push({ name: "cashout_requests.provider_error",         sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS provider_error text" });
  migrations.push({ name: "cashout_requests.payout_attempted_at",    sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS payout_attempted_at timestamptz" });
  migrations.push({ name: "cashout_requests.paid_at",                sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS paid_at timestamptz" });
  migrations.push({ name: "cashout_requests.refunded_at",            sql: "ALTER TABLE cashout_requests ADD COLUMN IF NOT EXISTS refunded_at timestamptz" });
  migrations.push({ name: "cashout_requests.provider_reference_idx", sql: "CREATE UNIQUE INDEX IF NOT EXISTS cashout_requests_provider_reference_unique_idx ON cashout_requests(provider_reference) WHERE provider_reference IS NOT NULL" });
  migrations.push({ name: "cashout_requests.provider_transaction_idx", sql: "CREATE UNIQUE INDEX IF NOT EXISTS cashout_requests_provider_transaction_unique_idx ON cashout_requests(provider_transaction_id) WHERE provider_transaction_id IS NOT NULL" });
  migrations.push({ name: "agent_applications.fm_wallet_number",    sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS fm_wallet_number text" });
  migrations.push({ name: "agent_applications.supported_methods",   sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS supported_methods text" });

  // ── Application moderation: request-changes support ───────────────────────
  migrations.push({ name: "agent_applications.changes_requested_reason", sql: "ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS changes_requested_reason text" });
  migrations.push({ name: "driver_applications.changes_requested_reason", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS changes_requested_reason text" });

  // ── AI Chat Translation System ──────────────────────────────────────────────
  migrations.push({ name: "users.translate_messages", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS translate_messages boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "message_translations.create_table", sql: `CREATE TABLE IF NOT EXISTS message_translations (id serial PRIMARY KEY, message_id integer NOT NULL REFERENCES messages(id) ON DELETE CASCADE, target_language text NOT NULL, translated_text text NOT NULL, detected_language text, created_at timestamptz NOT NULL DEFAULT now())` });
  migrations.push({ name: "message_translations.unique_idx", sql: ensureTranslationIndex });

  // ── Comment Likes ───────────────────────────────────────────────────────────
  migrations.push({ name: "comment_likes.create_table", sql: `CREATE TABLE IF NOT EXISTS comment_likes (id serial PRIMARY KEY, comment_id integer NOT NULL REFERENCES comments(id) ON DELETE CASCADE, user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(comment_id, user_id))` });
  migrations.push({ name: "comment_likes.idx", sql: "CREATE INDEX IF NOT EXISTS comment_likes_comment_id_idx ON comment_likes(comment_id)" });

  // ── Vehicle Images (Smart Vehicle Matching) ──────────────────────────────────
  migrations.push({ name: "vehicle_images.create_table", sql: `CREATE TABLE IF NOT EXISTS vehicle_images (id serial PRIMARY KEY, brand text NOT NULL, model text NOT NULL, year_from integer, year_to integer, image_url text NOT NULL, body_style text, created_by integer REFERENCES users(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now())` });
  migrations.push({ name: "vehicle_images.brand_model_idx", sql: "CREATE INDEX IF NOT EXISTS vehicle_images_brand_model_idx ON vehicle_images(lower(brand), lower(model))" });

  // 201 — allow_edit on rejected driver applications
  migrations.push({ name: "driver_applications.allow_edit", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS allow_edit boolean NOT NULL DEFAULT false" });

  // 202-208 — new vehicle document photo columns
  migrations.push({ name: "driver_applications.photo_vehicle_registration", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_vehicle_registration text" });
  migrations.push({ name: "driver_applications.photo_vehicle_insurance",    sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_vehicle_insurance text" });
  migrations.push({ name: "driver_applications.photo_license_front",        sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_license_front text" });
  migrations.push({ name: "driver_applications.photo_license_back",         sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_license_back text" });
  migrations.push({ name: "driver_applications.photo_vehicle_front",        sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_vehicle_front text" });
  migrations.push({ name: "driver_applications.photo_vehicle_side",         sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_vehicle_side text" });
  migrations.push({ name: "driver_applications.photo_license_plate",        sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_license_plate text" });
  migrations.push({ name: "driver_applications.photo_national_id", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_national_id text" });
  migrations.push({ name: "driver_applications.docs_need_review", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS docs_need_review boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "driver_applications.residential_department", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS residential_department text" });

  // 209-210 — security balance + first recharge flag on promo_wallets
  migrations.push({ name: "promo_wallets.security_balance", sql: "ALTER TABLE promo_wallets ADD COLUMN IF NOT EXISTS security_balance real NOT NULL DEFAULT 0" });
  migrations.push({ name: "promo_wallets.first_recharge_done", sql: "ALTER TABLE promo_wallets ADD COLUMN IF NOT EXISTS first_recharge_done boolean NOT NULL DEFAULT false" });

  // 211 — driver tips table (100% go to driver, no platform cut)
  migrations.push({ name: "driver_tips.create_table", sql: `CREATE TABLE IF NOT EXISTS driver_tips (
    id serial PRIMARY KEY,
    delivery_id integer NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
    from_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    driver_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    amount_usd real NOT NULL,
    message text,
    rating integer,
    from_user_type text NOT NULL DEFAULT 'buyer',
    status text NOT NULL DEFAULT 'completed',
    created_at timestamptz NOT NULL DEFAULT now()
  )` });
  // 212 — tip uniqueness: one tip per (user, delivery) to prevent spam
  migrations.push({ name: "driver_tips.unique_idx", sql: "CREATE UNIQUE INDEX IF NOT EXISTS driver_tips_user_delivery_idx ON driver_tips(from_user_id, delivery_id)" });
  // 213 — indexes for fast driver lookups
  migrations.push({ name: "driver_tips.indexes", sql: `
    CREATE INDEX IF NOT EXISTS driver_tips_driver_user_id_idx ON driver_tips(driver_user_id);
    CREATE INDEX IF NOT EXISTS driver_tips_delivery_id_idx ON driver_tips(delivery_id);
    CREATE INDEX IF NOT EXISTS driver_tips_created_at_idx ON driver_tips(created_at DESC)
  ` });
  // 214 — tips_total column on drivers for fast stats
  migrations.push({ name: "drivers.tips_total", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS tips_total real NOT NULL DEFAULT 0" });
  // 215 — driver reviews table (one review per user per delivery, anti-fraud enforced by UNIQUE index)
  migrations.push({ name: "driver_reviews.create_table", sql: `CREATE TABLE IF NOT EXISTS driver_reviews (
    id serial PRIMARY KEY,
    delivery_id integer NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
    from_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    driver_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment text,
    tags text[],
    from_user_type text NOT NULL DEFAULT 'buyer',
    flagged boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now()
  )` });
  // 216 — one review per (user, delivery) — prevents review spam
  migrations.push({ name: "driver_reviews.unique_idx", sql: "CREATE UNIQUE INDEX IF NOT EXISTS driver_reviews_user_delivery_idx ON driver_reviews(from_user_id, delivery_id)" });
  // 217 — fast lookup indexes
  migrations.push({ name: "driver_reviews.indexes", sql: `
    CREATE INDEX IF NOT EXISTS driver_reviews_driver_user_id_idx ON driver_reviews(driver_user_id);
    CREATE INDEX IF NOT EXISTS driver_reviews_delivery_id_idx ON driver_reviews(delivery_id);
    CREATE INDEX IF NOT EXISTS driver_reviews_rating_idx ON driver_reviews(rating);
    CREATE INDEX IF NOT EXISTS driver_reviews_created_at_idx ON driver_reviews(created_at DESC)
  ` });
  // 218 — driver aggregate columns (avg_rating, review_count, flagged_for_review)
  migrations.push({ name: "drivers.review_count", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS review_count integer NOT NULL DEFAULT 0" });
  migrations.push({ name: "drivers.flagged_for_review", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS flagged_for_review boolean NOT NULL DEFAULT false" });
  // 219 — delivery photo columns for pickup/drop-off verification
  migrations.push({ name: "deliveries.pickup_photo_url", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS pickup_photo_url text" });
  migrations.push({ name: "deliveries.dropoff_photo_url", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS dropoff_photo_url text" });
  // 221 — delivery fee columns on transactions (so buyer total includes delivery at checkout)
  migrations.push({ name: "transactions.delivery_fee_usd", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_fee_usd real" });
  migrations.push({ name: "transactions.delivery_method", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_method text" });
  migrations.push({ name: "transactions.delivery_pickup_city", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_pickup_city text" });
  migrations.push({ name: "transactions.delivery_dest_city", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_dest_city text" });
  // 222 — tip_credit / tip_received are string enum values, no schema change needed
  // 226-227 — international shipping: flat-rate cost + accepted carriers on listings
  migrations.push({ name: "listings.shipping_cost", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS shipping_cost real" });
  migrations.push({ name: "listings.shipping_carriers", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS shipping_carriers text[]" });
  // 228 — seller-chosen local delivery method (motorcycle / car) on listings
  migrations.push({ name: "listings.delivery_method", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS delivery_method text" });
  // 229 — buyer tip for driver (100% goes to driver, boosts priority)
  migrations.push({ name: "deliveries.tip_usd", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS tip_usd real" });
  migrations.push({ name: "deliveries.speed_tier", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS speed_tier text" });
  // 231-240 — driver application new fields (banking, availability, vehicle back photo, selfie)
  migrations.push({ name: "driver_applications.photo_vehicle_back", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_vehicle_back text" });
  migrations.push({ name: "driver_applications.insurance_number", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS insurance_number text" });
  migrations.push({ name: "driver_applications.selfie_photo_url", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS selfie_photo_url text" });
  migrations.push({ name: "driver_applications.bank_name", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS bank_name text" });
  migrations.push({ name: "driver_applications.bank_account_name", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS bank_account_name text" });
  migrations.push({ name: "driver_applications.bank_account_number", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS bank_account_number text" });
  migrations.push({ name: "driver_applications.preferred_payment_method", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS preferred_payment_method text" });
  migrations.push({ name: "driver_applications.work_zones", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS work_zones text" });
  migrations.push({ name: "driver_applications.work_hours", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS work_hours text" });
  migrations.push({ name: "driver_applications.max_delivery_km", sql: "ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS max_delivery_km integer" });

  // 241 — message column on notifications (delivery confirmation codes + rich messages)
  migrations.push({ name: "notifications.message", sql: "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message text" });

  // 242 — listing_id directly on deliveries for reliable product photo display in driver view
  migrations.push({ name: "deliveries.listing_id", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS listing_id integer REFERENCES listings(id)" });

  // 243 — backfill listing_id on existing deliveries from their linked transaction
  migrations.push({ name: "deliveries.listing_id_backfill", sql: `UPDATE deliveries d SET listing_id = t.listing_id FROM transactions t WHERE d.transaction_id = t.id AND d.listing_id IS NULL AND t.listing_id IS NOT NULL` });

  // 244 — cancellation support: timestamp columns for order and delivery cancellations
  migrations.push({ name: "transactions.cancelled_at", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cancelled_at timestamptz" });
  migrations.push({ name: "deliveries.cancelled_at",   sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS cancelled_at timestamptz" });

  // 245 — merchant growth support: business loan applications (Haiti + DR only)
  migrations.push({ name: "loan_applications.create", sql: `
    CREATE TABLE IF NOT EXISTS loan_applications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending_review',
      amount_requested NUMERIC(10,2) NOT NULL,
      term_months INTEGER NOT NULL DEFAULT 6,
      full_name TEXT,
      dob TEXT,
      whatsapp TEXT,
      business_phone TEXT,
      emergency_phone TEXT,
      address TEXT,
      city TEXT,
      country TEXT,
      business_name TEXT,
      business_category TEXT,
      business_description TEXT,
      business_age_years INTEGER,
      monthly_sales_usd NUMERIC(10,2),
      business_photos JSONB DEFAULT '[]'::jsonb,
      product_photos JSONB DEFAULT '[]'::jsonb,
      business_docs JSONB DEFAULT '[]'::jsonb,
      identity_doc TEXT,
      facebook_url TEXT,
      tiktok_url TEXT,
      instagram_url TEXT,
      reviewer_id INTEGER REFERENCES users(id),
      reviewer_note TEXT,
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  ` });
  migrations.push({ name: "loan_applications.user_idx", sql: "CREATE INDEX IF NOT EXISTS loan_applications_user_id_idx ON loan_applications(user_id)" });
  migrations.push({ name: "loan_applications.status_idx", sql: "CREATE INDEX IF NOT EXISTS loan_applications_status_idx ON loan_applications(status)" });

  // 248 — loan repayment: extra columns on loan_applications
  migrations.push({ name: "loan_applications.approved_at",        sql: "ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ" });
  migrations.push({ name: "loan_applications.completed_at",       sql: "ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ" });
  migrations.push({ name: "loan_applications.total_repayment",    sql: "ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS total_repayment_usd NUMERIC(10,2)" });
  migrations.push({ name: "loan_applications.amount_paid",        sql: "ALTER TABLE loan_applications ADD COLUMN IF NOT EXISTS amount_paid_usd NUMERIC(10,2) NOT NULL DEFAULT 0" });

  // 249 — monthly installment schedule per loan
  migrations.push({ name: "loan_installments.create", sql: `
    CREATE TABLE IF NOT EXISTS loan_installments (
      id SERIAL PRIMARY KEY,
      loan_id INTEGER NOT NULL REFERENCES loan_applications(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      installment_number INTEGER NOT NULL,
      due_date TIMESTAMPTZ NOT NULL,
      amount_usd NUMERIC(10,2) NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      paid_at TIMESTAMPTZ,
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_retry_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  ` });
  migrations.push({ name: "loan_installments.loan_idx",   sql: "CREATE INDEX IF NOT EXISTS loan_installments_loan_id_idx ON loan_installments(loan_id)" });
  migrations.push({ name: "loan_installments.user_idx",   sql: "CREATE INDEX IF NOT EXISTS loan_installments_user_id_idx ON loan_installments(user_id)" });
  migrations.push({ name: "loan_installments.status_due", sql: "CREATE INDEX IF NOT EXISTS loan_installments_status_due_idx ON loan_installments(status, due_date)" });

  // 250 — full audit log of every deduction attempt
  migrations.push({ name: "loan_payment_attempts.create", sql: `
    CREATE TABLE IF NOT EXISTS loan_payment_attempts (
      id SERIAL PRIMARY KEY,
      installment_id INTEGER NOT NULL REFERENCES loan_installments(id) ON DELETE CASCADE,
      loan_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      result TEXT NOT NULL,
      error_msg TEXT,
      amount_usd NUMERIC(10,2) NOT NULL,
      attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  ` });
  migrations.push({ name: "loan_payment_attempts.inst_idx", sql: "CREATE INDEX IF NOT EXISTS loan_payment_attempts_inst_idx ON loan_payment_attempts(installment_id)" });

  // 259 — employer verification applications for the Jobs/Djòb marketplace
  migrations.push({ name: "employer_verifications.create", sql: `
    CREATE TABLE IF NOT EXISTS employer_verifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      whatsapp TEXT,
      address TEXT NOT NULL,
      business_name TEXT,
      business_address TEXT,
      id_selfie TEXT,
      id_front TEXT,
      id_back TEXT,
      business_photos TEXT[],
      social_links JSONB,
      status TEXT NOT NULL DEFAULT 'pending',
      rejection_reason TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  ` });
  migrations.push({ name: "employer_verifications.user_idx", sql: "CREATE INDEX IF NOT EXISTS employer_verifications_user_idx ON employer_verifications(user_id)" });
  migrations.push({ name: "employer_verifications.status_idx", sql: "CREATE INDEX IF NOT EXISTS employer_verifications_status_idx ON employer_verifications(status)" });
  migrations.push({ name: "users.is_verified_employer", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified_employer BOOLEAN NOT NULL DEFAULT FALSE" });

  // 260 — job applications (seekers apply to specific jobs)
  migrations.push({ name: "job_applications.create", sql: `
    CREATE TABLE IF NOT EXISTS job_applications (
      id SERIAL PRIMARY KEY,
      job_id INTEGER NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
      applicant_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cover_letter TEXT,
      whatsapp TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      employer_note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(job_id, applicant_id)
    )
  ` });
  migrations.push({ name: "job_applications.job_idx",  sql: "CREATE INDEX IF NOT EXISTS job_applications_job_idx ON job_applications(job_id)" });
  migrations.push({ name: "job_applications.user_idx", sql: "CREATE INDEX IF NOT EXISTS job_applications_user_idx ON job_applications(applicant_id)" });

  // 261 — extra columns on jobs for enhanced posting
  migrations.push({ name: "jobs.category",          sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS category TEXT" });
  migrations.push({ name: "jobs.job_type",           sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS job_type TEXT" });
  migrations.push({ name: "jobs.work_schedule",      sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS work_schedule TEXT" });
  migrations.push({ name: "jobs.salary_max",         sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS salary_max REAL" });
  migrations.push({ name: "jobs.experience_level",   sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS experience_level TEXT" });
  migrations.push({ name: "jobs.deadline",           sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS deadline TIMESTAMPTZ" });
  migrations.push({ name: "jobs.application_count",  sql: "ALTER TABLE jobs ADD COLUMN IF NOT EXISTS application_count INTEGER NOT NULL DEFAULT 0" });

  // 262 — delivery failed-pickup + return trip fee system
  migrations.push({ name: "deliveries.hold_amount_usd",    sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS hold_amount_usd real" });
  migrations.push({ name: "deliveries.hold_released",      sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS hold_released boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "deliveries.hold_released_at",   sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS hold_released_at timestamptz" });
  migrations.push({ name: "deliveries.return_code",        sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS return_code text" });
  migrations.push({ name: "deliveries.return_confirmed_at",sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS return_confirmed_at timestamptz" });
  migrations.push({ name: "deliveries.failed_pickup_at",   sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS failed_pickup_at timestamptz" });
  migrations.push({ name: "deliveries.return_fee_usd",     sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS return_fee_usd real" });

  // 270 — Kart Rechaj (FM Recharge Cards)
  migrations.push({ name: "recharge_cards.create_table", sql: `
    CREATE TABLE IF NOT EXISTS recharge_cards (
      id            SERIAL PRIMARY KEY,
      code          TEXT NOT NULL UNIQUE,
      amount_usd    REAL NOT NULL,
      status        TEXT NOT NULL DEFAULT 'active',
      batch_id      TEXT,
      expires_at    TIMESTAMPTZ,
      created_by    INTEGER REFERENCES users(id),
      redeemed_by   INTEGER REFERENCES users(id),
      redeemed_at   TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `});
  migrations.push({ name: "recharge_cards.idx_code",      sql: "CREATE INDEX IF NOT EXISTS idx_recharge_cards_code      ON recharge_cards(code)" });
  migrations.push({ name: "recharge_cards.idx_status",    sql: "CREATE INDEX IF NOT EXISTS idx_recharge_cards_status    ON recharge_cards(status)" });
  migrations.push({ name: "recharge_cards.idx_batch",     sql: "CREATE INDEX IF NOT EXISTS idx_recharge_cards_batch_id  ON recharge_cards(batch_id)" });
  migrations.push({ name: "messages.is_deleted",          sql: "ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false" });
  migrations.push({ name: "messages.deleted_at",          sql: "ALTER TABLE messages ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ" });
  migrations.push({ name: "transactions.shipping_zip",    sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_zip TEXT" });
  migrations.push({ name: "listings.weight_lbs",          sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS weight_lbs REAL" });
  migrations.push({ name: "listings.package_length_in",   sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS package_length_in REAL" });
  migrations.push({ name: "listings.package_width_in",    sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS package_width_in REAL" });
  migrations.push({ name: "listings.package_height_in",   sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS package_height_in REAL" });

  // ── BNPL settings table ───────────────────────────────────────────────────
  migrations.push({
    name: "bnpl_settings.create_table",
    sql: `
      CREATE TABLE IF NOT EXISTS bnpl_settings (
        id INTEGER PRIMARY KEY,
        klarna_enabled BOOLEAN NOT NULL DEFAULT true,
        affirm_enabled BOOLEAN NOT NULL DEFAULT true,
        afterpay_enabled BOOLEAN NOT NULL DEFAULT true,
        min_amount_usd REAL NOT NULL DEFAULT 50,
        max_amount_usd REAL NOT NULL DEFAULT 2000,
        platform_fee_pct REAL NOT NULL DEFAULT 3.5,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
  });
  migrations.push({
    name: "bnpl_settings.seed_default_row",
    sql: `
      INSERT INTO bnpl_settings (id, klarna_enabled, affirm_enabled, afterpay_enabled, min_amount_usd, max_amount_usd, platform_fee_pct)
      VALUES (1, true, true, true, 50, 2000, 3.5)
      ON CONFLICT (id) DO NOTHING
    `,
  });

  // ── Drop old security floor constraint (model changed: balanceUsd is now SPENDABLE only) ──
  // Previously balance_usd included the $2 security, so we had a floor constraint.
  // Now security is hard-deducted: balance_usd can legitimately be 0 while securityBalance=$2.
  migrations.push({
    name: "promo_wallets.drop_balance_security_floor_constraint",
    sql: `
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'promo_wallets_balance_above_security_floor'
            AND conrelid = 'promo_wallets'::regclass
        ) THEN
          ALTER TABLE promo_wallets
            DROP CONSTRAINT promo_wallets_balance_above_security_floor;
        END IF;
      END
      $$
    `,
  });

  // ── NEUTRALIZED: security deposit deduction — system removed ────────────────
  // This migration previously deducted security_balance from balance_usd on
  // every restart (NOT idempotent). Replaced with a harmless no-op so the
  // migration name remains tracked without causing further balance deductions.
  migrations.push({
    name: "promo_wallets.fix_security_deposit_hard_deduct",
    sql: `SELECT 1 -- no-op: security deposit system removed`,
  });

  // ── Order Returns System ──────────────────────────────────────────────────────
  migrations.push({
    name: "order_returns.create_table",
    sql: `
      CREATE TABLE IF NOT EXISTS order_returns (
        id                     SERIAL PRIMARY KEY,
        order_id               INTEGER NOT NULL REFERENCES transactions(id),
        buyer_id               INTEGER NOT NULL REFERENCES users(id),
        seller_id              INTEGER REFERENCES users(id),
        reason                 TEXT NOT NULL,
        description            TEXT,
        status                 TEXT NOT NULL DEFAULT 'requested',
        seller_note            TEXT,
        admin_note             TEXT,
        return_tracking_number TEXT,
        return_carrier         TEXT,
        refund_amount          REAL,
        requested_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        seller_responded_at    TIMESTAMPTZ,
        admin_decided_at       TIMESTAMPTZ,
        buyer_shipped_at       TIMESTAMPTZ,
        refunded_at            TIMESTAMPTZ,
        created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
  });
  migrations.push({ name: "order_returns.idx_order",  sql: "CREATE INDEX IF NOT EXISTS idx_order_returns_order  ON order_returns(order_id)" });
  migrations.push({ name: "order_returns.idx_buyer",  sql: "CREATE INDEX IF NOT EXISTS idx_order_returns_buyer  ON order_returns(buyer_id)" });
  migrations.push({ name: "order_returns.idx_seller", sql: "CREATE INDEX IF NOT EXISTS idx_order_returns_seller ON order_returns(seller_id)" });
  migrations.push({ name: "order_returns.idx_status", sql: "CREATE INDEX IF NOT EXISTS idx_order_returns_status ON order_returns(status)" });
  migrations.push({ name: "order_returns.add_refund_method",    sql: "ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS refund_method TEXT DEFAULT 'wallet'" });
  migrations.push({ name: "order_returns.add_stripe_refund_id", sql: "ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS stripe_refund_id TEXT" });
  migrations.push({
    name: "order_returns.add_return_address",
    sql: `
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_recipient_name TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_phone TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_address_line1 TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_address_line2 TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_city TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_state TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_postal_code TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_country TEXT;
      ALTER TABLE order_returns ADD COLUMN IF NOT EXISTS return_instructions TEXT;
    `,
  });

  // ── Super Admin Stripe refund operations ledger ─────────────────────────────
  // This is deliberately separate from order_returns: one payment can have
  // multiple Stripe and offline partial refunds, each with its own idempotency
  // key and provider lifecycle.
  migrations.push({
    name: "stripe_refund_ledger.create_table",
    sql: `
      CREATE TABLE IF NOT EXISTS stripe_refund_ledger (
        id                 SERIAL PRIMARY KEY,
        transaction_id     INTEGER NOT NULL REFERENCES transactions(id),
        mode               TEXT NOT NULL DEFAULT 'stripe',
        amount_cents       INTEGER NOT NULL CHECK (amount_cents > 0),
        currency           TEXT NOT NULL,
        reason             TEXT NOT NULL,
        request_id         TEXT NOT NULL,
        idempotency_key    TEXT NOT NULL,
        stripe_refund_id   TEXT,
        provider_status    TEXT NOT NULL DEFAULT 'pending',
        external_reference TEXT,
        actor_id           INTEGER REFERENCES users(id),
        failure_code       TEXT,
        failure_message    TEXT,
        failure_metadata   JSONB,
        metadata           JSONB,
        created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
  });
  migrations.push({ name: "transactions.add_stripe_verified_amount_cents", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_verified_amount_cents INTEGER" });
  migrations.push({ name: "transactions.add_stripe_verified_status", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_verified_status TEXT" });
  migrations.push({ name: "transactions.add_stripe_verified_currency", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_verified_currency TEXT" });
  migrations.push({ name: "transactions.add_stripe_verified_at", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS stripe_verified_at TIMESTAMPTZ" });
  migrations.push({
    name: "stripe_refund_ledger.request_unique",
    sql: "CREATE UNIQUE INDEX IF NOT EXISTS stripe_refund_ledger_request_id_unique ON stripe_refund_ledger(request_id)",
  });
  migrations.push({
    name: "stripe_refund_ledger.idempotency_unique",
    sql: "CREATE UNIQUE INDEX IF NOT EXISTS stripe_refund_ledger_idempotency_key_unique ON stripe_refund_ledger(idempotency_key)",
  });
  migrations.push({
    name: "stripe_refund_ledger.stripe_refund_unique",
    sql: "CREATE UNIQUE INDEX IF NOT EXISTS stripe_refund_ledger_stripe_refund_id_unique ON stripe_refund_ledger(stripe_refund_id) WHERE stripe_refund_id IS NOT NULL",
  });
  migrations.push({
    name: "stripe_refund_ledger.transaction_idx",
    sql: "CREATE INDEX IF NOT EXISTS stripe_refund_ledger_transaction_idx ON stripe_refund_ledger(transaction_id, created_at)",
  });
  migrations.push({
    name: "stripe_refund_ledger.status_idx",
    sql: "CREATE INDEX IF NOT EXISTS stripe_refund_ledger_status_idx ON stripe_refund_ledger(provider_status)",
  });
  migrations.push({ name: "stripe_refund_ledger.add_approved_by", sql: "ALTER TABLE stripe_refund_ledger ADD COLUMN IF NOT EXISTS approved_by_id INTEGER REFERENCES users(id)" });
  migrations.push({ name: "stripe_refund_ledger.add_approved_at", sql: "ALTER TABLE stripe_refund_ledger ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ" });
  migrations.push({ name: "stripe_refund_ledger.approval_idx", sql: "CREATE INDEX IF NOT EXISTS stripe_refund_ledger_approval_idx ON stripe_refund_ledger(provider_status, created_at DESC)" });
  migrations.push({
    name: "stripe_webhook_events.create_table",
    sql: `CREATE TABLE IF NOT EXISTS stripe_webhook_events (
      id BIGSERIAL PRIMARY KEY,
      stripe_event_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL,
      livemode BOOLEAN NOT NULL DEFAULT FALSE,
      provider_created_at TIMESTAMPTZ,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      processed_at TIMESTAMPTZ,
      processing_status TEXT NOT NULL DEFAULT 'processing',
      attempt_count INTEGER NOT NULL DEFAULT 1,
      last_error TEXT,
      object_reference TEXT,
      related_references TEXT[] NOT NULL DEFAULT '{}',
      event_payload JSONB,
      lease_expires_at TIMESTAMPTZ
    )`,
  });
  migrations.push({ name: "stripe_webhook_events.add_related_references", sql: "ALTER TABLE stripe_webhook_events ADD COLUMN IF NOT EXISTS related_references TEXT[] NOT NULL DEFAULT '{}'" });
  migrations.push({ name: "stripe_webhook_events.add_event_payload", sql: "ALTER TABLE stripe_webhook_events ADD COLUMN IF NOT EXISTS event_payload JSONB" });
  migrations.push({ name: "stripe_webhook_events.add_lease", sql: "ALTER TABLE stripe_webhook_events ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ" });
  migrations.push({
    name: "stripe_webhook_events.status_idx",
    sql: "CREATE INDEX IF NOT EXISTS stripe_webhook_events_status_idx ON stripe_webhook_events(processing_status, received_at DESC)",
  });

  // ── AI Guardian decisions table ──────────────────────────────────────────────
  migrations.push({
    name: "ai_guardian_decisions.create_table",
    sql: `
      CREATE TABLE IF NOT EXISTS ai_guardian_decisions (
        id               SERIAL PRIMARY KEY,
        user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action           TEXT NOT NULL,
        reason           TEXT NOT NULL,
        triggered_by     TEXT NOT NULL DEFAULT 'system',
        ai_analysis      TEXT,
        expires_at       TIMESTAMPTZ,
        admin_reviewed   BOOLEAN NOT NULL DEFAULT false,
        admin_reviewed_at TIMESTAMPTZ,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
  });
  migrations.push({ name: "ai_guardian_decisions.idx_user",    sql: "CREATE INDEX IF NOT EXISTS ai_guardian_user_idx    ON ai_guardian_decisions(user_id)" });
  migrations.push({ name: "ai_guardian_decisions.idx_action",  sql: "CREATE INDEX IF NOT EXISTS ai_guardian_action_idx  ON ai_guardian_decisions(action)" });
  migrations.push({ name: "ai_guardian_decisions.idx_created", sql: "CREATE INDEX IF NOT EXISTS ai_guardian_created_idx ON ai_guardian_decisions(created_at DESC)" });

  // ── NEUTRALIZED: universal security deposit backfill — system removed ────────
  // This migration previously deducted $2 from every wallet with balance >= 2.
  // The security deposit system is fully discontinued. No-op to avoid re-deduction.
  migrations.push({
    name: "promo_wallets.universal_security_backfill_v2",
    sql: `SELECT 1 -- no-op: security deposit system removed`,
  });

  migrations.push({ name: "users.must_change_password", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false" });

  migrations.push({
    name: "chargebacks.create_table",
    sql: `
      CREATE TABLE IF NOT EXISTS chargebacks (
        id                       SERIAL PRIMARY KEY,
        user_id                  INTEGER REFERENCES users(id),
        stripe_dispute_id        TEXT UNIQUE,
        stripe_charge_id         TEXT,
        stripe_payment_intent_id TEXT,
        amount_usd               REAL NOT NULL,
        status                   TEXT NOT NULL DEFAULT 'open',
        wallet_deducted          BOOLEAN NOT NULL DEFAULT false,
        user_restricted          BOOLEAN NOT NULL DEFAULT false,
        notes                    TEXT,
        resolved_by              INTEGER REFERENCES users(id),
        created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        resolved_at              TIMESTAMPTZ
      )
    `,
  });
  migrations.push({ name: "chargebacks.idx_user",    sql: "CREATE INDEX IF NOT EXISTS idx_chargebacks_user    ON chargebacks(user_id)" });
  migrations.push({ name: "chargebacks.idx_dispute", sql: "CREATE INDEX IF NOT EXISTS idx_chargebacks_dispute ON chargebacks(stripe_dispute_id)" });
  migrations.push({ name: "chargebacks.idx_status",  sql: "CREATE INDEX IF NOT EXISTS idx_chargebacks_status  ON chargebacks(status)" });
  migrations.push({ name: "chargebacks.add_wallet_debited_usd", sql: "ALTER TABLE chargebacks ADD COLUMN IF NOT EXISTS wallet_debited_usd NUMERIC(12,2) NOT NULL DEFAULT 0" });
  migrations.push({ name: "chargebacks.add_outstanding_debt_usd", sql: "ALTER TABLE chargebacks ADD COLUMN IF NOT EXISTS outstanding_debt_usd NUMERIC(12,2) NOT NULL DEFAULT 0" });
  migrations.push({ name: "chargebacks.add_restriction_applied", sql: "ALTER TABLE chargebacks ADD COLUMN IF NOT EXISTS restriction_applied BOOLEAN NOT NULL DEFAULT false" });

  // ── Wallet balance floor constraints (DB-level hard guarantee) ────────────
  // These CHECK constraints make it impossible for any code path — including
  // future bugs — to push any balance column below zero at the database level.
  // Wallet balance floor constraints — DB-level hard guarantee against negative balances.
  // Uses DO $$ ... EXCEPTION WHEN duplicate_object THEN NULL $$ for true idempotency:
  // ADD CONSTRAINT has no IF NOT EXISTS in PostgreSQL, and Drizzle wraps the error as
  // "Failed query: ..." so the catch block's "already exists" check doesn't fire.
  migrations.push({ name: "promo_wallets.chk_balance_usd_non_negative", sql: `
    DO $$ BEGIN
      ALTER TABLE promo_wallets ADD CONSTRAINT chk_balance_usd_non_negative CHECK (balance_usd >= 0);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  ` });
  migrations.push({ name: "promo_wallets.chk_security_balance_non_negative", sql: `
    DO $$ BEGIN
      ALTER TABLE promo_wallets ADD CONSTRAINT chk_security_balance_non_negative CHECK (security_balance >= 0);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  ` });
  migrations.push({ name: "promo_wallets.chk_promo_balance_non_negative", sql: `
    DO $$ BEGIN
      ALTER TABLE promo_wallets ADD CONSTRAINT chk_promo_balance_non_negative CHECK (promo_balance >= 0);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  ` });
  migrations.push({ name: "promo_wallets.chk_unlocked_balance_non_negative", sql: `
    DO $$ BEGIN
      ALTER TABLE promo_wallets ADD CONSTRAINT chk_unlocked_balance_non_negative CHECK (unlocked_balance >= 0);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END $$
  ` });

  // ── Auto-approve sammyjeanlouis8@gmail.com as Authorized Agent ───────────────
  // Platform owner gets $15,000/month transfer limit. Idempotent: skips if an
  // approved record already exists for this user.
  migrations.push({
    name: "agent_applications.owner_sammy_auto_approve",
    sql: `
      DO $$
      DECLARE
        v_user_id INTEGER;
        v_phone   TEXT;
      BEGIN
        SELECT id, COALESCE(phone, '+50900000000')
          INTO v_user_id, v_phone
          FROM users
         WHERE lower(email) = 'sammyjeanlouis8@gmail.com'
         LIMIT 1;

        IF v_user_id IS NOT NULL THEN
          IF NOT EXISTS (
            SELECT 1 FROM agent_applications
             WHERE user_id = v_user_id AND status = 'approved'
          ) THEN
            INSERT INTO agent_applications (
              user_id, status,
              full_name, address, country, city, phone, whatsapp_number,
              monthly_limit_usd, reviewed_at, admin_note,
              created_at, updated_at
            ) VALUES (
              v_user_id, 'approved',
              'Sammy Jean Louis', 'Haiti', 'HT', 'Port-au-Prince',
              v_phone, v_phone,
              15000, NOW(), 'Auto-approved: Platform owner / Super Admin',
              NOW(), NOW()
            );
          END IF;
        END IF;
      END $$
    `,
  });

  // ── Retroactive security_deposit wallet_transaction entries ──────────────────
  // Users who had $2 taken silently by the universal_security_backfill_v2
  // migration have NO wallet_transaction record for it. This migration creates
  // the missing entries so wallet history reconciles correctly.
  migrations.push({
    name: "wallet_transactions.backfill_missing_security_deposits_v1",
    sql: `
      INSERT INTO wallet_transactions (user_id, type, amount_usd, status, note, created_at)
      SELECT
        pw.user_id,
        'security_deposit',
        -2,
        'completed',
        'Depòt sekirite — $2.00 bloke kont fro (retroaktif)',
        NOW()
      FROM promo_wallets pw
      WHERE pw.security_balance > 0
        AND pw.first_recharge_done = true
        AND NOT EXISTS (
          SELECT 1 FROM wallet_transactions wt
          WHERE wt.user_id = pw.user_id
            AND wt.type = 'security_deposit'
        )
    `,
  });

  migrations.push({
    name: "transactions.add_delivery_type_v1",
    sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS delivery_type TEXT DEFAULT 'delivery'`,
  });

  migrations.push({
    name: "transactions.add_buyer_proposed_delivery_fee_v1",
    sql: `ALTER TABLE transactions ADD COLUMN IF NOT EXISTS buyer_proposed_delivery_fee REAL`,
  },
  {
    name: "listings.item_size",
    sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS item_size text`,
  },
  // ── Buyer-absent delivery flow ────────────────────────────────────────────
  {
    name: "deliveries.arrived_at",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS arrived_at timestamptz`,
  },
  {
    name: "deliveries.buyer_absent_at",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS buyer_absent_at timestamptz`,
  },
  {
    name: "deliveries.buyer_reschedule_deadline",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS buyer_reschedule_deadline timestamptz`,
  },
  {
    name: "deliveries.reschedule_count",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS reschedule_count int NOT NULL DEFAULT 0`,
  });

  // ── vendor_subscriptions: FM-wallet auto-renewal columns ──────────────────
  migrations.push({
    name: "vendor_subscriptions.wallet_payment_attempts",
    sql: `ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS wallet_payment_attempts integer NOT NULL DEFAULT 0`,
  });
  migrations.push({
    name: "vendor_subscriptions.next_wallet_retry_at",
    sql: `ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS next_wallet_retry_at timestamptz`,
  });
  migrations.push({
    name: "vendor_subscriptions.next_wallet_retry_idx",
    sql: `CREATE INDEX IF NOT EXISTS vendor_subscriptions_next_wallet_retry_idx ON vendor_subscriptions(next_wallet_retry_at)`,
  });
  migrations.push({
    name: "vendor_subscriptions.provider_isolation_v1",
    sql: `
      ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS billing_provider TEXT NOT NULL DEFAULT 'fm_wallet';
      ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'fm_wallet';
      ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS provider_subscription_id TEXT;
      ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS original_transaction_id TEXT;
      ALTER TABLE vendor_subscriptions ADD COLUMN IF NOT EXISTS last_provider_event_at TIMESTAMPTZ;
      UPDATE vendor_subscriptions SET billing_provider = 'stripe', source = 'stripe' WHERE stripe_subscription_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS vendor_subscriptions_provider_idx ON vendor_subscriptions(billing_provider, provider_subscription_id);
      CREATE UNIQUE INDEX IF NOT EXISTS vendor_subscriptions_original_transaction_unique ON vendor_subscriptions(original_transaction_id) WHERE original_transaction_id IS NOT NULL;
    `,
  });
  migrations.push({
    name: "revenuecat_webhook_events.create",
    sql: `CREATE TABLE IF NOT EXISTS revenuecat_webhook_events (
      event_id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      original_transaction_id TEXT,
      event_at TIMESTAMPTZ,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });

  // ── Deduplicate wallet_transactions.payment_ref before adding unique index ───
  // If any historical rows share the same non-null payment_ref (e.g. from an
  // earlier version of the return flow that reused the same ref for both seller
  // debit and buyer credit), rename the older duplicates so the index creation
  // below can succeed. Idempotent: no-op when no duplicates exist.
  migrations.push({
    name: "wallet_transactions.dedup_payment_ref_v1",
    sql: `UPDATE wallet_transactions
          SET payment_ref = payment_ref || '_legacy_dup_' || id
          WHERE id IN (
            SELECT id FROM (
              SELECT id,
                     ROW_NUMBER() OVER (
                       PARTITION BY payment_ref
                       ORDER BY created_at DESC, id DESC
                     ) AS rn
              FROM wallet_transactions
              WHERE payment_ref IS NOT NULL
            ) ranked
            WHERE rn > 1
          )`,
  });

  // ── Restore security deposit to balance_usd (runs inside the loop) ───────────
  // Returns any locked security_balance back to balance_usd.
  migrations.push({
    name: "wallet_transactions.add_payment_ref_unique_idx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_payment_ref_unique_idx
          ON wallet_transactions (payment_ref)
          WHERE payment_ref IS NOT NULL`,
  });

  // Idempotent: WHERE security_balance > 0 only matches wallets not yet restored.
  // Previously this was pushed AFTER the for loop (bug) and never ran — fixed here.
  migrations.push({
    name: "promo_wallets.remove_security_deposit_v1",
    sql: `UPDATE promo_wallets
          SET balance_usd      = balance_usd + security_balance,
              security_balance = 0,
              updated_at       = NOW()
          WHERE security_balance > 0`,
  });

  // ── KYC / Identity verification ───────────────────────────────────────────
  migrations.push({
    name: "users.kyc_columns_v1",
    sql: `ALTER TABLE users
          ADD COLUMN IF NOT EXISTS kyc_status TEXT NOT NULL DEFAULT 'not_submitted',
          ADD COLUMN IF NOT EXISTS kyc_document_url TEXT,
          ADD COLUMN IF NOT EXISTS kyc_selfie_url TEXT,
          ADD COLUMN IF NOT EXISTS kyc_document_type TEXT,
          ADD COLUMN IF NOT EXISTS kyc_rejection_reason TEXT,
          ADD COLUMN IF NOT EXISTS kyc_submitted_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS kyc_reviewed_at TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS kyc_reviewed_by INTEGER`,
  });

  migrations.push({
    name: "users.kyc_status_idx_v1",
    sql: `CREATE INDEX IF NOT EXISTS users_kyc_status_idx ON users (kyc_status)`,
  });

  migrations.push({
    name: "expo_push_tokens.create_table",
    sql: `CREATE TABLE IF NOT EXISTS expo_push_tokens (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token text NOT NULL,
      device_id text,
      platform text,
      created_at timestamptz NOT NULL DEFAULT NOW(),
      updated_at timestamptz NOT NULL DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "agent_applications.exchange_rate",
    sql: `ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS exchange_rate real`,
  });

  migrations.push({
    name: "agent_applications.sale_type",
    sql: `ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS sale_type text`,
  });

  migrations.push({
    name: "agent_applications.exchange_rate_dop",
    sql: `ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS exchange_rate_dop real`,
  });

  migrations.push({
    name: "agent_applications.wholesale_rate",
    sql: `ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS wholesale_rate real`,
  });

  migrations.push({
    name: "agent_applications.retail_rate",
    sql: `ALTER TABLE agent_applications ADD COLUMN IF NOT EXISTS retail_rate real`,
  });

  migrations.push({
    name: "expo_push_tokens.indexes",
    sql: `
      CREATE UNIQUE INDEX IF NOT EXISTS expo_push_tokens_token_idx    ON expo_push_tokens(token);
      CREATE        INDEX IF NOT EXISTS expo_push_tokens_user_id_idx  ON expo_push_tokens(user_id)
    `,
  });

  // Speeds account-switch / logout deviceId ownership transfers.
  migrations.push({
    name: "expo_push_tokens.device_id_idx",
    sql: `CREATE INDEX IF NOT EXISTS expo_push_tokens_device_id_idx ON expo_push_tokens(device_id)`,
  });

  // ── Fraud Prevention Tables ───────────────────────────────────────────────

  migrations.push({
    name: "fraud.risk_scores_table_v1",
    sql: `CREATE TABLE IF NOT EXISTS fraud_risk_scores (
      id serial PRIMARY KEY,
      user_id integer UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      score integer NOT NULL DEFAULT 0,
      level text NOT NULL DEFAULT 'low',
      device_score integer NOT NULL DEFAULT 0,
      ip_score integer NOT NULL DEFAULT 0,
      behavior_score integer NOT NULL DEFAULT 0,
      payment_score integer NOT NULL DEFAULT 0,
      content_score integer NOT NULL DEFAULT 0,
      last_computed_at timestamptz DEFAULT NOW(),
      updated_at timestamptz DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "fraud.events_table_v1",
    sql: `CREATE TABLE IF NOT EXISTS fraud_events (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_type text NOT NULL,
      severity text NOT NULL DEFAULT 'low',
      score_delta integer NOT NULL DEFAULT 0,
      details jsonb,
      ip text,
      created_at timestamptz NOT NULL DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "fraud.events_indexes_v1",
    sql: `
      CREATE INDEX IF NOT EXISTS fraud_events_user_id_idx  ON fraud_events(user_id);
      CREATE INDEX IF NOT EXISTS fraud_events_type_idx     ON fraud_events(event_type);
      CREATE INDEX IF NOT EXISTS fraud_events_created_idx  ON fraud_events(created_at DESC)
    `,
  });

  migrations.push({
    name: "fraud.alerts_table_v1",
    sql: `CREATE TABLE IF NOT EXISTS fraud_alerts (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      alert_type text NOT NULL,
      severity text NOT NULL DEFAULT 'medium',
      title text NOT NULL,
      description text,
      meta jsonb,
      resolved boolean NOT NULL DEFAULT false,
      resolved_by integer REFERENCES users(id),
      resolved_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "fraud.alerts_indexes_v1",
    sql: `
      CREATE INDEX IF NOT EXISTS fraud_alerts_user_id_idx  ON fraud_alerts(user_id);
      CREATE INDEX IF NOT EXISTS fraud_alerts_resolved_idx ON fraud_alerts(resolved);
      CREATE INDEX IF NOT EXISTS fraud_alerts_severity_idx ON fraud_alerts(severity)
    `,
  });

  migrations.push({
    name: "fraud.device_fingerprints_table_v1",
    sql: `CREATE TABLE IF NOT EXISTS fraud_device_fingerprints (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      fingerprint text NOT NULL,
      platform text,
      screen_res text,
      timezone text,
      languages text,
      hardware_concurrency integer,
      last_seen_ip text,
      last_seen_at timestamptz DEFAULT NOW(),
      created_at timestamptz NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, fingerprint)
    )`,
  });

  migrations.push({
    name: "fraud.device_fingerprints_idx_v1",
    sql: `CREATE INDEX IF NOT EXISTS fraud_fingerprint_idx ON fraud_device_fingerprints(fingerprint)`,
  });

  migrations.push({
    name: "fraud.ip_logs_table_v1",
    sql: `CREATE TABLE IF NOT EXISTS fraud_ip_logs (
      id serial PRIMARY KEY,
      user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ip text NOT NULL,
      country text,
      is_vpn boolean NOT NULL DEFAULT false,
      is_datacenter boolean NOT NULL DEFAULT false,
      asn text,
      action text,
      created_at timestamptz NOT NULL DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "fraud.ip_logs_indexes_v1",
    sql: `
      CREATE INDEX IF NOT EXISTS fraud_ip_logs_user_idx ON fraud_ip_logs(user_id);
      CREATE INDEX IF NOT EXISTS fraud_ip_logs_ip_idx   ON fraud_ip_logs(ip)
    `,
  });

  migrations.push({
    name: "fraud.rules_table_v2",
    sql: `CREATE TABLE IF NOT EXISTS fraud_rules (
      id serial PRIMARY KEY,
      country text,
      rule_key text NOT NULL,
      rule_value text NOT NULL,
      description text,
      enabled boolean NOT NULL DEFAULT true,
      updated_at timestamptz DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "fraud.rules_unique_idx_v1",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS fraud_rules_country_key_uidx
          ON fraud_rules (COALESCE(country, '__global__'), rule_key)`,
  });

  migrations.push({
    name: "fraud.rules_defaults_v2",
    sql: `INSERT INTO fraud_rules (country, rule_key, rule_value, description, enabled)
      VALUES
        (NULL, 'max_listings_per_hour',   '8',    'Max listings per hour before rapid-posting flag', true),
        (NULL, 'max_messages_per_hour',   '15',   'Max unique conversations per hour before mass-messaging flag', true),
        (NULL, 'max_accounts_per_ip_day', '3',    'Max new accounts from same IP per 24h', true),
        (NULL, 'scam_score_medium',       '30',   'Content scam score threshold for medium severity', true),
        (NULL, 'scam_score_high',         '60',   'Content scam score threshold for high severity', true),
        (NULL, 'auto_suspend_threshold',  '80',   'Risk score that triggers auto-suspension', true),
        (NULL, 'vpn_ip_score_weight',     '12',   'Score added when VPN/datacenter IP detected', true)
      ON CONFLICT DO NOTHING`,
  });

  // ── Commission rate: 7% merchant sales, 20% delivery (platform cut) ─────────
  migrations.push({
    name: "platform.commission_rates_7pct_merchant_v1",
    sql: `INSERT INTO platform_settings (key, value, updated_at)
      VALUES
        ('commission_rate_default',  '0.07', NOW()),
        ('commission_rate_moncash',  '0.07', NOW()),
        ('commission_rate_stripe',   '0.07', NOW()),
        ('stripe_commission_rate',   '0.07', NOW())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
  });

  // Referral Ranking System
  migrations.push({ name: "users.referral_points",   sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_points integer NOT NULL DEFAULT 0" });
  migrations.push({ name: "users.referral_count",    sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_count integer NOT NULL DEFAULT 0" });
  migrations.push({
    name: "create_referrals_table",
    sql: `CREATE TABLE IF NOT EXISTS referrals (
      id serial PRIMARY KEY,
      referrer_id integer NOT NULL,
      referred_user_id integer NOT NULL,
      status text NOT NULL DEFAULT 'verified',
      points_awarded integer NOT NULL DEFAULT 10,
      is_flagged boolean NOT NULL DEFAULT false,
      flag_reason text,
      admin_note text,
      ip_address text,
      device_id text,
      created_at timestamptz NOT NULL DEFAULT now(),
      reviewed_at timestamptz,
      reviewed_by integer
    )`,
  });
  migrations.push({ name: "referrals.idx_referrer",       sql: "CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals(referrer_id)" });
  migrations.push({ name: "referrals.idx_referred",       sql: "CREATE INDEX IF NOT EXISTS referrals_referred_idx ON referrals(referred_user_id)" });
  migrations.push({ name: "referrals.unique_referred",    sql: "CREATE UNIQUE INDEX IF NOT EXISTS referrals_referred_unique ON referrals(referred_user_id)" });

  // ── Flex Card debt restriction (blocks ONLY outgoing money) ─────────────────
  migrations.push({ name: "users.flex_card_blocked",  sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS flex_card_blocked boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "users.flex_card_debt_usd", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS flex_card_debt_usd real NOT NULL DEFAULT 0" });
  migrations.push({
    name: "flex_card_debts.create",
    sql: `CREATE TABLE IF NOT EXISTS flex_card_debts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id),
      admin_id INTEGER REFERENCES users(id),
      reason TEXT NOT NULL,
      reference_code TEXT NOT NULL UNIQUE,
      original_amount_usd REAL NOT NULL,
      outstanding_usd REAL NOT NULL,
      notes TEXT,
      deadline TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'active',
      blocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      cleared_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "flex_card_debts.user_idx",   sql: "CREATE INDEX IF NOT EXISTS flex_card_debts_user_idx ON flex_card_debts(user_id)" });
  migrations.push({ name: "flex_card_debts.status_idx", sql: "CREATE INDEX IF NOT EXISTS flex_card_debts_status_idx ON flex_card_debts(status)" });
  migrations.push({ name: "flex_card_debts.one_active_per_user", sql: "CREATE UNIQUE INDEX IF NOT EXISTS flex_card_debts_one_active_idx ON flex_card_debts(user_id) WHERE status = 'active'" });
  migrations.push({
    name: "flex_card_repayments.create",
    sql: `CREATE TABLE IF NOT EXISTS flex_card_repayments (
      id SERIAL PRIMARY KEY,
      debt_id INTEGER NOT NULL REFERENCES flex_card_debts(id),
      user_id INTEGER NOT NULL REFERENCES users(id),
      amount_usd REAL NOT NULL,
      outstanding_after_usd REAL NOT NULL,
      source TEXT NOT NULL DEFAULT 'fm_wallet',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "flex_card_repayments.debt_idx", sql: "CREATE INDEX IF NOT EXISTS flex_card_repayments_debt_idx ON flex_card_repayments(debt_id)" });
  migrations.push({ name: "flex_card_repayments.user_idx", sql: "CREATE INDEX IF NOT EXISTS flex_card_repayments_user_idx ON flex_card_repayments(user_id)" });

  // ── Driver zone preference (department-level delivery visibility) ────────────
  migrations.push({ name: "drivers.department", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS department text" });
  // Multi-commune work zones for Haiti drivers (JSON string array)
  migrations.push({ name: "drivers.work_zones", sql: "ALTER TABLE drivers ADD COLUMN IF NOT EXISTS work_zones text" });

  // ── Flexa TV ─────────────────────────────────────────────────────────────────
  migrations.push({
    name: "tv_series.create",
    sql: `CREATE TABLE IF NOT EXISTS tv_series (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      thumbnail_url TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "tv_programs.create",
    sql: `CREATE TABLE IF NOT EXISTS tv_programs (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT NOT NULL DEFAULT 'program',
      video_url TEXT,
      video_key TEXT,
      thumbnail_url TEXT,
      duration_minutes INTEGER,
      scheduled_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      series_id INTEGER REFERENCES tv_series(id) ON DELETE SET NULL,
      episode_number INTEGER,
      season_number INTEGER DEFAULT 1,
      is_active BOOLEAN NOT NULL DEFAULT true,
      is_featured BOOLEAN NOT NULL DEFAULT false,
      created_by INTEGER,
      view_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "tv_programs.sched_idx", sql: "CREATE INDEX IF NOT EXISTS tv_programs_scheduled_at_idx ON tv_programs(scheduled_at)" });
  migrations.push({ name: "tv_programs.series_idx", sql: "CREATE INDEX IF NOT EXISTS tv_programs_series_id_idx ON tv_programs(series_id)" });

  // ── Flexa Music ───────────────────────────────────────────────────────────────
  migrations.push({
    name: "music_tracks.create",
    sql: `CREATE TABLE IF NOT EXISTS music_tracks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      album TEXT,
      genre TEXT,
      audio_url TEXT,
      cover_url TEXT,
      duration_seconds INTEGER,
      type TEXT NOT NULL DEFAULT 'free',
      is_active BOOLEAN NOT NULL DEFAULT true,
      is_featured BOOLEAN NOT NULL DEFAULT false,
      play_count INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "music_tracks.genre_idx", sql: "CREATE INDEX IF NOT EXISTS music_tracks_genre_idx ON music_tracks(genre)" });
  migrations.push({ name: "music_tracks.artist_idx", sql: "CREATE INDEX IF NOT EXISTS music_tracks_artist_idx ON music_tracks(artist)" });
  migrations.push({ name: "music_tracks.active_idx",       sql: "CREATE INDEX IF NOT EXISTS music_tracks_active_idx ON music_tracks(is_active)" });
  // Artist ownership + impression counters (added after initial release)
  migrations.push({ name: "music_tracks.artist_user_id",      sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS artist_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL" });
  migrations.push({ name: "music_tracks.total_impressions",   sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS total_impressions INTEGER NOT NULL DEFAULT 0" });
  migrations.push({ name: "music_tracks.valid_impressions",   sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS valid_impressions INTEGER NOT NULL DEFAULT 0" });
  migrations.push({ name: "music_tracks.estimated_revenue_usd", sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS estimated_revenue_usd REAL NOT NULL DEFAULT 0" });
  migrations.push({ name: "music_tracks.artist_idx",          sql: "CREATE INDEX IF NOT EXISTS music_tracks_artist_user_idx ON music_tracks(artist_user_id)" });

  // ── Music Ad Stats (daily aggregated per track) ───────────────────────────────
  migrations.push({
    name: "music_ad_stats.create",
    sql: `CREATE TABLE IF NOT EXISTS music_ad_stats (
      id SERIAL PRIMARY KEY,
      track_id INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      date DATE NOT NULL,
      raw_impressions INTEGER NOT NULL DEFAULT 0,
      valid_impressions INTEGER NOT NULL DEFAULT 0,
      estimated_revenue_usd REAL NOT NULL DEFAULT 0,
      confirmed_revenue_usd REAL NOT NULL DEFAULT 0,
      cpm REAL NOT NULL DEFAULT 1.0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(track_id, date)
    )`,
  });
  migrations.push({ name: "music_ad_stats.date_idx",  sql: "CREATE INDEX IF NOT EXISTS music_ad_stats_date_idx ON music_ad_stats(date)" });
  migrations.push({ name: "music_ad_stats.track_idx", sql: "CREATE INDEX IF NOT EXISTS music_ad_stats_track_idx ON music_ad_stats(track_id)" });

  // ── Music Earnings (confirmed payouts credited to artist wallets) ──────────────
  migrations.push({
    name: "music_earnings.create",
    sql: `CREATE TABLE IF NOT EXISTS music_earnings (
      id SERIAL PRIMARY KEY,
      artist_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      track_id INTEGER REFERENCES music_tracks(id) ON DELETE SET NULL,
      amount_usd REAL NOT NULL,
      impressions_credited INTEGER NOT NULL,
      milestone INTEGER NOT NULL,
      description TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "music_earnings.artist_idx", sql: "CREATE INDEX IF NOT EXISTS music_earnings_artist_idx ON music_earnings(artist_id)" });
  migrations.push({ name: "music_earnings.track_idx",  sql: "CREATE INDEX IF NOT EXISTS music_earnings_track_idx ON music_earnings(track_id)" });
  migrations.push({ name: "music_earnings.date_idx",   sql: "CREATE INDEX IF NOT EXISTS music_earnings_date_idx ON music_earnings(created_at)" });
  migrations.push({ name: "music_earnings.is_paid_out", sql: "ALTER TABLE music_earnings ADD COLUMN IF NOT EXISTS is_paid_out BOOLEAN NOT NULL DEFAULT FALSE" });
  migrations.push({ name: "music_earnings.paid_out_at", sql: "ALTER TABLE music_earnings ADD COLUMN IF NOT EXISTS paid_out_at TIMESTAMPTZ" });


  // ── Clear sample/seed music tracks (one-time, guarded by a flag table) ──────
  migrations.push({
    name: "flexa_migrations_flags.create",
    sql: "CREATE TABLE IF NOT EXISTS flexa_migrations_flags (flag TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  });
  migrations.push({
    name: "music_tracks.clear_samples_v1",
    sql: `DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM flexa_migrations_flags WHERE flag = 'music_tracks.clear_samples_v1') THEN
        DELETE FROM music_tracks;
        INSERT INTO flexa_migrations_flags (flag) VALUES ('music_tracks.clear_samples_v1');
      END IF;
    END $$`,
  });

  // ── Wasabi storage keys ───────────────────────────────────────────────────
  migrations.push({ name: "music_tracks.storage_key",       sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS storage_key TEXT" });
  migrations.push({ name: "music_tracks.cover_storage_key", sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS cover_storage_key TEXT" });

  // ── Music admin dashboard: new columns + tables ───────────────────────────
  migrations.push({ name: "music_tracks.license",           sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS license TEXT" });
  migrations.push({ name: "music_tracks.monetization_type", sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS monetization_type TEXT NOT NULL DEFAULT 'free'" });
  migrations.push({ name: "music_tracks.price_usd",         sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS price_usd NUMERIC(10,2)" });
  migrations.push({ name: "music_tracks.copyright_status",  sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS copyright_status TEXT NOT NULL DEFAULT 'verified'" });
  migrations.push({ name: "music_tracks.download_count",    sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS download_count INTEGER NOT NULL DEFAULT 0" });
  migrations.push({ name: "music_tracks.tags",              sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS tags TEXT" });
  migrations.push({ name: "music_tracks.is_artist_verified",sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS is_artist_verified BOOLEAN NOT NULL DEFAULT FALSE" });
  migrations.push({ name: "music_tracks.lyrics",            sql: "ALTER TABLE music_tracks ADD COLUMN IF NOT EXISTS lyrics TEXT" });
  migrations.push({
    name: "music_playlists.create",
    sql: `CREATE TABLE IF NOT EXISTS music_playlists (
      id           SERIAL PRIMARY KEY,
      title        TEXT NOT NULL,
      description  TEXT,
      cover_url    TEXT,
      is_featured  BOOLEAN NOT NULL DEFAULT FALSE,
      is_trending  BOOLEAN NOT NULL DEFAULT FALSE,
      created_by   INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "music_playlist_tracks.create",
    sql: `CREATE TABLE IF NOT EXISTS music_playlist_tracks (
      id          SERIAL PRIMARY KEY,
      playlist_id INTEGER NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
      track_id    INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      position    INTEGER NOT NULL DEFAULT 0,
      added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(playlist_id, track_id)
    )`,
  });
  migrations.push({ name: "music_playlists.indexes", sql: `
    CREATE INDEX IF NOT EXISTS music_playlists_featured_idx ON music_playlists(is_featured);
    CREATE INDEX IF NOT EXISTS music_playlist_tracks_pl_idx ON music_playlist_tracks(playlist_id);
    CREATE INDEX IF NOT EXISTS music_playlist_tracks_tr_idx ON music_playlist_tracks(track_id)
  `});

  // ── Music Likes ───────────────────────────────────────────────────────────
  migrations.push({
    name: "music_likes.create",
    sql: `CREATE TABLE IF NOT EXISTS music_likes (
      id         SERIAL PRIMARY KEY,
      track_id   INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(track_id, user_id)
    )`,
  });
  migrations.push({ name: "music_likes.track_idx", sql: "CREATE INDEX IF NOT EXISTS music_likes_track_idx ON music_likes(track_id)" });
  migrations.push({ name: "music_likes.user_idx",  sql: "CREATE INDEX IF NOT EXISTS music_likes_user_idx  ON music_likes(user_id)" });
  migrations.push({
    name: "music_likes.unique_track_user",
    sql: `DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'music_likes_track_id_user_id_key'
      ) THEN
        ALTER TABLE music_likes ADD CONSTRAINT music_likes_track_id_user_id_key UNIQUE (track_id, user_id);
      END IF;
    END $$;`,
  });

  // ── Music Comments ────────────────────────────────────────────────────────
  migrations.push({
    name: "music_comments.create",
    sql: `CREATE TABLE IF NOT EXISTS music_comments (
      id         SERIAL PRIMARY KEY,
      track_id   INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content    TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "music_comments.track_idx", sql: "CREATE INDEX IF NOT EXISTS music_comments_track_idx ON music_comments(track_id)" });
  migrations.push({ name: "music_comments.user_idx",  sql: "CREATE INDEX IF NOT EXISTS music_comments_user_idx  ON music_comments(user_id)" });

  // ── Music Purchases ────────────────────────────────────────────────────────
  // Stores one row per (user, track) buy — idempotent via UNIQUE constraint.
  // artist_amount_usd = 80%, platform_fee_usd = 20%.
  migrations.push({
    name: "music_purchases.create",
    sql: `CREATE TABLE IF NOT EXISTS music_purchases (
      id                SERIAL PRIMARY KEY,
      user_id           INTEGER NOT NULL REFERENCES users(id)        ON DELETE CASCADE,
      track_id          INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
      amount_usd        NUMERIC(10,2) NOT NULL,
      artist_amount_usd NUMERIC(10,2) NOT NULL,
      platform_fee_usd  NUMERIC(10,2) NOT NULL,
      stripe_session_id TEXT,
      created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, track_id)
    )`,
  });
  migrations.push({ name: "music_purchases.user_idx",  sql: "CREATE INDEX IF NOT EXISTS music_purchases_user_idx  ON music_purchases(user_id)" });
  migrations.push({ name: "music_purchases.track_idx", sql: "CREATE INDEX IF NOT EXISTS music_purchases_track_idx ON music_purchases(track_id)" });

  // Historical Music earnings repair must not write balances while Music is suspended.
  // Keep the legacy query for separately reviewed future reactivation, after its tables exist.
  if (musicEnabled()) {
    migrations.push({
      name: "music_earnings.backfill_from_purchases",
      sql: `
        INSERT INTO music_earnings
          (artist_id, track_id, amount_usd, impressions_credited, milestone, description, created_at)
        SELECT
          t.artist_user_id,
          mp.track_id,
          mp.artist_amount_usd,
          0,
          'purchase',
          'Vann chante — 80% komisyon (rekiperasyon)',
          mp.created_at
        FROM music_purchases mp
        JOIN music_tracks t ON t.id = mp.track_id
        WHERE t.artist_user_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM music_earnings me
            WHERE me.artist_id  = t.artist_user_id
              AND me.track_id   = mp.track_id
              AND me.milestone  = 'purchase'
              AND ABS(EXTRACT(EPOCH FROM (me.created_at - mp.created_at))) < 600
          )
      `,
    });
  }

  migrations.push({ name: "reviews.is_verified_purchase", sql: "ALTER TABLE reviews ADD COLUMN IF NOT EXISTS is_verified_purchase BOOLEAN NOT NULL DEFAULT FALSE" });
  migrations.push({ name: "deliveries.tracking_number", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS tracking_number TEXT" });
  // Seller pickup schedule — JSON array of {day:0-6, openTime:"HH:MM", closeTime:"HH:MM"}
  migrations.push({ name: "users.pickup_schedule", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS pickup_schedule jsonb" });
  // Store manager — FK to users.id; user with this set is manager for that seller
  migrations.push({ name: "users.managed_seller_id", sql: "ALTER TABLE users ADD COLUMN IF NOT EXISTS managed_seller_id integer REFERENCES users(id)" });
  // Package-ready on transactions (covers direct purchases that have no delivery row)
  migrations.push({ name: "transactions.package_ready", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS package_ready boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "transactions.package_ready_at", sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS package_ready_at timestamptz" });
  migrations.push({ name: "users.managed_seller_id_idx", sql: "CREATE INDEX IF NOT EXISTS users_managed_seller_id_idx ON users(managed_seller_id) WHERE managed_seller_id IS NOT NULL" });
  // Package ready flag on deliveries
  migrations.push({ name: "deliveries.package_ready", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS package_ready boolean NOT NULL DEFAULT false" });
  migrations.push({ name: "deliveries.package_ready_at", sql: "ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS package_ready_at timestamptz" });

  // Referral purchase commission table
  migrations.push({
    name: "promo_purchase_commissions.create",
    sql: `CREATE TABLE IF NOT EXISTS promo_purchase_commissions (
      id SERIAL PRIMARY KEY,
      referrer_user_id INTEGER NOT NULL,
      buyer_user_id INTEGER NOT NULL,
      transaction_id INTEGER,
      purchase_amount REAL NOT NULL,
      commission_amount REAL NOT NULL DEFAULT 0.40,
      cycle_month TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({ name: "promo_purchase_commissions.referrer_idx", sql: "CREATE INDEX IF NOT EXISTS ppc_referrer_idx ON promo_purchase_commissions(referrer_user_id, cycle_month, status)" });

  // ── Flexa AI usage ledger (quotas / cost visibility; no secrets stored) ─────
  migrations.push({
    name: "flexa_ai_usage.create",
    sql: `CREATE TABLE IF NOT EXISTS flexa_ai_usage (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      capability TEXT NOT NULL,
      day DATE NOT NULL DEFAULT (CURRENT_DATE),
      model TEXT NOT NULL,
      provider TEXT NOT NULL,
      input_chars INTEGER NOT NULL DEFAULT 0,
      output_chars INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "flexa_ai_usage.user_day_cap_idx",
    sql: "CREATE INDEX IF NOT EXISTS flexa_ai_usage_user_day_idx ON flexa_ai_usage(user_id, capability, day)",
  });
  migrations.push({
    name: "flexabot_audit.v1",
    sql: `CREATE TABLE IF NOT EXISTS flexabot_audit (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      intent TEXT,
      lang TEXT,
      ok BOOLEAN NOT NULL DEFAULT FALSE,
      provider TEXT,
      model TEXT,
      input_chars INTEGER NOT NULL DEFAULT 0,
      output_chars INTEGER NOT NULL DEFAULT 0,
      deep_links TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "flexabot_audit.idx_user",
    sql: "CREATE INDEX IF NOT EXISTS flexabot_audit_user_idx ON flexabot_audit(user_id, created_at DESC)",
  });

  // ── Product eligibility / lifecycle (additive; preserves status + moderation) ─
  migrations.push({ name: "listings.eligibility_class", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS eligibility_class TEXT NOT NULL DEFAULT 'allowed'" });
  migrations.push({ name: "listings.lifecycle_status", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS lifecycle_status TEXT NOT NULL DEFAULT 'published'" });
  migrations.push({ name: "listings.rejection_code", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS rejection_code TEXT" });
  migrations.push({ name: "listings.appeal_status", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS appeal_status TEXT" });
  migrations.push({ name: "listings.appeal_note", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS appeal_note TEXT" });
  migrations.push({ name: "listings.appeal_at", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS appeal_at TIMESTAMPTZ" });
  migrations.push({ name: "listings.appeal_resolved_at", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS appeal_resolved_at TIMESTAMPTZ" });
  migrations.push({ name: "listings.appeal_resolved_by", sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS appeal_resolved_by INTEGER" });
  migrations.push({
    name: "listings.eligibility_lifecycle_backfill_v1",
    sql: `UPDATE listings SET
      eligibility_class = CASE
        WHEN moderation_status = 'rejected' THEN 'prohibited'
        WHEN moderation_status = 'pending' THEN 'requires_review'
        ELSE 'allowed'
      END,
      lifecycle_status = CASE
        WHEN lifecycle_status = 'draft' AND status = 'hidden' AND moderation_status = 'approved' THEN 'draft'
        WHEN status = 'sold' THEN 'sold'
        WHEN moderation_status = 'rejected' THEN 'rejected'
        WHEN moderation_status = 'pending' THEN 'pending_review'
        WHEN status = 'available' AND moderation_status = 'approved' THEN 'published'
        WHEN status = 'removed' THEN 'archived'
        ELSE 'published'
      END
      WHERE eligibility_class = 'allowed' OR lifecycle_status = 'published'`,
  });
  migrations.push({
    name: "listings.lifecycle_status_idx",
    sql: "CREATE INDEX IF NOT EXISTS listings_lifecycle_status_idx ON listings(lifecycle_status)",
  });
  migrations.push({
    name: "listings.eligibility_class_idx",
    sql: "CREATE INDEX IF NOT EXISTS listings_eligibility_class_idx ON listings(eligibility_class)",
  });
  migrations.push({
    name: "listings.publish_idempotency_key",
    sql: "ALTER TABLE listings ADD COLUMN IF NOT EXISTS publish_idempotency_key TEXT",
  });
  migrations.push({
    name: "listings.seller_publish_idempotency_uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS listings_seller_publish_idempotency_uidx
      ON listings(seller_id, publish_idempotency_key)
      WHERE publish_idempotency_key IS NOT NULL`,
  });

  // ── Seed extra Haitian test users with phone numbers ────────────────────────
  // These accounts let super-admins see a realistic SMS-broadcast recipient list
  // without needing real buyers. Emails & phones are fake; password is a bcrypt
  // hash of "TestPass123" (cost 10) — never used in production.
  migrations.push({
    name: "seed.haiti_test_phone_users_v1",
    sql: `
      INSERT INTO users (email, name, phone, is_phone_verified, country, password_hash, role, created_at)
      VALUES
        ('marie.jean@test.flexa',    'Marie Jean',    '+50944100001', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW()),
        ('pierre.louis@test.flexa',  'Pierre Louis',  '+50944100002', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW()),
        ('roseline.paul@test.flexa', 'Roseline Paul', '+50944100003', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW()),
        ('johny.valcin@test.flexa',  'Johny Valcin',  '+50944100004', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW()),
        ('claudette.joseph@test.flexa', 'Claudette Joseph', '+50944100005', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW()),
        ('wilner.etienne@test.flexa','Wilner Etienne', '+50944100006', TRUE, 'HT', '$2b$10$Kd1YtVMKIa/CdEd7JwLXEOvVH9YLmA6T2yrC.JeSqKw5CbfGLNvNy', 'buyer', NOW())
      ON CONFLICT (email) DO NOTHING
    `,
  });

  // Follow subscriptions must be unique so concurrent taps cannot inflate
  // follower counters or fan out duplicate product notifications.
  migrations.push({
    name: "follows.dedupe_existing_rows",
    sql: `DELETE FROM follows older
      USING follows newer
      WHERE older.follower_id = newer.follower_id
        AND older.following_id = newer.following_id
        AND older.id > newer.id`,
  });
  migrations.push({
    name: "follows.follower_following_unique",
    sql: "CREATE UNIQUE INDEX IF NOT EXISTS follows_follower_following_uidx ON follows(follower_id, following_id)",
  });
  migrations.push({
    name: "notifications.new_listing_dedupe",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS notifications_new_listing_dedupe_idx
      ON notifications(user_id, type, listing_id)
      WHERE type = 'new_listing'`,
  });
  // Provider-neutral shipment snapshots and immutable carrier events.  Keep
  // this separate from transactions so local FM-driver delivery remains
  // independent of carrier tracking.
  migrations.push({
    name: "shipments.create",
    sql: `CREATE TABLE IF NOT EXISTS shipments (
      tracking_id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      seller_id INTEGER NOT NULL REFERENCES users(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      provider TEXT NOT NULL DEFAULT 'aftership',
      provider_tracking_id TEXT,
      carrier TEXT NOT NULL,
      tracking_number TEXT NOT NULL,
      tracking_status TEXT NOT NULL DEFAULT 'label_created',
      origin_country TEXT,
      destination_country TEXT,
      origin_postal_code TEXT,
      destination_postal_code TEXT,
      estimated_delivery TIMESTAMPTZ,
      last_location TEXT,
      last_update TIMESTAMPTZ,
      last_event_timestamp TIMESTAMPTZ,
      next_poll_at TIMESTAMPTZ,
      raw_snapshot JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "shipments.indexes",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS shipments_provider_tracking_uidx
      ON shipments(provider, tracking_number);
      CREATE INDEX IF NOT EXISTS shipments_order_idx ON shipments(order_id);
      CREATE INDEX IF NOT EXISTS shipments_buyer_idx ON shipments(buyer_id);
      CREATE INDEX IF NOT EXISTS shipments_seller_idx ON shipments(seller_id);`,
  });
  migrations.push({
    name: "shipments.next_poll_at",
    sql: "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS next_poll_at TIMESTAMPTZ",
  });
  migrations.push({
    name: "shipments.dedupe_order_rows",
    sql: `DELETE FROM shipments older
      USING shipments newer
      WHERE older.order_id = newer.order_id
        AND older.tracking_id > newer.tracking_id`,
  });
  migrations.push({
    name: "shipments.order_unique",
    sql: "CREATE UNIQUE INDEX IF NOT EXISTS shipments_order_uidx ON shipments(order_id)",
  });
  migrations.push({
    name: "shipments.poll_due_idx",
    sql: "CREATE INDEX IF NOT EXISTS shipments_poll_due_idx ON shipments(next_poll_at, created_at)",
  });
  migrations.push({
    name: "shipment_events.create",
    sql: `CREATE TABLE IF NOT EXISTS shipment_events (
      id SERIAL PRIMARY KEY,
      shipment_id INTEGER NOT NULL REFERENCES shipments(tracking_id) ON DELETE CASCADE,
      event_status TEXT NOT NULL,
      event_description TEXT,
      location TEXT,
      event_timestamp TIMESTAMPTZ NOT NULL,
      carrier_event_id TEXT,
      raw_event JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "shipment_events.indexes",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS shipment_events_carrier_event_uidx
      ON shipment_events(shipment_id, carrier_event_id);
      CREATE INDEX IF NOT EXISTS shipment_events_shipment_time_idx
      ON shipment_events(shipment_id, event_timestamp);`,
  });
  migrations.push({
    name: "notifications.reference_id",
    sql: "ALTER TABLE notifications ADD COLUMN IF NOT EXISTS reference_id INTEGER",
  });
  migrations.push({
    name: "notifications.shipment_dedupe",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS notifications_shipment_dedupe_idx
      ON notifications(user_id, type, reference_id)
      WHERE type LIKE 'shipment_%' AND reference_id IS NOT NULL`,
  });
  migrations.push({
    name: "seller_transfer_recoveries.create",
    sql: `CREATE TABLE IF NOT EXISTS seller_transfer_recoveries (
      recovery_key TEXT PRIMARY KEY,
      transaction_id INTEGER NOT NULL REFERENCES transactions(id),
      seller_id INTEGER NOT NULL REFERENCES users(id),
      transfer_id TEXT NOT NULL, account_id TEXT NOT NULL,
      original_cents INTEGER NOT NULL, target_cents INTEGER NOT NULL,
      amount_cents INTEGER NOT NULL, recovered_cents INTEGER NOT NULL DEFAULT 0,
      debt_cents INTEGER NOT NULL DEFAULT 0, reversal_id TEXT UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending', sources JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), completed_at TIMESTAMPTZ
    );
    ALTER TABLE seller_transfer_recoveries
      ADD COLUMN IF NOT EXISTS insufficient_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS debt_recorded_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS retry_at TIMESTAMPTZ;
    CREATE UNIQUE INDEX IF NOT EXISTS seller_recovery_target_idx ON seller_transfer_recoveries(transfer_id, target_cents);
    CREATE INDEX IF NOT EXISTS seller_recovery_order_idx ON seller_transfer_recoveries(transaction_id);`,
  });
  migrations.push({
    name: "settlement_recovery_reservations.create",
    sql: `CREATE TABLE IF NOT EXISTS settlement_recovery_reservations (
      id SERIAL PRIMARY KEY,
      transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      reference_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      reason TEXT NOT NULL,
      payload JSONB,
      created_by_user_id INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ
    )`,
  });
  migrations.push({
    name: "settlement_recovery_reservations.indexes",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS settlement_recovery_reservation_uidx
      ON settlement_recovery_reservations(transaction_id, kind, reference_id);
      CREATE INDEX IF NOT EXISTS settlement_recovery_pending_idx
      ON settlement_recovery_reservations(status, created_at);`,
  });

  migrations.push({
    name: "transactions.seller_reporting_indexes",
    // Index-only migration: no financial data rewrites or new ledger.
    sql: `CREATE INDEX IF NOT EXISTS transactions_seller_report_month_idx
      ON transactions (seller_user_id, created_at, id) WHERE type = 'purchase';
      CREATE INDEX IF NOT EXISTS transactions_listing_report_month_idx
      ON transactions (listing_id, created_at, id) WHERE type = 'purchase' AND seller_user_id IS NULL;
      CREATE INDEX IF NOT EXISTS listings_seller_report_idx ON listings (seller_id, id);`,
  });

  migrations.push({
    name: "transactions.operational_perf_indexes",
    // Index-only: buyer history, escrow auto-release scan, Stripe session lookup.
    // Does not alter financial rows or settlement semantics.
    sql: `CREATE INDEX IF NOT EXISTS transactions_user_id_created_at_idx
      ON transactions (user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS transactions_auto_release_due_idx
      ON transactions (auto_release_at)
      WHERE type = 'purchase' AND payment_status = 'completed'
        AND escrow_released = false AND auto_release_at IS NOT NULL;
      CREATE INDEX IF NOT EXISTS transactions_stripe_checkout_session_idx
      ON transactions (stripe_checkout_session_id)
      WHERE stripe_checkout_session_id IS NOT NULL;`,
  });

  // ── Site visit analytics (admin dashboard: day / month / year / all-time) ──
  migrations.push({
    name: "site_daily_visits.create",
    sql: `CREATE TABLE IF NOT EXISTS site_daily_visits (
      date TEXT PRIMARY KEY,
      visit_count INTEGER NOT NULL DEFAULT 0
    )`,
  });
  migrations.push({
    name: "site_visit_dedupe.create",
    sql: `CREATE TABLE IF NOT EXISTS site_visit_dedupe (
      visitor_key TEXT NOT NULL,
      date TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (visitor_key, date)
    )`,
  });
  migrations.push({
    name: "site_visit_dedupe.date_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_visit_dedupe_date_idx ON site_visit_dedupe(date)`,
  });

  let applied = 0;
  let failed = 0;

  migrations.push(...CARD_CANCELLATION_MIGRATIONS);

  // ── Smart Support platform extensions ──
  migrations.push({
    name: "support_threads.ticket_ref",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS ticket_ref text`,
  });
  migrations.push({
    name: "support_threads.ticket_ref_uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS support_threads_ticket_ref_uidx ON support_threads(ticket_ref) WHERE ticket_ref IS NOT NULL`,
  });
  migrations.push({
    name: "support_threads.category",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'other'`,
  });
  migrations.push({
    name: "support_threads.estimated_response_minutes",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS estimated_response_minutes integer`,
  });
  migrations.push({
    name: "support_threads.estimated_response_label",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS estimated_response_label text`,
  });
  migrations.push({
    name: "support_threads.related_order_id",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS related_order_id integer`,
  });
  migrations.push({
    name: "support_threads.ai_summary",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS ai_summary text`,
  });
  migrations.push({
    name: "support_threads.feedback",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS feedback text`,
  });
  migrations.push({
    name: "support_threads.customer_report",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS customer_report text`,
  });
  migrations.push({
    name: "support_threads.confirmation_email_sent_at",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS confirmation_email_sent_at timestamptz`,
  });
  migrations.push({
    name: "support_threads.confirmation_message_sent_at",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS confirmation_message_sent_at timestamptz`,
  });
  migrations.push({
    name: "support_threads.first_admin_reply_at",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS first_admin_reply_at timestamptz`,
  });
  migrations.push({
    name: "support_messages.message_type",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text'`,
  });
  migrations.push({
    name: "support_messages.media_url",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_url text`,
  });
  migrations.push({
    name: "support_messages.media_name",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_name text`,
  });
  migrations.push({
    name: "support_messages.media_mime",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_mime text`,
  });
  migrations.push({
    name: "support_messages.media_size",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS media_size integer`,
  });
  migrations.push({
    name: "support_knowledge.table",
    sql: `CREATE TABLE IF NOT EXISTS support_knowledge (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      topics TEXT NOT NULL DEFAULT '',
      deep_link TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      is_published BOOLEAN NOT NULL DEFAULT true,
      updated_by_id INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "support_knowledge.slug_uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS support_knowledge_slug_uidx ON support_knowledge(slug)`,
  });
  migrations.push({
    name: "support_notification_log.table",
    sql: `CREATE TABLE IF NOT EXISTS support_notification_log (
      id SERIAL PRIMARY KEY,
      thread_id INTEGER NOT NULL REFERENCES support_threads(id),
      channel TEXT NOT NULL,
      event_key TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "support_notification_log.uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS support_notif_log_uidx ON support_notification_log(thread_id, channel, event_key)`,
  });
  migrations.push({
    name: "support_threads.backfill_ticket_ref",
    sql: `UPDATE support_threads
      SET ticket_ref = 'FM-' || EXTRACT(YEAR FROM created_at)::int || '-' || LPAD(id::text, 6, '0')
      WHERE ticket_ref IS NULL`,
  });



  // ── Live support: priority, CSAT rating, internal notes, idempotent sends ──
  migrations.push({
    name: "support_threads.priority",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal'`,
  });
  migrations.push({
    name: "support_threads.rating",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS rating integer`,
  });
  migrations.push({
    name: "support_threads.rated_at",
    sql: `ALTER TABLE support_threads ADD COLUMN IF NOT EXISTS rated_at timestamptz`,
  });
  migrations.push({
    name: "support_messages.is_internal",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS is_internal boolean NOT NULL DEFAULT false`,
  });
  migrations.push({
    name: "support_messages.client_message_id",
    sql: `ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS client_message_id text`,
  });
  migrations.push({
    name: "support_messages.client_message_id_uniq",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS support_messages_client_msg_uidx
      ON support_messages (thread_id, sender_id, client_message_id)
      WHERE client_message_id IS NOT NULL`,
  });

  // ── Marketplace chat: idempotent sends + reply-to ──
  migrations.push({
    name: "messages.client_message_id",
    sql: `ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_message_id text`,
  });
  migrations.push({
    name: "messages.reply_to_message_id",
    sql: `ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_message_id integer`,
  });
  migrations.push({
    name: "messages.client_message_id_uniq",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS messages_client_msg_uidx
      ON messages (conversation_id, sender_id, client_message_id)
      WHERE client_message_id IS NOT NULL`,
  });

  // Preserve historical rows and hidden video ads. Enforce new active writes.
  migrations.push({
    name: "listings.available_photo_required",
    sql: `DO $photo$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint
          WHERE conrelid = 'listings'::regclass AND conname = 'listings_available_photo_required') THEN
          ALTER TABLE listings ADD CONSTRAINT listings_available_photo_required
          CHECK (status <> 'available' OR (
            images IS NOT NULL AND cardinality(images) BETWEEN 1 AND 5
            AND coalesce(array_to_string(images, ''), '') ~ '[^[:space:]]'
          )) NOT VALID;
        END IF;
      END
    $photo$;`,
  });

  // ── Booster Pro: image ads, analytics counters, drafts, saved audiences ──
  migrations.push({
    name: "listings.boost_image_url",
    sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_image_url text`,
  });
  migrations.push({
    name: "listings.boost_ad_format",
    sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS boost_ad_format text`,
  });
  migrations.push({
    name: "boosts.skips",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS skips integer NOT NULL DEFAULT 0`,
  });
  migrations.push({
    name: "boosts.video_views",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS video_views integer NOT NULL DEFAULT 0`,
  });
  migrations.push({
    name: "boosts.campaign_status",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS campaign_status text NOT NULL DEFAULT 'pending'`,
  });
  migrations.push({
    name: "boosts.ad_format",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS ad_format text DEFAULT 'video'`,
  });
  migrations.push({
    name: "boosts.ad_title",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS ad_title text`,
  });
  migrations.push({
    name: "boosts.ad_description",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS ad_description text`,
  });
  migrations.push({
    name: "boosts.starts_at",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS starts_at timestamptz`,
  });
  migrations.push({
    name: "boosts.video_url",
    sql: `ALTER TABLE boosts ADD COLUMN IF NOT EXISTS video_url text`,
  });
  migrations.push({
    name: "boost_saved_audiences",
    sql: `
      CREATE TABLE IF NOT EXISTS boost_saved_audiences (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name text NOT NULL,
        audience_type text NOT NULL DEFAULT 'custom',
        country text NOT NULL,
        state text,
        cities text[],
        neighborhood text,
        radius_km integer,
        age_min integer DEFAULT 18,
        age_max integer DEFAULT 65,
        gender text DEFAULT 'all',
        objective text DEFAULT 'auto',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS boost_saved_audiences_user_id_idx ON boost_saved_audiences(user_id)
    `,
  });
  migrations.push({
    name: "boosts.campaign_status_backfill_paid",
    sql: `UPDATE boosts SET campaign_status = 'active' WHERE payment_status = 'paid' AND (campaign_status IS NULL OR campaign_status = 'pending') AND expires_at > now()`,
  });

  // Video-only boost listings stay drafts until a campaign is actually paid.
  migrations.push({
    name: "listings.boost_draft_lifecycle_repair",
    sql: `
      UPDATE listings l SET lifecycle_status = 'published'
      WHERE l.status = 'hidden' AND l.price = 0 AND l.moderation_status = 'approved'
        AND l.lifecycle_status = 'draft'
        AND EXISTS (SELECT 1 FROM boosts b WHERE b.listing_id = l.id AND b.payment_status IN ('paid', 'cancelled'));
      UPDATE listings l SET lifecycle_status = 'draft'
      WHERE l.status = 'hidden' AND l.price = 0 AND l.moderation_status = 'approved'
        AND l.lifecycle_status = 'published' AND COALESCE(l.is_boosted, false) = false
        AND l.boost_start_at IS NULL
        AND EXISTS (SELECT 1 FROM boosts b WHERE b.listing_id = l.id)
        AND NOT EXISTS (SELECT 1 FROM boosts b WHERE b.listing_id = l.id AND b.payment_status NOT IN ('draft', 'sandbox'));
    `,
  });

  // ── Boost Analytics: granular events + daily impressions table ──
  migrations.push({
    name: "boost_daily_impressions.create",
    sql: `
      CREATE TABLE IF NOT EXISTS boost_daily_impressions (
        id serial PRIMARY KEY,
        boost_id integer NOT NULL REFERENCES boosts(id) ON DELETE CASCADE,
        date text NOT NULL,
        impression_count integer NOT NULL DEFAULT 0
      );
      CREATE UNIQUE INDEX IF NOT EXISTS bdi_boost_date_uniq ON boost_daily_impressions(boost_id, date);
      CREATE INDEX IF NOT EXISTS bdi_boost_idx ON boost_daily_impressions(boost_id)
    `,
  });
  migrations.push({
    name: "boost_analytics_events.create",
    sql: `
      CREATE TABLE IF NOT EXISTS boost_analytics_events (
        id serial PRIMARY KEY,
        boost_id integer NOT NULL REFERENCES boosts(id) ON DELETE CASCADE,
        listing_id integer NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        event_type text NOT NULL,
        source text NOT NULL DEFAULT 'other',
        viewer_key text,
        viewer_user_id integer REFERENCES users(id) ON DELETE SET NULL,
        country text,
        region text,
        device text,
        progress_marker integer,
        watch_ms integer,
        amount_usd real,
        search_query text,
        dedupe_key text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS bae_boost_type_idx ON boost_analytics_events(boost_id, event_type);
      CREATE INDEX IF NOT EXISTS bae_boost_time_idx ON boost_analytics_events(boost_id, created_at);
      CREATE INDEX IF NOT EXISTS bae_listing_time_idx ON boost_analytics_events(listing_id, created_at);
      CREATE INDEX IF NOT EXISTS bae_source_idx ON boost_analytics_events(source);
      CREATE UNIQUE INDEX IF NOT EXISTS bae_dedupe_uniq ON boost_analytics_events(dedupe_key) WHERE dedupe_key IS NOT NULL
    `,
  });

  // Promotional video Favorites / Save (separate from listing likes/`favorites`)
  migrations.push({
    name: "promo_video_saves.create",
    sql: `
      CREATE TABLE IF NOT EXISTS promo_video_saves (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        listing_id integer NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS promo_video_saves_user_listing_uniq
        ON promo_video_saves(user_id, listing_id);
      CREATE INDEX IF NOT EXISTS promo_video_saves_user_id_idx
        ON promo_video_saves(user_id);
      CREATE INDEX IF NOT EXISTS promo_video_saves_listing_id_idx
        ON promo_video_saves(listing_id)
    `,
  });

  // Saved delivery / ship-from addresses (server-backed; order shipping_* stay snapshots)
  migrations.push({
    name: "user_addresses.create",
    sql: `
      CREATE TABLE IF NOT EXISTS user_addresses (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind text NOT NULL DEFAULT 'delivery',
        label text NOT NULL DEFAULT 'Home',
        full_name text NOT NULL,
        phone text NOT NULL,
        email text,
        street text NOT NULL,
        apartment text,
        city text NOT NULL,
        region text NOT NULL,
        postal_code text,
        country text NOT NULL,
        is_default boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS user_addresses_user_id_idx ON user_addresses(user_id);
      CREATE INDEX IF NOT EXISTS user_addresses_user_kind_idx ON user_addresses(user_id, kind);
      CREATE UNIQUE INDEX IF NOT EXISTS user_addresses_default_uniq
        ON user_addresses(user_id, kind) WHERE is_default = true
    `,
  });
  migrations.push({
    name: "transactions.shipping_country",
    sql: "ALTER TABLE transactions ADD COLUMN IF NOT EXISTS shipping_country text",
  });

  // ── Privacy-conscious visitor sessions + page views (Control Center) ──
  migrations.push({
    name: "site_sessions.create",
    sql: `CREATE TABLE IF NOT EXISTS site_sessions (
      session_id TEXT PRIMARY KEY,
      visitor_key TEXT NOT NULL,
      user_id INTEGER,
      is_registered BOOLEAN NOT NULL DEFAULT FALSE,
      country TEXT,
      device TEXT,
      traffic_source TEXT,
      landing_path TEXT,
      page_views INTEGER NOT NULL DEFAULT 1,
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      date TEXT NOT NULL
    )`,
  });
  migrations.push({
    name: "site_sessions.visitor_date_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_sessions_visitor_date_idx ON site_sessions(visitor_key, date)`,
  });
  migrations.push({
    name: "site_sessions.last_seen_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_sessions_last_seen_idx ON site_sessions(last_seen_at)`,
  });
  migrations.push({
    name: "site_sessions.date_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_sessions_date_idx ON site_sessions(date)`,
  });
  migrations.push({
    name: "site_page_views.create",
    sql: `CREATE TABLE IF NOT EXISTS site_page_views (
      id BIGSERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      visitor_key TEXT NOT NULL,
      path TEXT NOT NULL,
      is_product BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      date TEXT NOT NULL
    )`,
  });
  migrations.push({
    name: "site_page_views.date_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_page_views_date_idx ON site_page_views(date)`,
  });
  migrations.push({
    name: "site_page_views.session_idx",
    sql: `CREATE INDEX IF NOT EXISTS site_page_views_session_idx ON site_page_views(session_id)`,
  });
  migrations.push({
    name: "site_visit_dedupe.meta_cols",
    sql: `ALTER TABLE site_visit_dedupe
      ADD COLUMN IF NOT EXISTS country TEXT,
      ADD COLUMN IF NOT EXISTS device TEXT,
      ADD COLUMN IF NOT EXISTS is_registered BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS traffic_source TEXT`,
  });
  migrations.push({
    name: "site_daily_visits.extra_counters",
    sql: `ALTER TABLE site_daily_visits
      ADD COLUMN IF NOT EXISTS session_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS page_view_count INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS guest_visitors INTEGER NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS registered_visitors INTEGER NOT NULL DEFAULT 0`,
  });
  migrations.push({
    name: "users.username",
    sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS username text`,
  });
  migrations.push({
    name: "users.username_unique",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique_idx ON users (lower(username)) WHERE username IS NOT NULL`,
  });
  migrations.push({
    name: "users.video_bio",
    sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS video_bio text`,
  });
  migrations.push({
    name: "users.video_liked_public",
    sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS video_liked_public boolean NOT NULL DEFAULT false`,
  });
  migrations.push({
    name: "listings.video_pinned_at",
    sql: `ALTER TABLE listings ADD COLUMN IF NOT EXISTS video_pinned_at timestamptz`,
  });

  // ── Automatic photo/video moderation reviews ───────────────────────────────
  migrations.push({
    name: "media_reviews.create",
    sql: `CREATE TABLE IF NOT EXISTS media_reviews (
      id serial PRIMARY KEY,
      owner_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      scope text NOT NULL,
      entity_id integer,
      asset_url text NOT NULL,
      content_sha256 text,
      media_type text NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      progress_step integer NOT NULL DEFAULT 1,
      progress_label text NOT NULL DEFAULT 'analysis',
      violation_category text,
      formal_reason text,
      confidence real,
      evidence_timestamp_sec real,
      evidence_image_url text,
      evidence_blurred boolean NOT NULL DEFAULT true,
      analysis_json jsonb,
      analysis_attempts integer NOT NULL DEFAULT 0,
      last_error text,
      delay_notified_at timestamptz,
      analyzed_at timestamptz,
      decided_at timestamptz,
      decided_by text,
      appeal_status text NOT NULL DEFAULT 'none',
      appeal_note text,
      appeal_at timestamptz,
      appeal_analysis_json jsonb,
      appeal_decided_at timestamptz,
      appeal_decided_by_id integer REFERENCES users(id),
      appeal_finalized_by_moderator boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
  });
  migrations.push({
    name: "media_reviews.owner_idx",
    sql: `CREATE INDEX IF NOT EXISTS media_reviews_owner_idx ON media_reviews(owner_id)`,
  });
  migrations.push({
    name: "media_reviews.status_idx",
    sql: `CREATE INDEX IF NOT EXISTS media_reviews_status_idx ON media_reviews(status)`,
  });
  migrations.push({
    name: "media_reviews.scope_entity_idx",
    sql: `CREATE INDEX IF NOT EXISTS media_reviews_scope_entity_idx ON media_reviews(scope, entity_id)`,
  });
  migrations.push({
    name: "media_reviews.owner_asset_unique",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS media_reviews_owner_asset_idx ON media_reviews(owner_id, asset_url)`,
  });
  migrations.push({
    name: "media_reviews.appeal_status_idx",
    sql: `CREATE INDEX IF NOT EXISTS media_reviews_appeal_status_idx ON media_reviews(appeal_status)`,
  });

  migrations.push({
    name: "wholesale_seller_settings.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_seller_settings (
      seller_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      company TEXT NOT NULL,
      chat_auto BOOLEAN NOT NULL,
      show_stock BOOLEAN NOT NULL
    )`,
  });
  migrations.push({
    name: "wholesale_products.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_products (
      id SERIAL PRIMARY KEY,
      seller_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      unit_price REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      images TEXT[] NOT NULL DEFAULT '{}',
      category TEXT,
      country TEXT,
      city TEXT,
      warehouse_name TEXT,
      warehouse_city TEXT,
      min_order_qty INTEGER NOT NULL DEFAULT 1,
      wholesale_unit_type TEXT NOT NULL DEFAULT 'unit',
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      sku TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      contact_only BOOLEAN NOT NULL DEFAULT TRUE,
      offers_local_delivery BOOLEAN NOT NULL DEFAULT FALSE,
      offers_warehouse_pickup BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_products.seller_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_products_seller_idx ON wholesale_products(seller_id)`,
  });
  migrations.push({
    name: "wholesale_products.status_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_products_status_idx ON wholesale_products(status)`,
  });
  migrations.push({
    name: "wholesale_products.country_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_products_country_idx ON wholesale_products(country)`,
  });
  migrations.push({
    name: "wholesale_price_tiers.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_price_tiers (
      id SERIAL PRIMARY KEY,
      product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
      min_quantity INTEGER NOT NULL,
      max_quantity INTEGER,
      unit_price REAL NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_price_tiers.product_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_price_tiers_product_idx ON wholesale_price_tiers(product_id)`,
  });

  migrations.push({
    name: "wholesale_warehouses.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_warehouses (
      id SERIAL PRIMARY KEY,
      seller_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      country TEXT NOT NULL,
      region TEXT,
      city TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      latitude REAL,
      longitude REAL,
      verification_status TEXT NOT NULL DEFAULT 'pending',
      verified_at TIMESTAMPTZ,
      verified_by INTEGER REFERENCES users(id),
      rejection_reason TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_warehouses.seller_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_warehouses_seller_idx ON wholesale_warehouses(seller_id)`,
  });
  migrations.push({
    name: "wholesale_warehouses.country_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_warehouses_country_idx ON wholesale_warehouses(country)`,
  });
  migrations.push({
    name: "wholesale_warehouses.status_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_warehouses_status_idx ON wholesale_warehouses(verification_status)`,
  });
  migrations.push({
    name: "wholesale_products.warehouse_id",
    sql: `ALTER TABLE wholesale_products ADD COLUMN IF NOT EXISTS warehouse_id INTEGER REFERENCES wholesale_warehouses(id)`,
  });
  migrations.push({
    name: "wholesale_products.warehouse_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_products_warehouse_idx ON wholesale_products(warehouse_id)`,
  });
  migrations.push({
    name: "wholesale_inventory.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_inventory (
      id SERIAL PRIMARY KEY,
      warehouse_id INTEGER NOT NULL REFERENCES wholesale_warehouses(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
      stock_quantity INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_inventory.warehouse_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_inventory_warehouse_idx ON wholesale_inventory(warehouse_id)`,
  });
  migrations.push({
    name: "wholesale_inventory.product_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_inventory_product_idx ON wholesale_inventory(product_id)`,
  });
  migrations.push({
    name: "wholesale_inventory.warehouse_product_uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS wholesale_inventory_warehouse_product_uidx ON wholesale_inventory(warehouse_id, product_id)`,
  });
  migrations.push({
    name: "wholesale_favorites.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_favorites (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_favorites.user_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_favorites_user_idx ON wholesale_favorites(user_id)`,
  });
  migrations.push({
    name: "wholesale_favorites.user_product_uidx",
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS wholesale_favorites_user_product_uidx ON wholesale_favorites(user_id, product_id)`,
  });
  migrations.push({
    name: "wholesale_inquiries.create",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_inquiries (
      id SERIAL PRIMARY KEY,
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      seller_id INTEGER NOT NULL REFERENCES users(id),
      product_id INTEGER REFERENCES wholesale_products(id) ON DELETE SET NULL,
      qty INTEGER NOT NULL DEFAULT 1,
      message TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      conversation_id INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "wholesale_inquiries.buyer_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_inquiries_buyer_idx ON wholesale_inquiries(buyer_id)`,
  });
  migrations.push({
    name: "wholesale_inquiries.seller_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_inquiries_seller_idx ON wholesale_inquiries(seller_id)`,
  });
  migrations.push({
    name: "wholesale_inquiries.status_idx",
    sql: `CREATE INDEX IF NOT EXISTS wholesale_inquiries_status_idx ON wholesale_inquiries(status)`,
  });

  // ── Flexa Restaurant module ───────────────────────────────────────────────
  migrations.push({
    name: "restaurants.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurants (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      business_type TEXT NOT NULL DEFAULT 'traditional',
      name TEXT NOT NULL,
      slug TEXT,
      description TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      cover_url TEXT,
      cuisine_tags TEXT[] NOT NULL DEFAULT '{}',
      phone TEXT,
      whatsapp TEXT,
      country TEXT NOT NULL,
      region TEXT,
      city TEXT NOT NULL,
      street_address TEXT NOT NULL DEFAULT '',
      postal_code TEXT,
      latitude REAL,
      longitude REAL,
      timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
      private_residential_address TEXT,
      public_pickup_address TEXT,
      show_public_address BOOLEAN NOT NULL DEFAULT TRUE,
      permits_note TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      identity_status TEXT NOT NULL DEFAULT 'unverified',
      identity_rejection_reason TEXT,
      food_safety_completed BOOLEAN NOT NULL DEFAULT FALSE,
      food_safety_article_version TEXT,
      food_safety_quiz_score INTEGER,
      food_safety_completed_at TIMESTAMPTZ,
      terms_accepted_at TIMESTAMPTZ,
      subscription_plan TEXT NOT NULL DEFAULT 'free',
      subscription_enforced BOOLEAN NOT NULL DEFAULT FALSE,
      accepts_reservations BOOLEAN NOT NULL DEFAULT TRUE,
      accepts_next_day_reservations BOOLEAN NOT NULL DEFAULT TRUE,
      reservation_deadline_hours INTEGER NOT NULL DEFAULT 12,
      vacation_mode BOOLEAN NOT NULL DEFAULT FALSE,
      temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      profile_views INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ,
      suspended_at TIMESTAMPTZ,
      suspension_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurants.indexes",
    sql: `CREATE INDEX IF NOT EXISTS restaurants_owner_idx ON restaurants(owner_id);
CREATE INDEX IF NOT EXISTS restaurants_country_idx ON restaurants(country);
CREATE INDEX IF NOT EXISTS restaurants_status_idx ON restaurants(status);
CREATE INDEX IF NOT EXISTS restaurants_city_idx ON restaurants(city);
CREATE INDEX IF NOT EXISTS restaurants_identity_idx ON restaurants(identity_status)`,
  });
  migrations.push({
    name: "restaurant_identity_verifications.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_identity_verifications (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      legal_name TEXT NOT NULL,
      country_of_residence TEXT NOT NULL,
      document_issuing_country TEXT NOT NULL,
      document_type TEXT NOT NULL,
      document_front_key TEXT NOT NULL,
      document_back_key TEXT,
      selfie_key TEXT NOT NULL,
      privacy_notice_accepted_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      rejection_reason TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      reused_market_kyc BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_opening_hours.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_opening_hours (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      weekday INTEGER NOT NULL,
      is_closed BOOLEAN NOT NULL DEFAULT FALSE,
      open_time TEXT,
      close_time TEXT,
      overnight BOOLEAN NOT NULL DEFAULT FALSE,
      UNIQUE (restaurant_id, weekday)
    )`,
  });
  migrations.push({
    name: "restaurant_delivery_settings.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_delivery_settings (
      restaurant_id INTEGER PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
      fulfillment TEXT NOT NULL DEFAULT 'pickup',
      delivery_fee REAL NOT NULL DEFAULT 0,
      delivery_zones TEXT[] NOT NULL DEFAULT '{}',
      min_order_amount REAL NOT NULL DEFAULT 0,
      estimated_delivery_minutes INTEGER NOT NULL DEFAULT 45,
      delivery_instructions TEXT NOT NULL DEFAULT '',
      free_delivery_min REAL,
      owner_managed_delivery BOOLEAN NOT NULL DEFAULT TRUE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_food_safety_assessments.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_food_safety_assessments (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      article_version TEXT NOT NULL,
      quiz_score INTEGER NOT NULL,
      quiz_passed BOOLEAN NOT NULL,
      answers JSONB NOT NULL DEFAULT '{}',
      terms_accepted_at TIMESTAMPTZ NOT NULL,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_dish_models.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_dish_models (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      photos TEXT[] NOT NULL DEFAULT '{}',
      price REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      category TEXT,
      ingredients TEXT NOT NULL DEFAULT '',
      allergens TEXT NOT NULL DEFAULT '',
      prep_minutes INTEGER NOT NULL DEFAULT 20,
      portion_info TEXT,
      dietary_tags TEXT[] NOT NULL DEFAULT '{}',
      default_available BOOLEAN NOT NULL DEFAULT TRUE,
      is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_daily_menus.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_daily_menus (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      menu_date TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (restaurant_id, menu_date)
    )`,
  });
  migrations.push({
    name: "restaurant_daily_menu_items.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_daily_menu_items (
      id SERIAL PRIMARY KEY,
      daily_menu_id INTEGER NOT NULL REFERENCES restaurant_daily_menus(id) ON DELETE CASCADE,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      dish_model_id INTEGER REFERENCES restaurant_dish_models(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      photos TEXT[] NOT NULL DEFAULT '{}',
      price REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      category TEXT,
      ingredients TEXT NOT NULL DEFAULT '',
      allergens TEXT NOT NULL DEFAULT '',
      available_portions INTEGER,
      sold_count INTEGER NOT NULL DEFAULT 0,
      sold_out BOOLEAN NOT NULL DEFAULT FALSE,
      accepts_reservations BOOLEAN NOT NULL DEFAULT TRUE,
      available_from TEXT NOT NULL,
      available_until TEXT NOT NULL,
      recurring_weekdays INTEGER[] NOT NULL DEFAULT '{}',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_orders.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_orders (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending',
      fulfillment TEXT NOT NULL DEFAULT 'pickup',
      subtotal REAL NOT NULL DEFAULT 0,
      delivery_fee REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      special_instructions TEXT NOT NULL DEFAULT '',
      delivery_address TEXT,
      idempotency_key TEXT UNIQUE,
      payment_note TEXT NOT NULL DEFAULT 'Pay restaurant directly — Flexa charges no commission.',
      rejection_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_order_items.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_order_items (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES restaurant_orders(id) ON DELETE CASCADE,
      daily_menu_item_id INTEGER REFERENCES restaurant_daily_menu_items(id) ON DELETE SET NULL,
      dish_model_id INTEGER REFERENCES restaurant_dish_models(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      unit_price REAL NOT NULL,
      quantity INTEGER NOT NULL,
      line_total REAL NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    )`,
  });
  migrations.push({
    name: "restaurant_reservations.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_reservations (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      daily_menu_item_id INTEGER REFERENCES restaurant_daily_menu_items(id) ON DELETE SET NULL,
      dish_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      reservation_date TEXT NOT NULL,
      reservation_time TEXT NOT NULL,
      fulfillment TEXT NOT NULL DEFAULT 'pickup',
      special_instructions TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_ratings.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_ratings (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      order_id INTEGER NOT NULL REFERENCES restaurant_orders(id) ON DELETE CASCADE,
      stars INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (order_id)
    )`,
  });
  migrations.push({
    name: "restaurant_dish_comments.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_dish_comments (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      dish_model_id INTEGER REFERENCES restaurant_dish_models(id) ON DELETE SET NULL,
      daily_menu_item_id INTEGER REFERENCES restaurant_daily_menu_items(id) ON DELETE SET NULL,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      order_id INTEGER REFERENCES restaurant_orders(id) ON DELETE SET NULL,
      body TEXT NOT NULL,
      owner_reply TEXT,
      owner_replied_at TIMESTAMPTZ,
      is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_reports.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_reports (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      dish_comment_id INTEGER REFERENCES restaurant_dish_comments(id) ON DELETE SET NULL,
      order_id INTEGER REFERENCES restaurant_orders(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_moderation_logs.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_moderation_logs (
      id SERIAL PRIMARY KEY,
      restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
      actor_id INTEGER NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      accessed_document_key TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_notifications.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      href TEXT,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });


  migrations.push({
    name: "restaurant_order_status_history.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_order_status_history (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES restaurant_orders(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id INTEGER NOT NULL REFERENCES users(id),
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "restaurant_order_status_history.indexes",
    sql: `CREATE INDEX IF NOT EXISTS restaurant_order_status_history_order_idx ON restaurant_order_status_history(order_id);
CREATE INDEX IF NOT EXISTS restaurant_order_status_history_created_idx ON restaurant_order_status_history(created_at DESC)`,
  });


  migrations.push({
    name: "restaurant_money_and_options.v1",
    sql: `
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS delivery_fee_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS delivery_radius_km REAL NOT NULL DEFAULT 5;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS min_order_amount_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS estimated_prep_minutes INTEGER NOT NULL DEFAULT 30;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS free_delivery_min_minor INTEGER;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS pickup_available BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS delivery_available BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS delivery_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurant_dish_models ADD COLUMN IF NOT EXISTS price_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_daily_menu_items ADD COLUMN IF NOT EXISTS price_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS subtotal_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS delivery_fee_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS total_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS confirmation_pin TEXT;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS pin_confirmed_at TIMESTAMPTZ;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS estimated_prep_minutes INTEGER;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS uses_flexa_drivers BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS platform_commission_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_order_items ADD COLUMN IF NOT EXISTS unit_price_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_order_items ADD COLUMN IF NOT EXISTS line_total_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_order_items ADD COLUMN IF NOT EXISTS customizations JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE IF NOT EXISTS restaurant_dish_option_groups (
  id SERIAL PRIMARY KEY,
  dish_model_id INTEGER NOT NULL REFERENCES restaurant_dish_models(id) ON DELETE CASCADE,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'extra',
  required BOOLEAN NOT NULL DEFAULT FALSE,
  min_select INTEGER NOT NULL DEFAULT 0,
  max_select INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS restaurant_dish_options (
  id SERIAL PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES restaurant_dish_option_groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price_delta REAL NOT NULL DEFAULT 0,
  price_delta_minor INTEGER NOT NULL DEFAULT 0,
  sold_out BOOLEAN NOT NULL DEFAULT FALSE,
  allergens TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS restaurant_dish_option_groups_dish_idx ON restaurant_dish_option_groups(dish_model_id);
CREATE INDEX IF NOT EXISTS restaurant_orders_stripe_pi_idx ON restaurant_orders(stripe_payment_intent_id);
`
  });
  migrations.push({
    name: "restaurant_money_backfill.v1",
    sql: `
UPDATE restaurant_dish_models SET price_minor = ROUND(price * 100)::INTEGER WHERE price_minor = 0 AND price IS NOT NULL;
UPDATE restaurant_daily_menu_items SET price_minor = ROUND(price * 100)::INTEGER WHERE price_minor = 0 AND price IS NOT NULL;
UPDATE restaurant_orders SET subtotal_minor = ROUND(subtotal * 100)::INTEGER WHERE subtotal_minor = 0;
UPDATE restaurant_orders SET delivery_fee_minor = ROUND(delivery_fee * 100)::INTEGER WHERE delivery_fee_minor = 0;
UPDATE restaurant_orders SET total_minor = ROUND(total * 100)::INTEGER WHERE total_minor = 0;
UPDATE restaurant_order_items SET unit_price_minor = ROUND(unit_price * 100)::INTEGER WHERE unit_price_minor = 0;
UPDATE restaurant_order_items SET line_total_minor = ROUND(line_total * 100)::INTEGER WHERE line_total_minor = 0;
UPDATE restaurant_delivery_settings SET delivery_fee_minor = ROUND(delivery_fee * 100)::INTEGER WHERE delivery_fee_minor = 0;
UPDATE restaurant_delivery_settings SET min_order_amount_minor = ROUND(min_order_amount * 100)::INTEGER WHERE min_order_amount_minor = 0;
UPDATE restaurant_delivery_settings SET free_delivery_min_minor = ROUND(free_delivery_min * 100)::INTEGER WHERE free_delivery_min IS NOT NULL AND free_delivery_min_minor IS NULL;
UPDATE restaurant_delivery_settings SET delivery_available = (fulfillment IN ('delivery','both')) WHERE TRUE;
UPDATE restaurant_delivery_settings SET pickup_available = (fulfillment IN ('pickup','both')) WHERE TRUE;
UPDATE restaurant_orders SET uses_flexa_drivers = FALSE WHERE uses_flexa_drivers IS DISTINCT FROM FALSE;
`
  });
  migrations.push({
    name: "restaurant_food_responsibility.ack",
    sql: `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS food_responsibility_accepted_at TIMESTAMPTZ`,
  });

  migrations.push({
    name: "restaurant_country_availability.v1",
    sql: `
CREATE TABLE IF NOT EXISTS restaurant_country_availability (
  id SERIAL PRIMARY KEY,
  country_code TEXT NOT NULL,
  country_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_reviewed',
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  restaurants_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  food_trucks_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  home_kitchens_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  catering_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  required_licenses_note TEXT NOT NULL DEFAULT '',
  food_safety_requirements_note TEXT NOT NULL DEFAULT '',
  regulatory_review_notes TEXT NOT NULL DEFAULT '',
  approval_document_url TEXT,
  approved_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  suspension_reason TEXT,
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_country_availability_code ON restaurant_country_availability(country_code);

CREATE TABLE IF NOT EXISTS restaurant_jurisdiction_availability (
  id SERIAL PRIMARY KEY,
  country_code TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'region',
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_reviewed',
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  restaurants_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  food_trucks_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  home_kitchens_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  required_licenses_note TEXT NOT NULL DEFAULT '',
  regulatory_review_notes TEXT NOT NULL DEFAULT '',
  approved_at TIMESTAMPTZ,
  suspended_at TIMESTAMPTZ,
  suspension_reason TEXT,
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS restaurant_jurisdiction_country_idx ON restaurant_jurisdiction_availability(country_code);
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_jurisdiction_unique ON restaurant_jurisdiction_availability(country_code, level, name);

CREATE TABLE IF NOT EXISTS restaurant_compliance_requirements (
  id SERIAL PRIMARY KEY,
  country_code TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT '*',
  requirement_key TEXT NOT NULL,
  label TEXT NOT NULL,
  required BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS restaurant_compliance_req_country_idx ON restaurant_compliance_requirements(country_code);

CREATE TABLE IF NOT EXISTS restaurant_compliance_documents (
  id SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  requirement_key TEXT NOT NULL,
  document_label TEXT NOT NULL DEFAULT '',
  storage_key TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  verified_by INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS restaurant_compliance_docs_restaurant_idx ON restaurant_compliance_documents(restaurant_id);

CREATE TABLE IF NOT EXISTS restaurant_regulatory_audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  country_code TEXT,
  jurisdiction_id INTEGER,
  restaurant_id INTEGER,
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS restaurant_regulatory_audit_actor_idx ON restaurant_regulatory_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS restaurant_regulatory_audit_country_idx ON restaurant_regulatory_audit_logs(country_code);

INSERT INTO restaurant_country_availability (
  country_code, country_name, status, enabled,
  restaurants_enabled, food_trucks_enabled, home_kitchens_enabled, catering_enabled,
  required_licenses_note, food_safety_requirements_note, regulatory_review_notes, suspension_reason
) VALUES
  ('US', 'United States', 'suspended', FALSE, FALSE, FALSE, FALSE, FALSE,
   'US food-service licensing varies by state/locality. Not authorized for Flexa Restaurant.',
   'Not reviewed for Flexa Restaurant public operation.',
   'Default disabled — no regulatory approval recorded.',
   'Default policy: United States is disabled for Flexa Restaurant.'),
  ('CA', 'Canada', 'suspended', FALSE, FALSE, FALSE, FALSE, FALSE,
   'Canadian food-service licensing varies by province. Not authorized for Flexa Restaurant.',
   'Not reviewed for Flexa Restaurant public operation.',
   'Default disabled — no regulatory approval recorded.',
   'Default policy: Canada is disabled for Flexa Restaurant.'),
  ('HT', 'Haiti', 'under_review', FALSE, FALSE, FALSE, FALSE, FALSE,
   'Pending verification of applicable Haitian food-service / home-kitchen requirements.',
   'Pending local regulatory verification before public activation.',
   'Intended initial market — pending documented regulatory approval. Not publicly activated.',
   NULL)
ON CONFLICT (country_code) DO NOTHING;
`,
  });

  migrations.push({
    name: "conversations.restaurant_id.v1",
    sql: `
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS restaurant_id INTEGER;
CREATE INDEX IF NOT EXISTS conversations_restaurant_id_idx ON conversations(restaurant_id);
`,
  });

  // Public launch: activate Haiti for Flexa Restaurant discovery (US/CA stay suspended).
  migrations.push({
    name: "restaurant_country_ht_public_launch.v1",
    sql: `
INSERT INTO restaurant_country_availability (
  country_code, country_name, status, enabled,
  restaurants_enabled, food_trucks_enabled, home_kitchens_enabled, catering_enabled,
  required_licenses_note, food_safety_requirements_note, regulatory_review_notes,
  approved_at, suspension_reason
) VALUES (
  'HT', 'Haiti', 'approved', TRUE,
  TRUE, TRUE, TRUE, TRUE,
  'Businesses remain responsible for applicable Haitian food-service / home-kitchen requirements.',
  'Identity verified badge is not a food-safety certification by Flexa Market.',
  'Public launch market — activated for Flexa Restaurant discovery.',
  NOW(), NULL
)
ON CONFLICT (country_code) DO UPDATE SET
  country_name = EXCLUDED.country_name,
  status = 'approved',
  enabled = TRUE,
  restaurants_enabled = TRUE,
  food_trucks_enabled = TRUE,
  home_kitchens_enabled = TRUE,
  catering_enabled = TRUE,
  required_licenses_note = EXCLUDED.required_licenses_note,
  food_safety_requirements_note = EXCLUDED.food_safety_requirements_note,
  regulatory_review_notes = EXCLUDED.regulatory_review_notes,
  approved_at = COALESCE(restaurant_country_availability.approved_at, NOW()),
  suspended_at = NULL,
  suspension_reason = NULL,
  updated_at = NOW();
`,
  });

  migrations.push({
    name: "restaurant_merchant_delivery.v1",
    sql: `
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS merchant_delivery_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS flexa_delivery_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS fee_mode TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS fee_per_km_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_delivery_settings ADD COLUMN IF NOT EXISTS delivery_hours JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE restaurant_delivery_settings
   SET merchant_delivery_enabled = TRUE
 WHERE delivery_available = TRUE AND merchant_delivery_enabled = FALSE;

CREATE TABLE IF NOT EXISTS restaurant_delivery_staff (
  id SERIAL PRIMARY KEY,
  restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS restaurant_delivery_staff_restaurant_idx ON restaurant_delivery_staff(restaurant_id);

ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS delivery_method TEXT NOT NULL DEFAULT 'pickup';
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS delivery_latitude REAL;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS delivery_longitude REAL;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS distance_km REAL;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS assigned_staff_id INTEGER REFERENCES restaurant_delivery_staff(id) ON DELETE SET NULL;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS failed_delivery_note TEXT;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS estimated_delivery_minutes INTEGER;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS merchant_delivery_fee_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS flexa_delivery_fee_minor INTEGER NOT NULL DEFAULT 0;

UPDATE restaurant_orders
   SET delivery_method = CASE
     WHEN fulfillment = 'delivery' THEN 'merchant'
     ELSE 'pickup'
   END
 WHERE delivery_method = 'pickup' AND fulfillment = 'delivery';

UPDATE restaurant_orders
   SET merchant_delivery_fee_minor = delivery_fee_minor
 WHERE fulfillment = 'delivery' AND merchant_delivery_fee_minor = 0 AND delivery_fee_minor > 0;
`,
  });

  migrations.push({
    name: "restaurant_production_fix.v1",
    sql: `
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS gallery_photos TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurant_daily_menu_items ADD COLUMN IF NOT EXISTS paused BOOLEAN NOT NULL DEFAULT FALSE;
`,
  });

  migrations.push({
    name: "restaurant_dish_likes.create",
    sql: `CREATE TABLE IF NOT EXISTS restaurant_dish_likes (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      dish_key TEXT NOT NULL,
      dish_model_id INTEGER REFERENCES restaurant_dish_models(id) ON DELETE SET NULL,
      daily_menu_item_id INTEGER REFERENCES restaurant_daily_menu_items(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (user_id, dish_key)
    )`,
  });
  migrations.push({
    name: "restaurant_dish_likes.indexes",
    sql: `CREATE INDEX IF NOT EXISTS restaurant_dish_likes_dish_idx ON restaurant_dish_likes (dish_key);
CREATE INDEX IF NOT EXISTS restaurant_dish_likes_restaurant_idx ON restaurant_dish_likes (restaurant_id);`,
  });

  migrations.push({
    name: "restaurant_audit_fixes.v1",
    sql: `
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS stripe_charge_currency TEXT;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS stripe_charge_minor INTEGER;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS stripe_fx_rate REAL;
ALTER TABLE restaurant_orders ADD COLUMN IF NOT EXISTS stock_released BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE restaurant_delivery_settings
   SET delivery_zones = array_replace(delivery_zones, 'delams', 'delmas')
 WHERE 'delams' = ANY(delivery_zones);
UPDATE restaurants
   SET country = 'Haiti'
 WHERE lower(btrim(country)) IN ('ht', 'hti', 'haiti', 'haïti', 'ayiti');
`,
  });

  // ── Séduire Beauty module ───────────────────────────────────────────────
  migrations.push({
    name: "beauty_categories.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_categories (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      slug TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT,
      name_ht TEXT,
      name_es TEXT,
      description_en TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      parent_id INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_categories_slug_uniq ON beauty_categories(slug);
CREATE INDEX IF NOT EXISTS beauty_categories_kind_idx ON beauty_categories(kind);
CREATE INDEX IF NOT EXISTS beauty_categories_parent_idx ON beauty_categories(parent_id)`,
  });

  migrations.push({
    name: "beauty_businesses.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_businesses (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      business_type TEXT NOT NULL,
      name TEXT NOT NULL,
      slug TEXT,
      description TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      cover_url TEXT,
      phone TEXT,
      email TEXT,
      whatsapp TEXT,
      country TEXT NOT NULL,
      region TEXT,
      city TEXT NOT NULL,
      street_address TEXT NOT NULL DEFAULT '',
      postal_code TEXT,
      latitude REAL,
      longitude REAL,
      timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
      private_residential_address TEXT,
      public_address TEXT,
      show_public_address BOOLEAN NOT NULL DEFAULT TRUE,
      service_location_mode TEXT NOT NULL DEFAULT 'at_business',
      home_service_available BOOLEAN NOT NULL DEFAULT FALSE,
      service_radius_km REAL NOT NULL DEFAULT 10,
      travel_fee_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL DEFAULT 'draft',
      identity_status TEXT NOT NULL DEFAULT 'unverified',
      identity_rejection_reason TEXT,
      admin_notes TEXT,
      terms_accepted_at TIMESTAMPTZ,
      onboarding_step INTEGER NOT NULL DEFAULT 1,
      featured BOOLEAN NOT NULL DEFAULT FALSE,
      featured_until TIMESTAMPTZ,
      subscription_plan TEXT NOT NULL DEFAULT 'free',
      subscription_enforced BOOLEAN NOT NULL DEFAULT FALSE,
      vacation_mode BOOLEAN NOT NULL DEFAULT FALSE,
      temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE,
      booking_lead_minutes INTEGER NOT NULL DEFAULT 60,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      profile_views INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ,
      suspended_at TIMESTAMPTZ,
      suspension_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_businesses_owner_idx ON beauty_businesses(owner_id);
CREATE INDEX IF NOT EXISTS beauty_businesses_country_idx ON beauty_businesses(country);
CREATE INDEX IF NOT EXISTS beauty_businesses_status_idx ON beauty_businesses(status);
CREATE INDEX IF NOT EXISTS beauty_businesses_city_idx ON beauty_businesses(city);
CREATE INDEX IF NOT EXISTS beauty_businesses_type_idx ON beauty_businesses(business_type);
CREATE INDEX IF NOT EXISTS beauty_businesses_identity_idx ON beauty_businesses(identity_status);
CREATE INDEX IF NOT EXISTS beauty_businesses_featured_idx ON beauty_businesses(featured)`,
  });

  migrations.push({
    name: "beauty_business_categories.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_business_categories (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES beauty_categories(id) ON DELETE CASCADE
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_biz_cat_uniq ON beauty_business_categories(business_id, category_id)`,
  });

  migrations.push({
    name: "beauty_identity_verifications.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_identity_verifications (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      legal_name TEXT NOT NULL,
      country_of_residence TEXT NOT NULL,
      document_issuing_country TEXT NOT NULL,
      document_type TEXT NOT NULL,
      document_front_key TEXT NOT NULL,
      document_back_key TEXT,
      selfie_key TEXT NOT NULL,
      business_doc_key TEXT,
      privacy_notice_accepted_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      rejection_reason TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      reused_market_kyc BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_idv_business_idx ON beauty_identity_verifications(business_id);
CREATE INDEX IF NOT EXISTS beauty_idv_user_idx ON beauty_identity_verifications(user_id);
CREATE INDEX IF NOT EXISTS beauty_idv_status_idx ON beauty_identity_verifications(status)`,
  });

  migrations.push({
    name: "beauty_professionals.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_professionals (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id),
      full_name TEXT NOT NULL,
      photo_url TEXT,
      biography TEXT NOT NULL DEFAULT '',
      years_experience INTEGER NOT NULL DEFAULT 0,
      specializations TEXT[] NOT NULL DEFAULT '{}',
      certifications TEXT[] NOT NULL DEFAULT '{}',
      role TEXT NOT NULL DEFAULT 'owner',
      invite_status TEXT NOT NULL DEFAULT 'active',
      invite_token TEXT,
      invite_email TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_professionals_business_idx ON beauty_professionals(business_id);
CREATE INDEX IF NOT EXISTS beauty_professionals_user_idx ON beauty_professionals(user_id);
CREATE INDEX IF NOT EXISTS beauty_professionals_active_idx ON beauty_professionals(is_active)`,
  });

  migrations.push({
    name: "beauty_services.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_services (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES beauty_categories(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      price_type TEXT NOT NULL DEFAULT 'fixed',
      price_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      prep_minutes INTEGER NOT NULL DEFAULT 0,
      cleanup_minutes INTEGER NOT NULL DEFAULT 0,
      service_location TEXT NOT NULL DEFAULT 'at_business',
      travel_fee_minor INTEGER NOT NULL DEFAULT 0,
      deposit_required BOOLEAN NOT NULL DEFAULT FALSE,
      deposit_minor INTEGER NOT NULL DEFAULT 0,
      deposit_type TEXT NOT NULL DEFAULT 'fixed',
      preparation_instructions TEXT NOT NULL DEFAULT '',
      cancellation_policy TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_services_business_idx ON beauty_services(business_id);
CREATE INDEX IF NOT EXISTS beauty_services_category_idx ON beauty_services(category_id);
CREATE INDEX IF NOT EXISTS beauty_services_status_idx ON beauty_services(status)`,
  });

  migrations.push({
    name: "beauty_service_assignments.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_service_assignments (
      id SERIAL PRIMARY KEY,
      service_id INTEGER NOT NULL REFERENCES beauty_services(id) ON DELETE CASCADE,
      professional_id INTEGER NOT NULL REFERENCES beauty_professionals(id) ON DELETE CASCADE
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_service_assign_uniq ON beauty_service_assignments(service_id, professional_id)`,
  });

  migrations.push({
    name: "beauty_working_hours.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_working_hours (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      professional_id INTEGER REFERENCES beauty_professionals(id) ON DELETE CASCADE,
      weekday INTEGER NOT NULL,
      is_closed BOOLEAN NOT NULL DEFAULT FALSE,
      open_time TEXT,
      close_time TEXT,
      break_start TEXT,
      break_end TEXT
    );
CREATE INDEX IF NOT EXISTS beauty_hours_biz_weekday_idx ON beauty_working_hours(business_id, weekday);
CREATE INDEX IF NOT EXISTS beauty_hours_pro_weekday_idx ON beauty_working_hours(professional_id, weekday)`,
  });

  migrations.push({
    name: "beauty_availability_exceptions.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_availability_exceptions (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      professional_id INTEGER REFERENCES beauty_professionals(id) ON DELETE CASCADE,
      exception_type TEXT NOT NULL,
      start_at TIMESTAMPTZ NOT NULL,
      end_at TIMESTAMPTZ NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_avail_exc_biz_idx ON beauty_availability_exceptions(business_id);
CREATE INDEX IF NOT EXISTS beauty_avail_exc_pro_idx ON beauty_availability_exceptions(professional_id);
CREATE INDEX IF NOT EXISTS beauty_avail_exc_range_idx ON beauty_availability_exceptions(start_at, end_at)`,
  });

  migrations.push({
    name: "beauty_appointments.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_appointments (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      professional_id INTEGER REFERENCES beauty_professionals(id),
      service_id INTEGER NOT NULL REFERENCES beauty_services(id),
      status TEXT NOT NULL DEFAULT 'pending_confirmation',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      service_location TEXT NOT NULL DEFAULT 'at_business',
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
      service_name_snapshot TEXT NOT NULL,
      duration_minutes_snapshot INTEGER NOT NULL,
      price_minor_snapshot INTEGER NOT NULL,
      travel_fee_minor_snapshot INTEGER NOT NULL DEFAULT 0,
      deposit_minor_snapshot INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      total_minor INTEGER NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
      customer_notes TEXT NOT NULL DEFAULT '',
      customer_address TEXT,
      customer_address_instructions TEXT,
      customer_latitude REAL,
      customer_longitude REAL,
      estimated_travel_minutes INTEGER,
      stripe_payment_intent_id TEXT,
      idempotency_key TEXT,
      reservation_expires_at TIMESTAMPTZ,
      cancelled_at TIMESTAMPTZ,
      cancellation_reason TEXT,
      cancellation_fee_minor INTEGER NOT NULL DEFAULT 0,
      completed_at TIMESTAMPTZ,
      arrived_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_appointments_business_idx ON beauty_appointments(business_id);
CREATE INDEX IF NOT EXISTS beauty_appointments_customer_idx ON beauty_appointments(customer_id);
CREATE INDEX IF NOT EXISTS beauty_appointments_professional_idx ON beauty_appointments(professional_id);
CREATE INDEX IF NOT EXISTS beauty_appointments_status_idx ON beauty_appointments(status);
CREATE INDEX IF NOT EXISTS beauty_appointments_starts_idx ON beauty_appointments(starts_at);
CREATE INDEX IF NOT EXISTS beauty_appointments_payment_idx ON beauty_appointments(payment_status);
CREATE UNIQUE INDEX IF NOT EXISTS beauty_appointments_idempotency_uniq ON beauty_appointments(idempotency_key) WHERE idempotency_key IS NOT NULL;
-- Overlap exclusion via EXCLUDE would need COALESCE(professional_id, ...) + btree_gist and can fail on nulls;
-- rely on transaction-time checks and this lookup index instead.
CREATE INDEX IF NOT EXISTS beauty_appointments_pro_starts_idx ON beauty_appointments(professional_id, starts_at)`,
  });

  migrations.push({
    name: "beauty_appointment_history.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_appointment_history (
      id SERIAL PRIMARY KEY,
      appointment_id INTEGER NOT NULL REFERENCES beauty_appointments(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id),
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_appt_history_appt_idx ON beauty_appointment_history(appointment_id)`,
  });

  migrations.push({
    name: "beauty_appointment_reservations.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_appointment_reservations (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      professional_id INTEGER REFERENCES beauty_professionals(id) ON DELETE CASCADE,
      service_id INTEGER NOT NULL REFERENCES beauty_services(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      idempotency_key TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_appt_res_range_idx ON beauty_appointment_reservations(starts_at, ends_at);
CREATE INDEX IF NOT EXISTS beauty_appt_res_expires_idx ON beauty_appointment_reservations(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS beauty_appt_res_idempotency_uniq ON beauty_appointment_reservations(idempotency_key) WHERE idempotency_key IS NOT NULL`,
  });

  migrations.push({
    name: "beauty_portfolio_items.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_portfolio_items (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      professional_id INTEGER REFERENCES beauty_professionals(id) ON DELETE SET NULL,
      category_id INTEGER REFERENCES beauty_categories(id),
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'photo',
      media_url TEXT NOT NULL,
      thumbnail_url TEXT,
      before_url TEXT,
      after_url TEXT,
      price_reference_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      like_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_portfolio_business_idx ON beauty_portfolio_items(business_id);
CREATE INDEX IF NOT EXISTS beauty_portfolio_professional_idx ON beauty_portfolio_items(professional_id);
CREATE INDEX IF NOT EXISTS beauty_portfolio_status_idx ON beauty_portfolio_items(status)`,
  });

  migrations.push({
    name: "beauty_favorites.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_favorites (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      professional_id INTEGER REFERENCES beauty_professionals(id) ON DELETE CASCADE,
      portfolio_item_id INTEGER REFERENCES beauty_portfolio_items(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_fav_user_biz_uniq ON beauty_favorites(user_id, business_id);
CREATE UNIQUE INDEX IF NOT EXISTS beauty_fav_user_pro_uniq ON beauty_favorites(user_id, professional_id);
CREATE UNIQUE INDEX IF NOT EXISTS beauty_fav_user_portfolio_uniq ON beauty_favorites(user_id, portfolio_item_id);
CREATE INDEX IF NOT EXISTS beauty_fav_user_idx ON beauty_favorites(user_id)`,
  });

  migrations.push({
    name: "beauty_reviews.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_reviews (
      id SERIAL PRIMARY KEY,
      appointment_id INTEGER NOT NULL REFERENCES beauty_appointments(id),
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id),
      professional_id INTEGER REFERENCES beauty_professionals(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      overall_rating INTEGER NOT NULL,
      service_quality INTEGER,
      professionalism INTEGER,
      punctuality INTEGER,
      cleanliness INTEGER,
      comment TEXT NOT NULL DEFAULT '',
      photos TEXT[] NOT NULL DEFAULT '{}',
      owner_reply TEXT,
      owner_replied_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_reviews_appointment_uniq ON beauty_reviews(appointment_id);
CREATE INDEX IF NOT EXISTS beauty_reviews_business_idx ON beauty_reviews(business_id);
CREATE INDEX IF NOT EXISTS beauty_reviews_customer_idx ON beauty_reviews(customer_id);
CREATE INDEX IF NOT EXISTS beauty_reviews_status_idx ON beauty_reviews(status)`,
  });

  migrations.push({
    name: "beauty_reports.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      business_id INTEGER REFERENCES beauty_businesses(id),
      professional_id INTEGER REFERENCES beauty_professionals(id),
      review_id INTEGER REFERENCES beauty_reviews(id),
      portfolio_item_id INTEGER REFERENCES beauty_portfolio_items(id),
      appointment_id INTEGER REFERENCES beauty_appointments(id),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_reports_status_idx ON beauty_reports(status);
CREATE INDEX IF NOT EXISTS beauty_reports_reporter_idx ON beauty_reports(reporter_id)`,
  });

  migrations.push({
    name: "beauty_promotions.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_promotions (
      id SERIAL PRIMARY KEY,
      business_id INTEGER REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      promo_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      discount_percent INTEGER,
      discount_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'disabled',
      is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_promotions_business_idx ON beauty_promotions(business_id);
CREATE INDEX IF NOT EXISTS beauty_promotions_status_idx ON beauty_promotions(status)`,
  });

  migrations.push({
    name: "beauty_country_availability.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_country_availability (
      id SERIAL PRIMARY KEY,
      country_code TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'under_review',
      notes TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_country_avail_uniq ON beauty_country_availability(country_code)`,
  });

  migrations.push({
    name: "beauty_country_ht_public_launch.v1",
    sql: `
INSERT INTO beauty_country_availability (country_code, enabled, status, notes)
VALUES ('HT', TRUE, 'approved', 'Public launch market for Séduire Beauty')
ON CONFLICT (country_code) DO UPDATE SET
  enabled = TRUE,
  status = 'approved',
  notes = COALESCE(NULLIF(beauty_country_availability.notes, ''), EXCLUDED.notes),
  updated_at = NOW();
`,
  });

  migrations.push({
    name: "beauty_settings.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_settings (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_settings_biz_key_uniq ON beauty_settings(business_id, key)`,
  });

  migrations.push({
    name: "beauty_audit_logs.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id),
      business_id INTEGER REFERENCES beauty_businesses(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_audit_actor_idx ON beauty_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS beauty_audit_business_idx ON beauty_audit_logs(business_id);
CREATE INDEX IF NOT EXISTS beauty_audit_action_idx ON beauty_audit_logs(action)`,
  });

  migrations.push({
    name: "beauty_notifications.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER REFERENCES beauty_businesses(id) ON DELETE SET NULL,
      appointment_id INTEGER REFERENCES beauty_appointments(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      href TEXT,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS beauty_notif_user_idx ON beauty_notifications(user_id);
CREATE INDEX IF NOT EXISTS beauty_notif_unread_idx ON beauty_notifications(user_id, is_read)`,
  });

  migrations.push({
    name: "beauty_recently_viewed.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_recently_viewed (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER NOT NULL REFERENCES beauty_businesses(id) ON DELETE CASCADE,
      viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS beauty_recent_user_biz_uniq ON beauty_recently_viewed(user_id, business_id);
CREATE INDEX IF NOT EXISTS beauty_recent_user_idx ON beauty_recently_viewed(user_id)`,
  });

  migrations.push({
    name: "beauty_conversation_links.create",
    sql: `CREATE TABLE IF NOT EXISTS beauty_conversation_links (
      conversation_id INTEGER PRIMARY KEY,
      business_id INTEGER REFERENCES beauty_businesses(id),
      appointment_id INTEGER,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
  });

  migrations.push({
    name: "conversations.beauty_business_id.v1",
    sql: `
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS beauty_business_id INTEGER;
CREATE INDEX IF NOT EXISTS conversations_beauty_business_id_idx ON conversations(beauty_business_id);
`,
  });


  // ── Flexa Services module ───────────────────────────────────────────────
  migrations.push({
    name: "services_categories.create",
    sql: `CREATE TABLE IF NOT EXISTS services_categories (
      id SERIAL PRIMARY KEY,
      kind TEXT NOT NULL,
      slug TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT,
      name_ht TEXT,
      name_es TEXT,
      description_en TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      glyph TEXT,
      color TEXT,
      requires_license BOOLEAN NOT NULL DEFAULT FALSE,
      parent_id INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_categories_slug_uniq ON services_categories(slug);
CREATE INDEX IF NOT EXISTS services_categories_kind_idx ON services_categories(kind);
CREATE INDEX IF NOT EXISTS services_categories_parent_idx ON services_categories(parent_id)`,
  });

  migrations.push({
    name: "services_businesses.create",
    sql: `CREATE TABLE IF NOT EXISTS services_businesses (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      business_type TEXT NOT NULL,
      service_domain TEXT NOT NULL DEFAULT 'local',
      name TEXT NOT NULL,
      slug TEXT,
      description TEXT NOT NULL DEFAULT '',
      logo_url TEXT,
      cover_url TEXT,
      phone TEXT,
      email TEXT,
      whatsapp TEXT,
      country TEXT NOT NULL,
      region TEXT,
      city TEXT NOT NULL,
      commune TEXT,
      street_address TEXT NOT NULL DEFAULT '',
      postal_code TEXT,
      latitude REAL,
      longitude REAL,
      timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
      private_residential_address TEXT,
      public_address TEXT,
      show_public_address BOOLEAN NOT NULL DEFAULT TRUE,
      service_location_mode TEXT NOT NULL DEFAULT 'at_customer',
      home_service_available BOOLEAN NOT NULL DEFAULT TRUE,
      service_radius_km REAL NOT NULL DEFAULT 16.1,
      travel_fee_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      license_number TEXT,
      license_authority TEXT,
      license_expires_at TIMESTAMPTZ,
      license_verified BOOLEAN NOT NULL DEFAULT FALSE,
      catalog_only BOOLEAN NOT NULL DEFAULT FALSE,
      advertising_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'draft',
      identity_status TEXT NOT NULL DEFAULT 'unverified',
      identity_rejection_reason TEXT,
      admin_notes TEXT,
      terms_accepted_at TIMESTAMPTZ,
      onboarding_step INTEGER NOT NULL DEFAULT 1,
      featured BOOLEAN NOT NULL DEFAULT FALSE,
      featured_until TIMESTAMPTZ,
      subscription_plan TEXT NOT NULL DEFAULT 'free',
      subscription_enforced BOOLEAN NOT NULL DEFAULT FALSE,
      vacation_mode BOOLEAN NOT NULL DEFAULT FALSE,
      temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE,
      booking_lead_minutes INTEGER NOT NULL DEFAULT 60,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      profile_views INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ,
      suspended_at TIMESTAMPTZ,
      suspension_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_businesses_owner_idx ON services_businesses(owner_id);
CREATE INDEX IF NOT EXISTS services_businesses_country_idx ON services_businesses(country);
CREATE INDEX IF NOT EXISTS services_businesses_status_idx ON services_businesses(status);
CREATE INDEX IF NOT EXISTS services_businesses_city_idx ON services_businesses(city);
CREATE INDEX IF NOT EXISTS services_businesses_commune_idx ON services_businesses(commune);
CREATE INDEX IF NOT EXISTS services_businesses_type_idx ON services_businesses(business_type);
CREATE INDEX IF NOT EXISTS services_businesses_identity_idx ON services_businesses(identity_status);
CREATE INDEX IF NOT EXISTS services_businesses_featured_idx ON services_businesses(featured);
CREATE INDEX IF NOT EXISTS services_businesses_catalog_idx ON services_businesses(catalog_only)`,
  });

  migrations.push({
    name: "services_business_categories.create",
    sql: `CREATE TABLE IF NOT EXISTS services_business_categories (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      category_id INTEGER NOT NULL REFERENCES services_categories(id) ON DELETE CASCADE
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_biz_cat_uniq ON services_business_categories(business_id, category_id)`,
  });

  migrations.push({
    name: "services_identity_verifications.create",
    sql: `CREATE TABLE IF NOT EXISTS services_identity_verifications (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      legal_name TEXT NOT NULL,
      country_of_residence TEXT NOT NULL,
      document_issuing_country TEXT NOT NULL,
      document_type TEXT NOT NULL,
      document_front_key TEXT NOT NULL,
      document_back_key TEXT,
      selfie_key TEXT NOT NULL,
      business_doc_key TEXT,
      privacy_notice_accepted_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_review',
      rejection_reason TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      reused_market_kyc BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_idv_business_idx ON services_identity_verifications(business_id);
CREATE INDEX IF NOT EXISTS services_idv_user_idx ON services_identity_verifications(user_id);
CREATE INDEX IF NOT EXISTS services_idv_status_idx ON services_identity_verifications(status)`,
  });

  migrations.push({
    name: "services_staff.create",
    sql: `CREATE TABLE IF NOT EXISTS services_staff (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id),
      full_name TEXT NOT NULL,
      photo_url TEXT,
      biography TEXT NOT NULL DEFAULT '',
      years_experience INTEGER NOT NULL DEFAULT 0,
      specializations TEXT[] NOT NULL DEFAULT '{}',
      certifications TEXT[] NOT NULL DEFAULT '{}',
      role TEXT NOT NULL DEFAULT 'owner',
      invite_status TEXT NOT NULL DEFAULT 'active',
      invite_token TEXT,
      invite_email TEXT,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_staff_business_idx ON services_staff(business_id);
CREATE INDEX IF NOT EXISTS services_staff_user_idx ON services_staff(user_id);
CREATE INDEX IF NOT EXISTS services_staff_active_idx ON services_staff(is_active)`,
  });

  migrations.push({
    name: "services_offerings.create",
    sql: `CREATE TABLE IF NOT EXISTS services_offerings (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES services_categories(id),
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      image_url TEXT,
      price_type TEXT NOT NULL DEFAULT 'fixed',
      price_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      prep_minutes INTEGER NOT NULL DEFAULT 0,
      cleanup_minutes INTEGER NOT NULL DEFAULT 0,
      service_location TEXT NOT NULL DEFAULT 'at_customer',
      travel_fee_minor INTEGER NOT NULL DEFAULT 0,
      deposit_required BOOLEAN NOT NULL DEFAULT FALSE,
      deposit_minor INTEGER NOT NULL DEFAULT 0,
      deposit_type TEXT NOT NULL DEFAULT 'fixed',
      preparation_instructions TEXT NOT NULL DEFAULT '',
      cancellation_policy TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_offerings_business_idx ON services_offerings(business_id);
CREATE INDEX IF NOT EXISTS services_offerings_category_idx ON services_offerings(category_id);
CREATE INDEX IF NOT EXISTS services_offerings_status_idx ON services_offerings(status)`,
  });

  migrations.push({
    name: "services_offering_assignments.create",
    sql: `CREATE TABLE IF NOT EXISTS services_offering_assignments (
      id SERIAL PRIMARY KEY,
      offering_id INTEGER NOT NULL REFERENCES services_offerings(id) ON DELETE CASCADE,
      staff_id INTEGER NOT NULL REFERENCES services_staff(id) ON DELETE CASCADE
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_offering_assign_uniq ON services_offering_assignments(offering_id, staff_id)`,
  });

  migrations.push({
    name: "services_working_hours.create",
    sql: `CREATE TABLE IF NOT EXISTS services_working_hours (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES services_staff(id) ON DELETE CASCADE,
      weekday INTEGER NOT NULL,
      is_closed BOOLEAN NOT NULL DEFAULT FALSE,
      open_time TEXT,
      close_time TEXT,
      break_start TEXT,
      break_end TEXT
    );
CREATE INDEX IF NOT EXISTS services_hours_biz_weekday_idx ON services_working_hours(business_id, weekday);
CREATE INDEX IF NOT EXISTS services_hours_staff_weekday_idx ON services_working_hours(staff_id, weekday)`,
  });

  migrations.push({
    name: "services_availability_exceptions.create",
    sql: `CREATE TABLE IF NOT EXISTS services_availability_exceptions (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES services_staff(id) ON DELETE CASCADE,
      exception_type TEXT NOT NULL,
      start_at TIMESTAMPTZ NOT NULL,
      end_at TIMESTAMPTZ NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_avail_exc_biz_idx ON services_availability_exceptions(business_id);
CREATE INDEX IF NOT EXISTS services_avail_exc_staff_idx ON services_availability_exceptions(staff_id);
CREATE INDEX IF NOT EXISTS services_avail_exc_range_idx ON services_availability_exceptions(start_at, end_at)`,
  });

  migrations.push({
    name: "services_bookings.create",
    sql: `CREATE TABLE IF NOT EXISTS services_bookings (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      staff_id INTEGER REFERENCES services_staff(id),
      offering_id INTEGER NOT NULL REFERENCES services_offerings(id),
      quote_id INTEGER,
      status TEXT NOT NULL DEFAULT 'pending_confirmation',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      service_location TEXT NOT NULL DEFAULT 'at_customer',
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'America/Port-au-Prince',
      service_name_snapshot TEXT NOT NULL,
      duration_minutes_snapshot INTEGER NOT NULL,
      price_minor_snapshot INTEGER NOT NULL,
      travel_fee_minor_snapshot INTEGER NOT NULL DEFAULT 0,
      deposit_minor_snapshot INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      total_minor INTEGER NOT NULL,
      customer_name TEXT,
      customer_phone TEXT,
      customer_notes TEXT NOT NULL DEFAULT '',
      customer_address TEXT,
      customer_address_instructions TEXT,
      customer_latitude REAL,
      customer_longitude REAL,
      estimated_travel_minutes INTEGER,
      stripe_payment_intent_id TEXT,
      idempotency_key TEXT,
      reservation_expires_at TIMESTAMPTZ,
      cancelled_at TIMESTAMPTZ,
      cancellation_reason TEXT,
      cancellation_fee_minor INTEGER NOT NULL DEFAULT 0,
      completed_at TIMESTAMPTZ,
      arrived_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_bookings_business_idx ON services_bookings(business_id);
CREATE INDEX IF NOT EXISTS services_bookings_customer_idx ON services_bookings(customer_id);
CREATE INDEX IF NOT EXISTS services_bookings_staff_idx ON services_bookings(staff_id);
CREATE INDEX IF NOT EXISTS services_bookings_status_idx ON services_bookings(status);
CREATE INDEX IF NOT EXISTS services_bookings_starts_idx ON services_bookings(starts_at);
CREATE INDEX IF NOT EXISTS services_bookings_payment_idx ON services_bookings(payment_status);
CREATE UNIQUE INDEX IF NOT EXISTS services_bookings_idempotency_uniq ON services_bookings(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS services_bookings_staff_starts_idx ON services_bookings(staff_id, starts_at)`,
  });

  migrations.push({
    name: "services_booking_history.create",
    sql: `CREATE TABLE IF NOT EXISTS services_booking_history (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER NOT NULL REFERENCES services_bookings(id) ON DELETE CASCADE,
      from_status TEXT,
      to_status TEXT NOT NULL,
      actor_id INTEGER REFERENCES users(id),
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_booking_history_booking_idx ON services_booking_history(booking_id)`,
  });

  migrations.push({
    name: "services_booking_reservations.create",
    sql: `CREATE TABLE IF NOT EXISTS services_booking_reservations (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES services_staff(id) ON DELETE CASCADE,
      offering_id INTEGER NOT NULL REFERENCES services_offerings(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES users(id),
      starts_at TIMESTAMPTZ NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      idempotency_key TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_booking_res_range_idx ON services_booking_reservations(starts_at, ends_at);
CREATE INDEX IF NOT EXISTS services_booking_res_expires_idx ON services_booking_reservations(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS services_booking_res_idempotency_uniq ON services_booking_reservations(idempotency_key) WHERE idempotency_key IS NOT NULL`,
  });

  migrations.push({
    name: "services_quotes.create",
    sql: `CREATE TABLE IF NOT EXISTS services_quotes (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      offering_id INTEGER REFERENCES services_offerings(id),
      staff_id INTEGER REFERENCES services_staff(id),
      booking_id INTEGER REFERENCES services_bookings(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'requested',
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      customer_notes TEXT NOT NULL DEFAULT '',
      business_notes TEXT NOT NULL DEFAULT '',
      service_location TEXT NOT NULL DEFAULT 'at_customer',
      customer_address TEXT,
      customer_latitude REAL,
      customer_longitude REAL,
      proposed_price_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      estimated_duration_minutes INTEGER,
      price_type TEXT NOT NULL DEFAULT 'quote',
      deposit_minor INTEGER NOT NULL DEFAULT 0,
      expires_at TIMESTAMPTZ,
      responded_at TIMESTAMPTZ,
      accepted_at TIMESTAMPTZ,
      rejected_at TIMESTAMPTZ,
      rejection_reason TEXT,
      idempotency_key TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_quotes_business_idx ON services_quotes(business_id);
CREATE INDEX IF NOT EXISTS services_quotes_customer_idx ON services_quotes(customer_id);
CREATE INDEX IF NOT EXISTS services_quotes_status_idx ON services_quotes(status);
CREATE UNIQUE INDEX IF NOT EXISTS services_quotes_idempotency_uniq ON services_quotes(idempotency_key) WHERE idempotency_key IS NOT NULL`,
  });

  migrations.push({
    name: "services_licenses.create",
    sql: `CREATE TABLE IF NOT EXISTS services_licenses (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      category_id INTEGER REFERENCES services_categories(id) ON DELETE SET NULL,
      license_type TEXT NOT NULL DEFAULT 'general',
      license_number TEXT NOT NULL,
      issuing_authority TEXT NOT NULL DEFAULT '',
      issuing_country TEXT NOT NULL DEFAULT '',
      document_key TEXT,
      expires_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'pending_review',
      rejection_reason TEXT,
      reviewed_by INTEGER REFERENCES users(id),
      reviewed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_licenses_business_idx ON services_licenses(business_id);
CREATE INDEX IF NOT EXISTS services_licenses_status_idx ON services_licenses(status)`,
  });

  migrations.push({
    name: "services_portfolio_items.create",
    sql: `CREATE TABLE IF NOT EXISTS services_portfolio_items (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES services_staff(id) ON DELETE SET NULL,
      category_id INTEGER REFERENCES services_categories(id),
      title TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      media_type TEXT NOT NULL DEFAULT 'photo',
      media_url TEXT NOT NULL,
      thumbnail_url TEXT,
      before_url TEXT,
      after_url TEXT,
      price_reference_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      like_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_portfolio_business_idx ON services_portfolio_items(business_id);
CREATE INDEX IF NOT EXISTS services_portfolio_staff_idx ON services_portfolio_items(staff_id);
CREATE INDEX IF NOT EXISTS services_portfolio_status_idx ON services_portfolio_items(status)`,
  });

  migrations.push({
    name: "services_favorites.create",
    sql: `CREATE TABLE IF NOT EXISTS services_favorites (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER REFERENCES services_businesses(id) ON DELETE CASCADE,
      staff_id INTEGER REFERENCES services_staff(id) ON DELETE CASCADE,
      portfolio_item_id INTEGER REFERENCES services_portfolio_items(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_fav_user_biz_uniq ON services_favorites(user_id, business_id);
CREATE UNIQUE INDEX IF NOT EXISTS services_fav_user_staff_uniq ON services_favorites(user_id, staff_id);
CREATE UNIQUE INDEX IF NOT EXISTS services_fav_user_portfolio_uniq ON services_favorites(user_id, portfolio_item_id);
CREATE INDEX IF NOT EXISTS services_fav_user_idx ON services_favorites(user_id)`,
  });

  migrations.push({
    name: "services_reviews.create",
    sql: `CREATE TABLE IF NOT EXISTS services_reviews (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER NOT NULL REFERENCES services_bookings(id),
      business_id INTEGER NOT NULL REFERENCES services_businesses(id),
      staff_id INTEGER REFERENCES services_staff(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      overall_rating INTEGER NOT NULL,
      service_quality INTEGER,
      professionalism INTEGER,
      punctuality INTEGER,
      cleanliness INTEGER,
      comment TEXT NOT NULL DEFAULT '',
      photos TEXT[] NOT NULL DEFAULT '{}',
      owner_reply TEXT,
      owner_replied_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_reviews_booking_uniq ON services_reviews(booking_id);
CREATE INDEX IF NOT EXISTS services_reviews_business_idx ON services_reviews(business_id);
CREATE INDEX IF NOT EXISTS services_reviews_customer_idx ON services_reviews(customer_id);
CREATE INDEX IF NOT EXISTS services_reviews_status_idx ON services_reviews(status)`,
  });

  migrations.push({
    name: "services_reports.create",
    sql: `CREATE TABLE IF NOT EXISTS services_reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      business_id INTEGER REFERENCES services_businesses(id),
      staff_id INTEGER REFERENCES services_staff(id),
      review_id INTEGER REFERENCES services_reviews(id),
      portfolio_item_id INTEGER REFERENCES services_portfolio_items(id),
      booking_id INTEGER REFERENCES services_bookings(id),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_reports_status_idx ON services_reports(status);
CREATE INDEX IF NOT EXISTS services_reports_reporter_idx ON services_reports(reporter_id)`,
  });

  migrations.push({
    name: "services_promotions.create",
    sql: `CREATE TABLE IF NOT EXISTS services_promotions (
      id SERIAL PRIMARY KEY,
      business_id INTEGER REFERENCES services_businesses(id) ON DELETE CASCADE,
      promo_type TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      discount_percent INTEGER,
      discount_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      starts_at TIMESTAMPTZ,
      ends_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'disabled',
      is_sponsored BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_promotions_business_idx ON services_promotions(business_id);
CREATE INDEX IF NOT EXISTS services_promotions_status_idx ON services_promotions(status)`,
  });

  migrations.push({
    name: "services_country_availability.create",
    sql: `CREATE TABLE IF NOT EXISTS services_country_availability (
      id SERIAL PRIMARY KEY,
      country_code TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT FALSE,
      status TEXT NOT NULL DEFAULT 'under_review',
      notes TEXT NOT NULL DEFAULT '',
      updated_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_country_avail_uniq ON services_country_availability(country_code)`,
  });

  migrations.push({
    name: "services_country_ht_us_public_launch.v1",
    sql: `
INSERT INTO services_country_availability (country_code, enabled, status, notes)
VALUES
  ('HT', TRUE, 'approved', 'Public launch market for Flexa Services'),
  ('US', TRUE, 'approved', 'Public launch market for Flexa Services')
ON CONFLICT (country_code) DO UPDATE SET
  enabled = TRUE,
  status = 'approved',
  notes = COALESCE(NULLIF(services_country_availability.notes, ''), EXCLUDED.notes),
  updated_at = NOW();
`,
  });

  migrations.push({
    name: "services_settings.create",
    sql: `CREATE TABLE IF NOT EXISTS services_settings (
      id SERIAL PRIMARY KEY,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_settings_biz_key_uniq ON services_settings(business_id, key)`,
  });

  migrations.push({
    name: "services_audit_logs.create",
    sql: `CREATE TABLE IF NOT EXISTS services_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id),
      business_id INTEGER REFERENCES services_businesses(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_audit_actor_idx ON services_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS services_audit_business_idx ON services_audit_logs(business_id);
CREATE INDEX IF NOT EXISTS services_audit_action_idx ON services_audit_logs(action)`,
  });

  migrations.push({
    name: "services_notifications.create",
    sql: `CREATE TABLE IF NOT EXISTS services_notifications (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER REFERENCES services_businesses(id) ON DELETE SET NULL,
      booking_id INTEGER REFERENCES services_bookings(id) ON DELETE SET NULL,
      quote_id INTEGER REFERENCES services_quotes(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      href TEXT,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_notif_user_idx ON services_notifications(user_id);
CREATE INDEX IF NOT EXISTS services_notif_unread_idx ON services_notifications(user_id, is_read)`,
  });

  migrations.push({
    name: "services_recently_viewed.create",
    sql: `CREATE TABLE IF NOT EXISTS services_recently_viewed (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      business_id INTEGER NOT NULL REFERENCES services_businesses(id) ON DELETE CASCADE,
      viewed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_recent_user_biz_uniq ON services_recently_viewed(user_id, business_id);
CREATE INDEX IF NOT EXISTS services_recent_user_idx ON services_recently_viewed(user_id)`,
  });

  migrations.push({
    name: "conversations.services_business_id.v1",
    sql: `
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS services_business_id INTEGER;
CREATE INDEX IF NOT EXISTS conversations_services_business_id_idx ON conversations(services_business_id);
`,
  });

  migrations.push({
    name: "services_businesses.service_domain.v1",
    sql: `
ALTER TABLE services_businesses ADD COLUMN IF NOT EXISTS service_domain TEXT NOT NULL DEFAULT 'local';
CREATE INDEX IF NOT EXISTS services_businesses_service_domain_idx ON services_businesses(service_domain);
`,
  });

  /* ── Flexa Services SAFETY ─────────────────────────────────────────────── */
  migrations.push({
    name: "services_bookings.safety_columns.v1",
    sql: `
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS booking_ref TEXT;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS expected_end_at TIMESTAMPTZ;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS actual_start_at TIMESTAMPTZ;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS on_the_way_at TIMESTAMPTZ;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS dispute_opened_at TIMESTAMPTZ;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS customer_kyc_required BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS customer_verified_at_booking TIMESTAMPTZ;
ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS professional_verified_at_booking TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS services_bookings_booking_ref_uniq ON services_bookings(booking_ref) WHERE booking_ref IS NOT NULL;
`,
  });

  migrations.push({
    name: "services_bookings.status_rename_backfill.v1",
    sql: `
UPDATE services_bookings SET status = 'requested' WHERE status = 'pending_confirmation';
UPDATE services_bookings SET status = 'arrived' WHERE status = 'checked_in';
UPDATE services_bookings SET status = 'cancelled' WHERE status IN ('cancelled_by_customer', 'cancelled_by_business');
UPDATE services_bookings SET expected_end_at = ends_at WHERE expected_end_at IS NULL AND ends_at IS NOT NULL;
`,
  });

  migrations.push({
    name: "services_booking_pins.create",
    sql: `CREATE TABLE IF NOT EXISTS services_booking_pins (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER NOT NULL REFERENCES services_bookings(id) ON DELETE CASCADE,
      pin_type TEXT NOT NULL,
      pin_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ,
      used_by INTEGER REFERENCES users(id),
      invalidated_at TIMESTAMPTZ,
      recovery_requested_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_booking_pins_booking_type_uniq ON services_booking_pins(booking_id, pin_type);
CREATE INDEX IF NOT EXISTS services_booking_pins_booking_idx ON services_booking_pins(booking_id)`,
  });

  migrations.push({
    name: "services_safety_alerts.create",
    sql: `CREATE TABLE IF NOT EXISTS services_safety_alerts (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER REFERENCES services_bookings(id) ON DELETE SET NULL,
      type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      assigned_to INTEGER REFERENCES users(id),
      acknowledged_by INTEGER REFERENCES users(id),
      acknowledged_at TIMESTAMPTZ,
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TIMESTAMPTZ,
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_safety_alerts_booking_idx ON services_safety_alerts(booking_id);
CREATE INDEX IF NOT EXISTS services_safety_alerts_status_idx ON services_safety_alerts(status);
CREATE INDEX IF NOT EXISTS services_safety_alerts_type_idx ON services_safety_alerts(type);
CREATE INDEX IF NOT EXISTS services_safety_alerts_severity_idx ON services_safety_alerts(severity)`,
  });

  migrations.push({
    name: "services_incidents.create",
    sql: `CREATE TABLE IF NOT EXISTS services_incidents (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER REFERENCES services_bookings(id) ON DELETE SET NULL,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      reporter_role TEXT NOT NULL,
      type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'medium',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      assigned_to INTEGER REFERENCES users(id),
      resolution TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ
    );
CREATE INDEX IF NOT EXISTS services_incidents_booking_idx ON services_incidents(booking_id);
CREATE INDEX IF NOT EXISTS services_incidents_status_idx ON services_incidents(status);
CREATE INDEX IF NOT EXISTS services_incidents_reporter_idx ON services_incidents(reporter_id)`,
  });

  migrations.push({
    name: "services_trusted_contacts.create",
    sql: `CREATE TABLE IF NOT EXISTS services_trusted_contacts (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      relationship TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_trusted_contacts_user_idx ON services_trusted_contacts(user_id)`,
  });

  migrations.push({
    name: "services_live_location_sessions.create",
    sql: `CREATE TABLE IF NOT EXISTS services_live_location_sessions (
      id SERIAL PRIMARY KEY,
      booking_id INTEGER NOT NULL REFERENCES services_bookings(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      consent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ended_at TIMESTAMPTZ,
      last_lat REAL,
      last_lng REAL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS services_live_loc_booking_user_uniq ON services_live_location_sessions(booking_id, user_id);
CREATE INDEX IF NOT EXISTS services_live_loc_booking_idx ON services_live_location_sessions(booking_id);
CREATE INDEX IF NOT EXISTS services_live_loc_user_idx ON services_live_location_sessions(user_id)`,
  });

  migrations.push({
    name: "services_safety_audit_logs.create",
    sql: `CREATE TABLE IF NOT EXISTS services_safety_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS services_safety_audit_actor_idx ON services_safety_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS services_safety_audit_action_idx ON services_safety_audit_logs(action);
CREATE INDEX IF NOT EXISTS services_safety_audit_entity_idx ON services_safety_audit_logs(entity_type, entity_id)`,
  });

  // ── Gemini AI production: usage columns, search intelligence, digital services ─
  migrations.push({
    name: "flexa_ai_usage.gemini_columns_v1",
    sql: `ALTER TABLE flexa_ai_usage ADD COLUMN IF NOT EXISTS input_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE flexa_ai_usage ADD COLUMN IF NOT EXISTS output_tokens INTEGER NOT NULL DEFAULT 0;
ALTER TABLE flexa_ai_usage ADD COLUMN IF NOT EXISTS success BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE flexa_ai_usage ADD COLUMN IF NOT EXISTS feature TEXT;
ALTER TABLE flexa_ai_usage ADD COLUMN IF NOT EXISTS estimated_cost_usd REAL NOT NULL DEFAULT 0`,
  });
  migrations.push({
    name: "search_analytics.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS search_analytics (
      id SERIAL PRIMARY KEY,
      user_id INTEGER,
      query TEXT NOT NULL,
      module TEXT,
      country TEXT,
      result_count INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'search',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS search_analytics_query_idx ON search_analytics(query);
CREATE INDEX IF NOT EXISTS search_analytics_module_idx ON search_analytics(module);
CREATE INDEX IF NOT EXISTS search_analytics_created_idx ON search_analytics(created_at DESC);
CREATE INDEX IF NOT EXISTS search_analytics_zero_idx ON search_analytics(result_count) WHERE result_count = 0`,
  });
  migrations.push({
    name: "ai_runtime_settings.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS ai_runtime_settings (
      id INTEGER PRIMARY KEY DEFAULT 1,
      ai_enabled BOOLEAN,
      notes TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by INTEGER
    )`,
  });
  migrations.push({
    name: "digital_freelancer_profiles.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_freelancer_profiles (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL,
      headline TEXT,
      bio TEXT NOT NULL DEFAULT '',
      skills TEXT[] NOT NULL DEFAULT '{}',
      languages TEXT[] NOT NULL DEFAULT '{}',
      country TEXT,
      portfolio_urls TEXT[] NOT NULL DEFAULT '{}',
      avatar_url TEXT,
      is_public BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "digital_service_listings.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_listings (
      id SERIAL PRIMARY KEY,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category TEXT,
      subcategory TEXT,
      keywords TEXT[] NOT NULL DEFAULT '{}',
      cover_image TEXT,
      gallery TEXT[] NOT NULL DEFAULT '{}',
      country TEXT,
      language TEXT NOT NULL DEFAULT 'en',
      status TEXT NOT NULL DEFAULT 'draft',
      checkout_enabled BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS digital_service_listings_seller_idx ON digital_service_listings(seller_id);
CREATE INDEX IF NOT EXISTS digital_service_listings_status_idx ON digital_service_listings(status)`,
  });
  migrations.push({
    name: "digital_service_packages.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_packages (
      id SERIAL PRIMARY KEY,
      listing_id INTEGER NOT NULL REFERENCES digital_service_listings(id) ON DELETE CASCADE,
      tier TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      delivery_days INTEGER NOT NULL DEFAULT 3,
      revisions INTEGER NOT NULL DEFAULT 1,
      features TEXT[] NOT NULL DEFAULT '{}',
      UNIQUE(listing_id, tier)
    )`,
  });
  migrations.push({
    name: "digital_custom_offers.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_custom_offers (
      id SERIAL PRIMARY KEY,
      listing_id INTEGER REFERENCES digital_service_listings(id) ON DELETE SET NULL,
      seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      delivery_days INTEGER NOT NULL DEFAULT 7,
      revisions INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`,
  });
  migrations.push({
    name: "digital_service_orders.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_orders (
      id SERIAL PRIMARY KEY,
      listing_id INTEGER REFERENCES digital_service_listings(id) ON DELETE SET NULL,
      package_id INTEGER REFERENCES digital_service_packages(id) ON DELETE SET NULL,
      offer_id INTEGER REFERENCES digital_custom_offers(id) ON DELETE SET NULL,
      seller_id INTEGER NOT NULL REFERENCES users(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'pending_payment',
      amount_cents INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      delivery_deadline TIMESTAMPTZ,
      revisions_remaining INTEGER NOT NULL DEFAULT 0,
      requirements TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS digital_service_orders_buyer_idx ON digital_service_orders(buyer_id);
CREATE INDEX IF NOT EXISTS digital_service_orders_seller_idx ON digital_service_orders(seller_id)`,
  });
  migrations.push({
    name: "digital_service_orders.accounting_v1",
    sql: `ALTER TABLE digital_service_orders
      ADD COLUMN IF NOT EXISTS request_key TEXT,
      ADD COLUMN IF NOT EXISTS commission_cents INTEGER,
      ADD COLUMN IF NOT EXISTS seller_net_cents INTEGER,
      ADD COLUMN IF NOT EXISTS invoice_conversation_id INTEGER,
      ADD COLUMN IF NOT EXISTS invoice_sent_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS invoice_expires_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS digital_service_orders_request_idx
  ON digital_service_orders (buyer_id, request_key) WHERE request_key IS NOT NULL`,
  });
  migrations.push({
    name: "digital_service_settlements.create_v1",
    sql: `ALTER TABLE digital_service_orders
      ADD COLUMN IF NOT EXISTS buyer_accepted_at TIMESTAMPTZ;
    CREATE TABLE IF NOT EXISTS digital_service_settlements (
      order_id INTEGER PRIMARY KEY REFERENCES digital_service_orders(id) ON DELETE RESTRICT,
      seller_id INTEGER NOT NULL REFERENCES users(id),
      route TEXT,
      country TEXT,
      amount_cents INTEGER,
      currency TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held',
      stripe_destination TEXT,
      stripe_transfer_id TEXT UNIQUE,
      last_error TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS digital_service_settlements_status_idx
      ON digital_service_settlements(status, created_at)`,
  });
  migrations.push({
    name: "digital_service_reviews.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_reviews (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES digital_service_orders(id) ON DELETE CASCADE,
      listing_id INTEGER REFERENCES digital_service_listings(id) ON DELETE SET NULL,
      reviewer_id INTEGER NOT NULL REFERENCES users(id),
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(order_id, reviewer_id)
    )`,
  });
  migrations.push({
    name: "digital_service_disputes.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_disputes (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES digital_service_orders(id) ON DELETE CASCADE,
      opened_by INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      resolution TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      resolved_at TIMESTAMPTZ
    )`,
  });
  migrations.push({
    name: "digital_service_files.create_v1",
    sql: `CREATE TABLE IF NOT EXISTS digital_service_files (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES digital_service_orders(id) ON DELETE CASCADE,
      uploaded_by INTEGER NOT NULL REFERENCES users(id),
      object_path TEXT NOT NULL,
      file_name TEXT NOT NULL,
      mime_type TEXT,
      byte_size INTEGER,
      kind TEXT NOT NULL DEFAULT 'delivery',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS digital_service_files_order_idx ON digital_service_files(order_id)`
  });

  /* ── Flexa Auto Parts + Smart Scan ─────────────────────────────────────── */
  migrations.push({
    name: "autoparts_categories.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_categories (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL,
      name_en TEXT NOT NULL,
      name_fr TEXT,
      name_ht TEXT,
      name_es TEXT,
      image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS autoparts_categories_slug_uniq ON autoparts_categories(slug);
CREATE INDEX IF NOT EXISTS autoparts_categories_active_idx ON autoparts_categories(is_active)`,
  });

  migrations.push({
    name: "autoparts_stores.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_stores (
      id SERIAL PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      slug TEXT,
      description TEXT NOT NULL DEFAULT '',
      business_type TEXT NOT NULL DEFAULT 'parts_shop',
      legal_name TEXT,
      tax_id TEXT,
      phone TEXT,
      email TEXT,
      whatsapp TEXT,
      country TEXT NOT NULL,
      region TEXT,
      city TEXT NOT NULL,
      street_address TEXT NOT NULL DEFAULT '',
      postal_code TEXT,
      latitude REAL,
      longitude REAL,
      logo_url TEXT,
      cover_url TEXT,
      photos JSONB NOT NULL DEFAULT '[]'::jsonb,
      docs_private_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
      hours JSONB NOT NULL DEFAULT '{}'::jsonb,
      offers_delivery BOOLEAN NOT NULL DEFAULT FALSE,
      offers_pickup BOOLEAN NOT NULL DEFAULT TRUE,
      payment_methods JSONB NOT NULL DEFAULT '[]'::jsonb,
      status TEXT NOT NULL DEFAULT 'draft',
      verified BOOLEAN NOT NULL DEFAULT FALSE,
      verified_at TIMESTAMPTZ,
      admin_notes TEXT,
      rejection_reason TEXT,
      terms_accepted_at TIMESTAMPTZ,
      avg_rating REAL NOT NULL DEFAULT 0,
      rating_count INTEGER NOT NULL DEFAULT 0,
      profile_views INTEGER NOT NULL DEFAULT 0,
      published_at TIMESTAMPTZ,
      suspended_at TIMESTAMPTZ,
      suspension_reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_stores_owner_idx ON autoparts_stores(owner_id);
CREATE INDEX IF NOT EXISTS autoparts_stores_country_idx ON autoparts_stores(country);
CREATE INDEX IF NOT EXISTS autoparts_stores_status_idx ON autoparts_stores(status);
CREATE INDEX IF NOT EXISTS autoparts_stores_city_idx ON autoparts_stores(city);
CREATE INDEX IF NOT EXISTS autoparts_stores_slug_idx ON autoparts_stores(slug)`,
  });

  migrations.push({
    name: "autoparts_store_documents.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_store_documents (
      id SERIAL PRIMARY KEY,
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id) ON DELETE CASCADE,
      doc_type TEXT NOT NULL,
      private_key TEXT NOT NULL,
      file_name TEXT,
      mime_type TEXT,
      uploaded_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_store_docs_store_idx ON autoparts_store_documents(store_id);
CREATE INDEX IF NOT EXISTS autoparts_store_docs_type_idx ON autoparts_store_documents(doc_type)`,
  });

  migrations.push({
    name: "autoparts_catalog_products.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_catalog_products (
      id SERIAL PRIMARY KEY,
      canonical_name TEXT NOT NULL,
      brand TEXT,
      description TEXT NOT NULL DEFAULT '',
      category_id INTEGER REFERENCES autoparts_categories(id) ON DELETE SET NULL,
      specs JSONB NOT NULL DEFAULT '{}'::jsonb,
      image_url TEXT,
      verification_status TEXT NOT NULL DEFAULT 'unverified',
      provenance TEXT NOT NULL DEFAULT 'merchant',
      created_by INTEGER REFERENCES users(id),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_catalog_products_category_idx ON autoparts_catalog_products(category_id);
CREATE INDEX IF NOT EXISTS autoparts_catalog_products_brand_idx ON autoparts_catalog_products(brand);
CREATE INDEX IF NOT EXISTS autoparts_catalog_products_verification_idx ON autoparts_catalog_products(verification_status);
CREATE INDEX IF NOT EXISTS autoparts_catalog_products_name_idx ON autoparts_catalog_products(canonical_name)`,
  });

  migrations.push({
    name: "autoparts_catalog_identifiers.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_catalog_identifiers (
      id SERIAL PRIMARY KEY,
      catalog_product_id INTEGER NOT NULL REFERENCES autoparts_catalog_products(id) ON DELETE CASCADE,
      id_type TEXT NOT NULL,
      value TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_catalog_ids_product_idx ON autoparts_catalog_identifiers(catalog_product_id);
CREATE UNIQUE INDEX IF NOT EXISTS autoparts_catalog_ids_type_value_uniq ON autoparts_catalog_identifiers(id_type, value)`,
  });

  migrations.push({
    name: "autoparts_listings.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_listings (
      id SERIAL PRIMARY KEY,
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id) ON DELETE CASCADE,
      catalog_product_id INTEGER REFERENCES autoparts_catalog_products(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      brand TEXT,
      oem TEXT,
      category_id INTEGER REFERENCES autoparts_categories(id) ON DELETE SET NULL,
      price_minor INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'USD',
      quantity INTEGER NOT NULL DEFAULT 0,
      condition TEXT NOT NULL DEFAULT 'new',
      warranty TEXT,
      photos JSONB NOT NULL DEFAULT '[]'::jsonb,
      status TEXT NOT NULL DEFAULT 'draft',
      offers_delivery BOOLEAN NOT NULL DEFAULT FALSE,
      offers_pickup BOOLEAN NOT NULL DEFAULT TRUE,
      country TEXT,
      city TEXT,
      published_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_listings_store_idx ON autoparts_listings(store_id);
CREATE INDEX IF NOT EXISTS autoparts_listings_catalog_idx ON autoparts_listings(catalog_product_id);
CREATE INDEX IF NOT EXISTS autoparts_listings_status_idx ON autoparts_listings(status);
CREATE INDEX IF NOT EXISTS autoparts_listings_country_idx ON autoparts_listings(country);
CREATE INDEX IF NOT EXISTS autoparts_listings_oem_idx ON autoparts_listings(oem)`,
  });

  migrations.push({
    name: "autoparts_fitment.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_fitment (
      id SERIAL PRIMARY KEY,
      catalog_product_id INTEGER NOT NULL REFERENCES autoparts_catalog_products(id) ON DELETE CASCADE,
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      year_from INTEGER,
      year_to INTEGER,
      engine TEXT,
      trim TEXT,
      transmission TEXT,
      drivetrain TEXT,
      status TEXT NOT NULL DEFAULT 'unknown',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_fitment_product_idx ON autoparts_fitment(catalog_product_id);
CREATE INDEX IF NOT EXISTS autoparts_fitment_make_model_idx ON autoparts_fitment(make, model);
CREATE INDEX IF NOT EXISTS autoparts_fitment_status_idx ON autoparts_fitment(status)`,
  });

  migrations.push({
    name: "autoparts_garage_vehicles.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_garage_vehicles (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      make TEXT NOT NULL,
      model TEXT NOT NULL,
      year INTEGER,
      engine TEXT,
      trim TEXT,
      transmission TEXT,
      drivetrain TEXT,
      nickname TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_garage_user_idx ON autoparts_garage_vehicles(user_id);
CREATE INDEX IF NOT EXISTS autoparts_garage_make_model_idx ON autoparts_garage_vehicles(make, model)`,
  });

  migrations.push({
    name: "autoparts_garage_vehicles.vin.v1",
    sql: `ALTER TABLE autoparts_garage_vehicles ADD COLUMN IF NOT EXISTS vin TEXT`,
  });

  migrations.push({
    name: "autoparts_part_requests.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_part_requests (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      garage_vehicle_id INTEGER REFERENCES autoparts_garage_vehicles(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      oem TEXT,
      brand TEXT,
      category_id INTEGER REFERENCES autoparts_categories(id) ON DELETE SET NULL,
      make TEXT,
      model TEXT,
      year INTEGER,
      country TEXT,
      city TEXT,
      photos JSONB NOT NULL DEFAULT '[]'::jsonb,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_part_requests_user_idx ON autoparts_part_requests(user_id);
CREATE INDEX IF NOT EXISTS autoparts_part_requests_status_idx ON autoparts_part_requests(status);
CREATE INDEX IF NOT EXISTS autoparts_part_requests_country_idx ON autoparts_part_requests(country)`,
  });

  migrations.push({
    name: "autoparts_part_offers.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_part_offers (
      id SERIAL PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES autoparts_part_requests(id) ON DELETE CASCADE,
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id) ON DELETE CASCADE,
      merchant_id INTEGER NOT NULL REFERENCES users(id),
      listing_id INTEGER REFERENCES autoparts_listings(id) ON DELETE SET NULL,
      message TEXT NOT NULL DEFAULT '',
      price_minor INTEGER,
      currency TEXT NOT NULL DEFAULT 'USD',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_part_offers_request_idx ON autoparts_part_offers(request_id);
CREATE INDEX IF NOT EXISTS autoparts_part_offers_store_idx ON autoparts_part_offers(store_id);
CREATE INDEX IF NOT EXISTS autoparts_part_offers_status_idx ON autoparts_part_offers(status)`,
  });

  migrations.push({
    name: "smart_scan_events.create",
    sql: `CREATE TABLE IF NOT EXISTS smart_scan_events (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      mode TEXT NOT NULL,
      raw_payload TEXT,
      result JSONB NOT NULL DEFAULT '{}'::jsonb,
      match_type TEXT,
      country TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS smart_scan_events_user_idx ON smart_scan_events(user_id);
CREATE INDEX IF NOT EXISTS smart_scan_events_mode_idx ON smart_scan_events(mode);
CREATE INDEX IF NOT EXISTS smart_scan_events_created_idx ON smart_scan_events(created_at)`,
  });

  migrations.push({
    name: "smart_scan_external_cache.create",
    sql: `CREATE TABLE IF NOT EXISTS smart_scan_external_cache (
      id SERIAL PRIMARY KEY,
      provider TEXT NOT NULL,
      query_key TEXT NOT NULL,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS smart_scan_ext_cache_provider_key_uniq ON smart_scan_external_cache(provider, query_key);
CREATE INDEX IF NOT EXISTS smart_scan_ext_cache_expires_idx ON smart_scan_external_cache(expires_at)`,
  });

  migrations.push({
    name: "autoparts_admin_audit_logs.create",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_admin_audit_logs (
      id SERIAL PRIMARY KEY,
      actor_id INTEGER REFERENCES users(id),
      action TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      meta JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_admin_audit_actor_idx ON autoparts_admin_audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS autoparts_admin_audit_action_idx ON autoparts_admin_audit_logs(action);
CREATE INDEX IF NOT EXISTS autoparts_admin_audit_entity_idx ON autoparts_admin_audit_logs(entity_type, entity_id)`
  });

  migrations.push({
    name: "autoparts_stores.seller_onboarding_profile.v1",
    sql: `ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS specialties JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS vehicle_brands JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS vehicle_types JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS parts_conditions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS onboarding_step INTEGER NOT NULL DEFAULT 1;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS privacy_consent_at TIMESTAMPTZ;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS subscription_plan TEXT NOT NULL DEFAULT 'free_trial';
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS subscription_trial_started_at TIMESTAMPTZ;
ALTER TABLE autoparts_stores ADD COLUMN IF NOT EXISTS subscription_grace_ends_at TIMESTAMPTZ`,
  });

  // Auto Parts Market chat — nullable refs on conversations (never reuse marketplace listing_id).
  migrations.push({
    name: "conversations.autoparts_refs.v1",
    sql: `ALTER TABLE conversations ADD COLUMN IF NOT EXISTS autoparts_listing_id INTEGER;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS autoparts_store_id INTEGER;
CREATE INDEX IF NOT EXISTS conversations_autoparts_listing_id_idx ON conversations(autoparts_listing_id);
CREATE INDEX IF NOT EXISTS conversations_autoparts_store_id_idx ON conversations(autoparts_store_id);
CREATE UNIQUE INDEX IF NOT EXISTS conversations_autoparts_buyer_seller_listing_uniq
  ON conversations (buyer_id, seller_id, autoparts_listing_id)
  WHERE conversation_type = 'autoparts' AND autoparts_listing_id IS NOT NULL`,
  });

  // Autoparts Pro Max — orders, favorites, reviews, reports + Livrezon delivery link.
  migrations.push({
    name: "autoparts_orders.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_orders (
      id SERIAL PRIMARY KEY,
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      seller_id INTEGER NOT NULL REFERENCES users(id),
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id),
      listing_id INTEGER NOT NULL REFERENCES autoparts_listings(id),
      offer_id INTEGER REFERENCES autoparts_part_offers(id) ON DELETE SET NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price_minor INTEGER NOT NULL,
      total_minor INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      stripe_payment_intent_id TEXT,
      status TEXT NOT NULL DEFAULT 'awaiting_payment',
      fulfillment_mode TEXT NOT NULL DEFAULT 'pickup',
      carrier TEXT,
      tracking_number TEXT,
      shipping_name TEXT,
      shipping_phone TEXT,
      shipping_city TEXT,
      shipping_address TEXT,
      shipping_region TEXT,
      shipping_postal TEXT,
      listing_country TEXT,
      delivery_id INTEGER,
      buyer_note TEXT,
      paid_at TIMESTAMPTZ,
      shipped_at TIMESTAMPTZ,
      delivered_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_orders_buyer_idx ON autoparts_orders(buyer_id);
CREATE INDEX IF NOT EXISTS autoparts_orders_seller_idx ON autoparts_orders(seller_id);
CREATE INDEX IF NOT EXISTS autoparts_orders_store_idx ON autoparts_orders(store_id);
CREATE INDEX IF NOT EXISTS autoparts_orders_listing_idx ON autoparts_orders(listing_id);
CREATE INDEX IF NOT EXISTS autoparts_orders_status_idx ON autoparts_orders(status);
CREATE INDEX IF NOT EXISTS autoparts_orders_payment_idx ON autoparts_orders(payment_status);
CREATE INDEX IF NOT EXISTS autoparts_orders_stripe_pi_idx ON autoparts_orders(stripe_payment_intent_id)`,
  });

  migrations.push({
    name: "autoparts_favorites.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_favorites (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS autoparts_fav_user_store_uniq ON autoparts_favorites(user_id, store_id);
CREATE INDEX IF NOT EXISTS autoparts_fav_user_idx ON autoparts_favorites(user_id);
CREATE INDEX IF NOT EXISTS autoparts_fav_store_idx ON autoparts_favorites(store_id)`,
  });

  migrations.push({
    name: "autoparts_reviews.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_reviews (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES autoparts_orders(id),
      store_id INTEGER NOT NULL REFERENCES autoparts_stores(id),
      listing_id INTEGER NOT NULL REFERENCES autoparts_listings(id),
      customer_id INTEGER NOT NULL REFERENCES users(id),
      overall_rating INTEGER NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      owner_reply TEXT,
      owner_replied_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS autoparts_reviews_order_uniq ON autoparts_reviews(order_id);
CREATE INDEX IF NOT EXISTS autoparts_reviews_store_idx ON autoparts_reviews(store_id);
CREATE INDEX IF NOT EXISTS autoparts_reviews_listing_idx ON autoparts_reviews(listing_id);
CREATE INDEX IF NOT EXISTS autoparts_reviews_customer_idx ON autoparts_reviews(customer_id);
CREATE INDEX IF NOT EXISTS autoparts_reviews_status_idx ON autoparts_reviews(status)`,
  });

  migrations.push({
    name: "autoparts_reports.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS autoparts_reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      store_id INTEGER REFERENCES autoparts_stores(id),
      listing_id INTEGER REFERENCES autoparts_listings(id),
      review_id INTEGER REFERENCES autoparts_reviews(id),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS autoparts_reports_status_idx ON autoparts_reports(status);
CREATE INDEX IF NOT EXISTS autoparts_reports_reporter_idx ON autoparts_reports(reporter_id)`,
  });

  migrations.push({
    name: "deliveries.autoparts_order_id.v1",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS autoparts_order_id INTEGER;
CREATE INDEX IF NOT EXISTS deliveries_autoparts_order_id_idx ON deliveries(autoparts_order_id)`,
  });

  // Wholesale Pro Max — fulfillment / Livrezon / reviews / reports.
  migrations.push({
    name: "wholesale_orders.fulfillment.v1",
    sql: `ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS fulfillment_mode TEXT NOT NULL DEFAULT 'pickup';
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS carrier TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS tracking_number TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_name TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_phone TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_city TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_address TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_region TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_postal TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS listing_country TEXT;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS delivery_id INTEGER;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ`,
  });

  migrations.push({
    name: "wholesale_reviews.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_reviews (
      id SERIAL PRIMARY KEY,
      order_id INTEGER NOT NULL REFERENCES wholesale_orders(id),
      seller_id INTEGER NOT NULL REFERENCES users(id),
      buyer_id INTEGER NOT NULL REFERENCES users(id),
      product_id INTEGER REFERENCES wholesale_products(id) ON DELETE SET NULL,
      overall_rating INTEGER NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      owner_reply TEXT,
      owner_replied_at TIMESTAMPTZ,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE UNIQUE INDEX IF NOT EXISTS wholesale_reviews_order_uniq ON wholesale_reviews(order_id);
CREATE INDEX IF NOT EXISTS wholesale_reviews_seller_idx ON wholesale_reviews(seller_id);
CREATE INDEX IF NOT EXISTS wholesale_reviews_buyer_idx ON wholesale_reviews(buyer_id);
CREATE INDEX IF NOT EXISTS wholesale_reviews_product_idx ON wholesale_reviews(product_id);
CREATE INDEX IF NOT EXISTS wholesale_reviews_status_idx ON wholesale_reviews(status)`,
  });

  migrations.push({
    name: "wholesale_reports.create.v1",
    sql: `CREATE TABLE IF NOT EXISTS wholesale_reports (
      id SERIAL PRIMARY KEY,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      seller_id INTEGER REFERENCES users(id),
      product_id INTEGER REFERENCES wholesale_products(id),
      review_id INTEGER REFERENCES wholesale_reviews(id),
      order_id INTEGER REFERENCES wholesale_orders(id),
      reason TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      resolved_by INTEGER REFERENCES users(id),
      resolved_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
CREATE INDEX IF NOT EXISTS wholesale_reports_status_idx ON wholesale_reports(status);
CREATE INDEX IF NOT EXISTS wholesale_reports_reporter_idx ON wholesale_reports(reporter_id)`,
  });

  migrations.push({
    name: "deliveries.wholesale_order_id.v1",
    sql: `ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS wholesale_order_id INTEGER;
CREATE INDEX IF NOT EXISTS deliveries_wholesale_order_id_idx ON deliveries(wholesale_order_id)`,
  });

  // Promo codes — schema existed in drizzle but had no startup CREATE (admin list 500).
  migrations.push({
    name: "promo_codes.create_table.v1",
    sql: `CREATE TABLE IF NOT EXISTS promo_codes (
      id serial PRIMARY KEY,
      code text NOT NULL UNIQUE,
      discount_type text NOT NULL DEFAULT 'percent',
      discount_value real NOT NULL,
      min_order_value real NOT NULL DEFAULT 0,
      max_uses integer,
      uses_count integer NOT NULL DEFAULT 0,
      max_uses_per_user integer NOT NULL DEFAULT 1,
      expires_at timestamptz,
      active boolean NOT NULL DEFAULT true,
      description text,
      created_by integer REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    );
CREATE TABLE IF NOT EXISTS promo_code_uses (
      id serial PRIMARY KEY,
      code_id integer NOT NULL REFERENCES promo_codes(id),
      user_id integer NOT NULL REFERENCES users(id),
      transaction_id integer,
      discount_amount real NOT NULL,
      original_price real NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
CREATE INDEX IF NOT EXISTS promo_code_uses_code_id_idx ON promo_code_uses(code_id);
CREATE INDEX IF NOT EXISTS promo_code_uses_user_id_idx ON promo_code_uses(user_id)`,
  });

  // Séduire Beauty — DB-level overlap protection (btree_gist exclusion) + reservation index.
  // Soft holds use advisory locks + expireAbandonedBeautyAppointments; exclusion is the hard stop.
  migrations.push({
    name: "beauty_appointments.no_overlap_exclusion.v1",
    sql: `CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'beauty_appointments_pro_no_overlap'
  ) THEN
    ALTER TABLE beauty_appointments
      ADD CONSTRAINT beauty_appointments_pro_no_overlap
      EXCLUDE USING gist (
        professional_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
      )
      WHERE (
        professional_id IS NOT NULL
        AND status IN (
          'pending_confirmation',
          'confirmed',
          'checked_in',
          'in_progress',
          'rescheduled'
        )
      );
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS beauty_appointments_reservation_expires_idx
  ON beauty_appointments (reservation_expires_at)
  WHERE reservation_expires_at IS NOT NULL
    AND status = 'pending_confirmation';
CREATE INDEX IF NOT EXISTS beauty_appt_res_pro_range_idx
  ON beauty_appointment_reservations (professional_id, starts_at, ends_at, expires_at)
  WHERE professional_id IS NOT NULL`,
  });

  // Flexa Release Gate — music copyright / AudD (no-match ≠ ownership).
  migrations.push({
    name: "music_copyright.release_gate.v1",
    sql: `ALTER TABLE music_tracks
      ADD COLUMN IF NOT EXISTS rights_attested_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS rights_attestation_text TEXT,
      ADD COLUMN IF NOT EXISTS license_doc_url TEXT,
      ADD COLUMN IF NOT EXISTS audd_last_status TEXT,
      ADD COLUMN IF NOT EXISTS audd_last_scanned_at TIMESTAMPTZ;
ALTER TABLE music_tracks ALTER COLUMN copyright_status SET DEFAULT 'unverified';
CREATE TABLE IF NOT EXISTS music_copyright_scans (
  id SERIAL PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'audd',
  result_status TEXT NOT NULL,
  matched_artist TEXT,
  matched_title TEXT,
  raw_json JSONB,
  note TEXT,
  scanned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS music_copyright_scans_track_idx
  ON music_copyright_scans(track_id, created_at DESC);
CREATE TABLE IF NOT EXISTS music_copyright_disputes (
  id SERIAL PRIMARY KEY,
  track_id INTEGER NOT NULL REFERENCES music_tracks(id) ON DELETE CASCADE,
  opened_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('contestation','takedown','report')),
  reason TEXT NOT NULL,
  evidence_url TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  resolution_note TEXT,
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS music_copyright_disputes_track_idx
  ON music_copyright_disputes(track_id, status)`,
  });

  // Flexa Music — Independent Artist Licensing Agreement v1.0
  migrations.push({
    name: "music_artist_agreements.v1",
    sql: `CREATE TABLE IF NOT EXISTS music_artist_agreements (
  id SERIAL PRIMARY KEY,
  agreement_id TEXT NOT NULL UNIQUE,
  verification_id TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contract_version TEXT NOT NULL DEFAULT '1.0',
  effective_date DATE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  artist_legal_name TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  artist_email TEXT NOT NULL,
  artist_country TEXT NOT NULL,
  artist_address TEXT,
  artist_account_id INTEGER NOT NULL,
  artist_signature TEXT NOT NULL,
  signature_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  flexa_representative TEXT NOT NULL DEFAULT 'Flexa Technology LLC',
  flexa_signature TEXT NOT NULL,
  rendered_body TEXT NOT NULL,
  integrity_hash TEXT NOT NULL,
  consent_records JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  terminated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS music_artist_agreements_user_idx
  ON music_artist_agreements(user_id, status, expires_at DESC);
CREATE TABLE IF NOT EXISTS music_agreement_recordings (
  id SERIAL PRIMARY KEY,
  agreement_row_id INTEGER NOT NULL REFERENCES music_artist_agreements(id) ON DELETE CASCADE,
  track_id INTEGER REFERENCES music_tracks(id) ON DELETE SET NULL,
  track_title TEXT NOT NULL,
  artist_name TEXT NOT NULL,
  composer_name TEXT,
  producer_name TEXT,
  recording_owner TEXT,
  composition_owner TEXT,
  isrc TEXT,
  rights_document_ids TEXT,
  licensed_territory TEXT NOT NULL DEFAULT 'United States',
  audio_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS music_agreement_recordings_agreement_idx
  ON music_agreement_recordings(agreement_row_id);
CREATE INDEX IF NOT EXISTS music_agreement_recordings_track_idx
  ON music_agreement_recordings(track_id);
ALTER TABLE music_tracks
  ADD COLUMN IF NOT EXISTS artist_agreement_id INTEGER REFERENCES music_artist_agreements(id) ON DELETE SET NULL`,
  });

  migrations.push({ name: "module.seller_settlements.v1", sql: `
ALTER TABLE restaurant_reservations ADD COLUMN IF NOT EXISTS commission_base_minor INTEGER;
ALTER TABLE restaurant_reservations ADD COLUMN IF NOT EXISTS platform_commission_minor INTEGER;

CREATE TABLE IF NOT EXISTS module_seller_settlements (
  module TEXT NOT NULL CHECK (module IN ('wholesale','restaurant','restaurant_reservation','beauty','services','autoparts')),
  order_id INTEGER NOT NULL CHECK (order_id>0),
  buyer_id INTEGER NOT NULL REFERENCES users(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  country TEXT NOT NULL,
  route TEXT NOT NULL CHECK (route IN ('fm_wallet','stripe_connect')),
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  gross_minor INTEGER NOT NULL CHECK (gross_minor>0),
  commission_minor INTEGER NOT NULL CHECK (commission_minor>=0),
  seller_minor INTEGER NOT NULL CHECK (seller_minor>=0),
  source TEXT NOT NULL CHECK (source IN ('stripe','fm_card')),
  payment_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held','paid','review','cancelled')),
  stripe_destination TEXT,
  stripe_transfer_id TEXT UNIQUE,
  buyer_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (module,order_id),
  CHECK (buyer_id<>seller_id),
  CHECK (commission_minor+seller_minor=gross_minor),
  CHECK (source<>'fm_card' OR (module='wholesale' AND route='fm_wallet'))
);
CREATE INDEX IF NOT EXISTS module_seller_settlements_held_idx ON module_seller_settlements(status,created_at);
` });
  migrations.push({ name: "module.seller_recovery.v1", sql: `
ALTER TABLE module_seller_settlements DROP CONSTRAINT IF EXISTS module_seller_settlements_currency_check;
ALTER TABLE module_seller_settlements ADD CONSTRAINT module_seller_settlements_currency_check
 CHECK (currency ~ '^[A-Z]{3}$' AND (source<>'fm_card' OR currency='USD'));
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS settlement_gross_minor INTEGER;
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS settlement_seller_minor INTEGER;
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS stripe_charge_id TEXT;
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS recovery_pending INTEGER NOT NULL DEFAULT 0;
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS recovered_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE module_seller_settlements ADD COLUMN IF NOT EXISTS recovery_target_minor INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS module_seller_recovery_pending_idx ON module_seller_settlements(updated_at) WHERE recovery_pending=1;
` });
  migrations.push({ name: "delivery.force_reviews.v1", sql: forceReviewSchema });
  migrations.push({ name: "support.staff_alert_budget.v1", sql: supportAlertBudgetSchema });

  for (const m of migrations) {
    try {
      await db.execute(sql.raw(m.sql));
      applied++;
    } catch (err: any) {
      // Ignore "already exists" errors; log real failures as warnings
      if (!err?.message?.includes("already exists")) {
        logger.warn({ migration: m.name, err: err?.message }, "Migration warning");
        failed++;
      }
    }
  }

  // Legacy activation must respect the public Music suspension.
  if (musicEnabled()) {
    try {
      await db.execute(sql.raw("UPDATE music_tracks SET is_active = TRUE WHERE is_active = FALSE"));
      logger.info("Migration: activated all pending music tracks");
    } catch { /* non-fatal */ }
  }

  // Ongoing: backfill name-based referral codes (proper-case + 2 digits, e.g. "Samuel37").
  // Converts two old formats:
  //   1. Random FX codes:       ^FX[A-Z0-9]+      (e.g. FXBJU2EZ)
  //   2. Old all-caps + 3 dig:  ^[A-Z]{2,8}[0-9]{3}$ (e.g. SAMUEL247)
  // New codes look like Samuel37 — won't match either pattern, so this is idempotent.
  try {
    const { rows: oldCodeUsers } = await db.execute(sql.raw(
      `SELECT id, name, referral_code FROM users
       WHERE referral_code ~ '^FX[A-Z0-9]+'
          OR referral_code ~ '^[A-Z]{2,8}[0-9]{3}$'
       ORDER BY id`
    ));

    if (oldCodeUsers.length > 0) {
      logger.info({ count: oldCodeUsers.length }, "Migration: regenerating name-based referral codes");

      // Helper: name → base slug — proper case, e.g. "Samuel" (max 8 chars)
      const nameBase = (name: string): string => {
        const raw = String(name ?? "")
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z\s]/g, "").trim()
          .split(/\s+/)[0].slice(0, 8);
        return raw.length >= 2
          ? raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()
          : "Fm";
      };

      // Collect all existing codes so we can avoid collisions in-memory during the loop
      const { rows: existingRows } = await db.execute(sql.raw(
        `SELECT referral_code FROM users WHERE referral_code IS NOT NULL`
      ));
      const usedCodes = new Set(existingRows.map((r: any) => r.referral_code as string));

      let updated = 0;
      for (const row of oldCodeUsers as any[]) {
        const base = nameBase(row.name ?? "");
        let newCode: string | null = null;

        // Try up to 20 random 2-digit suffixes (10–99) → e.g. "Samuel37"
        for (let i = 0; i < 20; i++) {
          const suffix = String(Math.floor(10 + Math.random() * 90));
          const candidate = base + suffix;
          if (!usedCodes.has(candidate)) { newCode = candidate; break; }
        }

        if (!newCode) {
          // Absolute fallback: base + timestamp fragment
          newCode = base + Date.now().toString(36).slice(-2);
          while (usedCodes.has(newCode)) newCode = base + Date.now().toString(36).slice(-3);
        }

        // Atomic update — only touches this user, only if they still have the old code
        await db.execute(sql.raw(
          `UPDATE users SET referral_code = '${newCode}' WHERE id = ${row.id} AND referral_code = '${row.referral_code}'`
        ));
        usedCodes.delete(row.referral_code as string);
        usedCodes.add(newCode);
        updated++;
      }
      logger.info({ updated }, "Migration: name-based referral code backfill complete");
    }
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Migration: name-based referral code backfill failed (non-fatal)");
  }

  // One-time-ish: seed unique video-profile usernames from display names for users
  // that still lack a handle. Idempotent — only touches username IS NULL rows.
  try {
    const { rows: missing } = await db.execute(sql.raw(
      `SELECT id, name FROM users WHERE username IS NULL ORDER BY id LIMIT 5000`,
    ));
    if (missing.length > 0) {
      const { rows: existing } = await db.execute(sql.raw(
        `SELECT lower(username) AS u FROM users WHERE username IS NOT NULL`,
      ));
      const used = new Set(existing.map((r: any) => String(r.u)));
      const slug = (name: string, id: number): string => {
        const base = String(name ?? "")
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20);
        const root = base.length >= 3 ? base : `user${id}`;
        let candidate = root.slice(0, 30);
        if (!used.has(candidate) && candidate.length >= 3) return candidate;
        for (let i = 0; i < 40; i++) {
          const suffix = String(10 + Math.floor(Math.random() * 90));
          candidate = `${root.slice(0, 28)}${suffix}`.slice(0, 30);
          if (!used.has(candidate)) return candidate;
        }
        return `user${id}`;
      };
      let seeded = 0;
      for (const row of missing as any[]) {
        const candidate = slug(row.name ?? "", row.id);
        used.add(candidate);
        await db.execute(sql.raw(
          `UPDATE users SET username = '${candidate.replace(/'/g, "''")}' WHERE id = ${row.id} AND username IS NULL`,
        ));
        seeded++;
      }
      logger.info({ seeded }, "Migration: video username backfill complete");
    }
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Migration: video username backfill failed (non-fatal)");
  }

  // Haiti driver apply — distinct national ID + uncertain-doc flag + residential department
  try {
    await db.execute(sql.raw(`ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS photo_national_id text`));
    await db.execute(sql.raw(`ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS docs_need_review boolean NOT NULL DEFAULT false`));
    await db.execute(sql.raw(`ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS residential_department text`));
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS app_data_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT NOW()
      );
    `));
    // Mark legacy rows where the same URL was dual-written into selfie + holding-ID.
    // Keep photos; flag for admin verification of labels.
    await db.execute(sql.raw(`
      WITH claimed AS (
        INSERT INTO app_data_migrations (name)
        VALUES ('driver_apps_flag_uncertain_photos_v1')
        ON CONFLICT (name) DO NOTHING
        RETURNING name
      )
      UPDATE driver_applications da
         SET docs_need_review = true
        FROM claimed
       WHERE da.photo_national_id IS NULL
         AND da.photo_id_selfie IS NOT NULL
         AND da.face_photo_holding_id IS NOT NULL
         AND da.photo_id_selfie = da.face_photo_holding_id
         AND da.docs_need_review = false
    `));
    logger.info("Migration: driver application national-id columns + uncertain photo flags");
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Migration: driver national-id columns failed (non-fatal)");
  }

  // Data fix: Cordless Mattress Vacuum Cleaner was miscategorized under Electronics >
  // Accessories & Cables. Retarget to Appliances > Microwaves & Blenders (small-appliances),
  // the closest existing Appliances subcategory. Matches by title (and legacy id 4 when
  // title matches) — not a UI exception for listing id.
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS app_data_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT NOW()
      );
    `));
    await db.execute(sql.raw(`
      WITH claimed AS (
        INSERT INTO app_data_migrations (name)
        VALUES ('fix_vacuum_listing_appliances_v1')
        ON CONFLICT (name) DO NOTHING
        RETURNING name
      ),
      cats AS (
        SELECT
          (SELECT id FROM categories WHERE slug = 'appliances' AND parent_id IS NULL LIMIT 1) AS appliances_id,
          (SELECT c.id FROM categories c
             JOIN categories p ON p.id = c.parent_id
            WHERE c.slug = 'small-appliances' AND p.slug = 'appliances'
            LIMIT 1) AS small_appliances_id
      )
      UPDATE listings l
         SET category_id = cats.appliances_id,
             subcategory_id = cats.small_appliances_id
        FROM cats, claimed
       WHERE cats.appliances_id IS NOT NULL
         AND cats.small_appliances_id IS NOT NULL
         AND (
           (l.id = 4 AND l.title ILIKE '%Vacuum%Cleaner%')
           OR l.title ILIKE '%Cordless Mattress Vacuum Cleaner%'
         )
         AND (
           l.category_id IS DISTINCT FROM cats.appliances_id
           OR l.subcategory_id IS DISTINCT FROM cats.small_appliances_id
         )
    `));
    logger.info("Migration: vacuum listing category fix attempted (Appliances > small-appliances)");
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Migration: vacuum listing category fix failed (non-fatal)");
  }

  // Super Admin Control Center — secure password reset tokens + soft MFA enrollment.
  // Backward-compatible; does not lock out existing administrators.
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS admin_password_reset_tokens (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        admin_id integer NOT NULL REFERENCES users(id),
        token_hash text NOT NULL UNIQUE,
        request_id text NOT NULL,
        expires_at timestamptz NOT NULL,
        used_at timestamptz,
        revoked_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS admin_password_reset_tokens_user_idx
        ON admin_password_reset_tokens(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS admin_password_reset_tokens_hash_idx
        ON admin_password_reset_tokens(token_hash);

      CREATE TABLE IF NOT EXISTS admin_mfa_secrets (
        user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        secret_encrypted text NOT NULL,
        enabled boolean NOT NULL DEFAULT false,
        enrolled_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_mfa_recovery_codes (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code_hash text NOT NULL,
        used_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS admin_mfa_recovery_codes_user_idx
        ON admin_mfa_recovery_codes(user_id);

      CREATE INDEX IF NOT EXISTS boosts_payment_status_idx
        ON boosts(payment_status);
      CREATE INDEX IF NOT EXISTS transactions_payment_status_created_idx
        ON transactions(payment_status, created_at DESC);
      CREATE INDEX IF NOT EXISTS listings_moderation_status_created_idx
        ON listings(moderation_status, created_at DESC)
        WHERE moderation_status IN ('pending', 'flagged');
      CREATE INDEX IF NOT EXISTS users_is_flagged_created_idx
        ON users(created_at DESC)
        WHERE is_flagged = true;
    `));
    logger.info("Migration: admin password-reset tokens + MFA tables + admin query indexes");
  } catch (err: any) {
    logger.warn({ err: err?.message }, "Migration: admin security tables failed (non-fatal)");
  }

  // Haiti delivery PIN / return-code security fields (attempt limits + expiry).
  // Additive only — never drops or rewrites existing verification_code values.
  try {
    await db.execute(sql.raw(`
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS verification_code_expires_at timestamptz;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS pin_attempt_count integer NOT NULL DEFAULT 0;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS return_code_attempt_count integer NOT NULL DEFAULT 0;
      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS return_code_locked_until timestamptz;
      ALTER TABLE driver_applications ADD COLUMN IF NOT EXISTS changes_requested_reason text;
    `));
    applied += 1;
    logger.info("Migration: deliveries PIN security fields + driver_applications.changes_requested_reason");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: deliveries PIN security fields failed (non-fatal)");
  }

  // Wholesale native photo branding — additive only (preserves existing rows).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_warehouses ADD COLUMN IF NOT EXISTS photos TEXT[] NOT NULL DEFAULT '{}';
      ALTER TABLE wholesale_seller_settings ADD COLUMN IF NOT EXISTS logo_url TEXT;
      ALTER TABLE wholesale_seller_settings ADD COLUMN IF NOT EXISTS cover_url TEXT;
    `));
    applied += 1;
    logger.info("Migration: wholesale warehouse photos + seller logo/cover");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale media branding failed (non-fatal)");
  }

  // Centralized seller identity + international optional business documents
  // (Flexa Wholesale + Flexa Autoparts). Additive only — private Wasabi keys.
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS seller_identity_profiles (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        entity_type text NOT NULL DEFAULT 'individual',
        legal_full_name text NOT NULL,
        date_of_birth text NOT NULL,
        phone text NOT NULL,
        email text NOT NULL,
        country_of_residence text NOT NULL,
        country_code text NOT NULL,
        trade_name text NOT NULL,
        business_address text NOT NULL,
        latitude real,
        longitude real,
        id_document_type text NOT NULL,
        id_document_key text,
        selfie_key text,
        reused_market_kyc boolean NOT NULL DEFAULT false,
        terms_accepted_at timestamptz,
        commercial_activity_confirmed_at timestamptz,
        identity_status text NOT NULL DEFAULT 'unverified',
        identity_rejection_reason text,
        identity_reviewed_by integer REFERENCES users(id),
        identity_reviewed_at timestamptz,
        business_status text NOT NULL DEFAULT 'not_applicable',
        business_skipped_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS seller_identity_profiles_user_uidx
        ON seller_identity_profiles(user_id);
      CREATE INDEX IF NOT EXISTS seller_identity_profiles_identity_status_idx
        ON seller_identity_profiles(identity_status);
      CREATE INDEX IF NOT EXISTS seller_identity_profiles_country_idx
        ON seller_identity_profiles(country_code);

      CREATE TABLE IF NOT EXISTS international_business_document_types (
        id serial PRIMARY KEY,
        country_code text NOT NULL,
        country_name text NOT NULL,
        document_key text NOT NULL,
        official_name text NOT NULL,
        name_en text NOT NULL,
        name_fr text NOT NULL DEFAULT '',
        name_ht text NOT NULL DEFAULT '',
        name_es text NOT NULL DEFAULT '',
        explanation_en text NOT NULL DEFAULT '',
        explanation_fr text NOT NULL DEFAULT '',
        explanation_ht text NOT NULL DEFAULT '',
        explanation_es text NOT NULL DEFAULT '',
        accepted_mime_types text NOT NULL DEFAULT 'image/jpeg,image/png,application/pdf',
        optional boolean NOT NULL DEFAULT true,
        legally_required boolean NOT NULL DEFAULT false,
        enabled boolean NOT NULL DEFAULT true,
        sort_order integer NOT NULL DEFAULT 0,
        notes text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS intl_biz_doc_types_country_key_uidx
        ON international_business_document_types(country_code, document_key);
      CREATE INDEX IF NOT EXISTS intl_biz_doc_types_country_idx
        ON international_business_document_types(country_code);

      CREATE TABLE IF NOT EXISTS seller_business_documents (
        id serial PRIMARY KEY,
        user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        profile_id integer NOT NULL REFERENCES seller_identity_profiles(id) ON DELETE CASCADE,
        module text NOT NULL DEFAULT 'wholesale',
        country_code text NOT NULL,
        document_key text NOT NULL,
        document_label text NOT NULL DEFAULT '',
        storage_key text NOT NULL,
        status text NOT NULL DEFAULT 'pending',
        rejection_reason text,
        verified_by integer REFERENCES users(id),
        verified_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS seller_business_documents_user_idx
        ON seller_business_documents(user_id);
      CREATE INDEX IF NOT EXISTS seller_business_documents_profile_idx
        ON seller_business_documents(profile_id);
      CREATE INDEX IF NOT EXISTS seller_business_documents_module_idx
        ON seller_business_documents(module);
    `));
    applied += 1;
    logger.info("Migration: seller identity profiles + international business documents");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: seller identity / intl business docs failed (non-fatal)");
  }

  // Wholesale B2B packaging — additive columns; existing rows keep defaults until sellers complete config.
  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_products ADD COLUMN IF NOT EXISTS items_per_package integer NOT NULL DEFAULT 1;
      ALTER TABLE wholesale_products ADD COLUMN IF NOT EXISTS quantity_increment integer NOT NULL DEFAULT 1;
    `));
    applied += 1;
    logger.info("Migration: wholesale items_per_package + quantity_increment");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale packaging columns failed (non-fatal)");
  }

  // ── Social engagement (product reactions, music plays, timestamped comments) ──
  // CRITICAL: keep listings aggregate columns in their own try/transaction.
  // A later unique-index failure must NOT roll back like_count / dislike_count —
  // Drizzle selects those columns on every listings query and missing columns
  // take down GET /listings (production 500 outage after #424 deploy).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE listings
        ADD COLUMN IF NOT EXISTS like_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS dislike_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS comment_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rating_avg REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS rating_count INTEGER NOT NULL DEFAULT 0;
    `))
    applied += 1;
    logger.info("Migration: listings social aggregate columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: listings social aggregate columns failed (non-fatal)");
  }

  // Isolate listing_reactions from comment_reactions: a multi-statement query
  // runs in one implicit transaction — if comment_reactions fails (e.g. comments
  // FK), listing_reactions is rolled back and PDP likes 500 while GET engagement
  // (unauthenticated) still returns 200.
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS listing_reactions (
        id SERIAL PRIMARY KEY,
        listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reaction TEXT NOT NULL CHECK (reaction IN ('like','dislike')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, listing_id)
      );
      CREATE INDEX IF NOT EXISTS listing_reactions_listing_idx ON listing_reactions(listing_id);
      CREATE UNIQUE INDEX IF NOT EXISTS listing_reactions_user_listing_uidx
        ON listing_reactions(user_id, listing_id);
    `));
    applied += 1;
    logger.info("Migration: listing_reactions table");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: listing_reactions failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS comment_reactions (
        id SERIAL PRIMARY KEY,
        comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reaction TEXT NOT NULL CHECK (reaction IN ('like','dislike')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, comment_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS comment_reactions_user_comment_uidx
        ON comment_reactions(user_id, comment_id);
    `));
    applied += 1;
    logger.info("Migration: comment_reactions table");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: comment_reactions failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE reviews ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    `))
    applied += 1;
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: reviews.updated_at failed (non-fatal)");
  }

  try {
    // Deduplicate before unique index so legacy duplicate reviews cannot block boot.
    await db.execute(sql.raw(`
      DELETE FROM reviews a
      USING reviews b
      WHERE a.listing_id IS NOT NULL
        AND a.listing_id = b.listing_id
        AND a.reviewer_id = b.reviewer_id
        AND a.id < b.id;
      CREATE UNIQUE INDEX IF NOT EXISTS reviews_reviewer_listing_uidx
        ON reviews(reviewer_id, listing_id) WHERE listing_id IS NOT NULL;
    `))
    applied += 1;
    logger.info("Migration: reviews reviewer+listing unique index");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: reviews unique index failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS music_dislikes (
        id SERIAL PRIMARY KEY,
        track_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, track_id)
      );
      CREATE INDEX IF NOT EXISTS music_dislikes_track_idx ON music_dislikes(track_id);

      ALTER TABLE music_comments
        ADD COLUMN IF NOT EXISTS parent_id INTEGER,
        ADD COLUMN IF NOT EXISTS timestamp_ms INTEGER,
        ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
      CREATE INDEX IF NOT EXISTS music_comments_parent_idx ON music_comments(parent_id);

      CREATE TABLE IF NOT EXISTS music_comment_reactions (
        id SERIAL PRIMARY KEY,
        comment_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reaction TEXT NOT NULL CHECK (reaction IN ('like','dislike')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (user_id, comment_id)
      );

      CREATE TABLE IF NOT EXISTS music_play_events (
        id SERIAL PRIMARY KEY,
        track_id INTEGER NOT NULL,
        user_id INTEGER,
        session_id TEXT NOT NULL UNIQUE,
        listened_ms INTEGER NOT NULL DEFAULT 0,
        counted BOOLEAN NOT NULL DEFAULT FALSE,
        client_ip_hash TEXT,
        user_agent TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        counted_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS music_play_events_track_idx ON music_play_events(track_id);

      ALTER TABLE music_tracks
        ADD COLUMN IF NOT EXISTS dislike_count INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS comment_count INTEGER NOT NULL DEFAULT 0;
    `))
    applied += 1;
    logger.info("Migration: music engagement tables + aggregates");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: music engagement failed (non-fatal)");
  }

  // Core product comments — edit metadata (backward-compatible ADD COLUMN).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE comments
        ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT FALSE,
        ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
    `))
    applied += 1;
    logger.info("Migration: comments edit metadata columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: comments edit metadata failed (non-fatal)");
  }

  // Wholesale B2B quotations / payment requests / orders (non-destructive).
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS wholesale_quotations (
        id SERIAL PRIMARY KEY,
        public_ref TEXT NOT NULL,
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        seller_id INTEGER NOT NULL REFERENCES users(id),
        conversation_id INTEGER,
        inquiry_id INTEGER,
        status TEXT NOT NULL DEFAULT 'draft',
        currency TEXT NOT NULL DEFAULT 'USD',
        discount_type TEXT NOT NULL DEFAULT 'none',
        discount_value REAL NOT NULL DEFAULT 0,
        shipping_cost REAL NOT NULL DEFAULT 0,
        tax_percent REAL NOT NULL DEFAULT 0,
        tax_amount REAL NOT NULL DEFAULT 0,
        subtotal REAL NOT NULL DEFAULT 0,
        discount_amount REAL NOT NULL DEFAULT 0,
        total REAL NOT NULL DEFAULT 0,
        total_minor INTEGER NOT NULL DEFAULT 0,
        delivery_estimate_days INTEGER,
        delivery_location TEXT,
        preferred_delivery_date TEXT,
        buyer_requirements TEXT NOT NULL DEFAULT '',
        commercial_terms TEXT NOT NULL DEFAULT '',
        change_request_note TEXT,
        expires_at TIMESTAMPTZ,
        version INTEGER NOT NULL DEFAULT 1,
        parent_quotation_id INTEGER,
        locked_at TIMESTAMPTZ,
        accepted_at TIMESTAMPTZ,
        rejected_at TIMESTAMPTZ,
        paid_at TIMESTAMPTZ,
        terms_accepted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_quotations_public_ref_uidx ON wholesale_quotations(public_ref);
      CREATE INDEX IF NOT EXISTS wholesale_quotations_buyer_idx ON wholesale_quotations(buyer_id);
      CREATE INDEX IF NOT EXISTS wholesale_quotations_seller_idx ON wholesale_quotations(seller_id);
      CREATE INDEX IF NOT EXISTS wholesale_quotations_status_idx ON wholesale_quotations(status);
      CREATE INDEX IF NOT EXISTS wholesale_quotations_conversation_idx ON wholesale_quotations(conversation_id);

      CREATE TABLE IF NOT EXISTS wholesale_quotation_items (
        id SERIAL PRIMARY KEY,
        quotation_id INTEGER NOT NULL REFERENCES wholesale_quotations(id) ON DELETE CASCADE,
        product_id INTEGER,
        title TEXT NOT NULL,
        image_url TEXT,
        quantity INTEGER NOT NULL DEFAULT 1,
        min_order_qty INTEGER NOT NULL DEFAULT 1,
        unit_price REAL NOT NULL,
        line_subtotal REAL NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS wholesale_quotation_items_quotation_idx ON wholesale_quotation_items(quotation_id);
      CREATE INDEX IF NOT EXISTS wholesale_quotation_items_product_idx ON wholesale_quotation_items(product_id);

      CREATE TABLE IF NOT EXISTS wholesale_quotation_versions (
        id SERIAL PRIMARY KEY,
        quotation_id INTEGER NOT NULL REFERENCES wholesale_quotations(id) ON DELETE CASCADE,
        version INTEGER NOT NULL,
        snapshot_json TEXT NOT NULL,
        change_note TEXT NOT NULL DEFAULT '',
        created_by INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_quotation_versions_quote_ver_uidx ON wholesale_quotation_versions(quotation_id, version);
      CREATE INDEX IF NOT EXISTS wholesale_quotation_versions_quotation_idx ON wholesale_quotation_versions(quotation_id);

      CREATE TABLE IF NOT EXISTS wholesale_payment_requests (
        id SERIAL PRIMARY KEY,
        public_ref TEXT NOT NULL,
        quotation_id INTEGER NOT NULL REFERENCES wholesale_quotations(id),
        order_id INTEGER,
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        seller_id INTEGER NOT NULL REFERENCES users(id),
        conversation_id INTEGER,
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        status TEXT NOT NULL DEFAULT 'pending',
        allowed_methods TEXT NOT NULL DEFAULT 'stripe',
        stripe_payment_intent_id TEXT,
        payment_method_used TEXT,
        idempotency_key TEXT,
        terms_accepted_at TIMESTAMPTZ,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_payment_requests_public_ref_uidx ON wholesale_payment_requests(public_ref);
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_payment_requests_idempotency_uidx ON wholesale_payment_requests(idempotency_key);
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_payment_requests_stripe_pi_uidx ON wholesale_payment_requests(stripe_payment_intent_id);
      CREATE INDEX IF NOT EXISTS wholesale_payment_requests_quotation_idx ON wholesale_payment_requests(quotation_id);
      CREATE INDEX IF NOT EXISTS wholesale_payment_requests_buyer_idx ON wholesale_payment_requests(buyer_id);
      CREATE INDEX IF NOT EXISTS wholesale_payment_requests_seller_idx ON wholesale_payment_requests(seller_id);
      CREATE INDEX IF NOT EXISTS wholesale_payment_requests_status_idx ON wholesale_payment_requests(status);

      CREATE TABLE IF NOT EXISTS wholesale_orders (
        id SERIAL PRIMARY KEY,
        public_ref TEXT NOT NULL,
        quotation_id INTEGER NOT NULL REFERENCES wholesale_quotations(id),
        payment_request_id INTEGER,
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        seller_id INTEGER NOT NULL REFERENCES users(id),
        conversation_id INTEGER,
        status TEXT NOT NULL DEFAULT 'awaiting_payment',
        total_minor INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        receipt_json TEXT,
        invoice_json TEXT,
        shipping_note TEXT,
        tracking_ref TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_orders_public_ref_uidx ON wholesale_orders(public_ref);
      CREATE INDEX IF NOT EXISTS wholesale_orders_buyer_idx ON wholesale_orders(buyer_id);
      CREATE INDEX IF NOT EXISTS wholesale_orders_seller_idx ON wholesale_orders(seller_id);
      CREATE INDEX IF NOT EXISTS wholesale_orders_status_idx ON wholesale_orders(status);
      CREATE INDEX IF NOT EXISTS wholesale_orders_quotation_idx ON wholesale_orders(quotation_id);

      CREATE TABLE IF NOT EXISTS wholesale_order_events (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES wholesale_orders(id) ON DELETE CASCADE,
        actor_id INTEGER,
        from_status TEXT,
        to_status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS wholesale_order_events_order_idx ON wholesale_order_events(order_id);

      CREATE TABLE IF NOT EXISTS wholesale_disputes (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES wholesale_orders(id) ON DELETE CASCADE,
        raised_by INTEGER NOT NULL REFERENCES users(id),
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        resolution_note TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS wholesale_disputes_order_idx ON wholesale_disputes(order_id);
      CREATE INDEX IF NOT EXISTS wholesale_disputes_status_idx ON wholesale_disputes(status);
    `))
    applied += 1;
    logger.info("Migration: wholesale B2B quotations / payments / orders");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale B2B commerce failed (non-fatal)");
  }

  // ── Listener playlists: public/private visibility (MUSIC-P0-002) ───────────
  try {
    await db.execute(sql.raw(`
      ALTER TABLE music_playlists
        ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE;
      CREATE INDEX IF NOT EXISTS music_playlists_owner_idx ON music_playlists(created_by);
      CREATE INDEX IF NOT EXISTS music_playlists_public_idx ON music_playlists(is_public) WHERE is_public = TRUE;
    `));
    applied += 1;
    logger.info("Migration: music_playlists.is_public");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: music_playlists.is_public failed (non-fatal)");
  }

  // ── Driver offer skips (Haiti Livrezon disponib — one offer at a time) ─────
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS delivery_offer_skips (
        id SERIAL PRIMARY KEY,
        driver_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (driver_user_id, delivery_id)
      );
      CREATE INDEX IF NOT EXISTS delivery_offer_skips_driver_idx
        ON delivery_offer_skips(driver_user_id, created_at DESC);
    `));
    applied += 1;
    logger.info("Migration: delivery_offer_skips");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: delivery_offer_skips failed (non-fatal)");
  }

  // ── Autoparts Pro Max commerce + Livrezon Haiti delivery link ──────────────
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS autoparts_orders (
        id SERIAL PRIMARY KEY,
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        seller_id INTEGER NOT NULL REFERENCES users(id),
        store_id INTEGER NOT NULL REFERENCES autoparts_stores(id),
        listing_id INTEGER NOT NULL REFERENCES autoparts_listings(id),
        offer_id INTEGER REFERENCES autoparts_part_offers(id) ON DELETE SET NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_price_minor INTEGER NOT NULL,
        total_minor INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        payment_status TEXT NOT NULL DEFAULT 'unpaid',
        stripe_payment_intent_id TEXT,
        status TEXT NOT NULL DEFAULT 'awaiting_payment',
        fulfillment_mode TEXT NOT NULL DEFAULT 'pickup',
        carrier TEXT,
        tracking_number TEXT,
        shipping_name TEXT,
        shipping_phone TEXT,
        shipping_city TEXT,
        shipping_address TEXT,
        shipping_region TEXT,
        shipping_postal TEXT,
        listing_country TEXT,
        delivery_id INTEGER,
        buyer_note TEXT,
        paid_at TIMESTAMPTZ,
        shipped_at TIMESTAMPTZ,
        delivered_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS autoparts_orders_buyer_idx ON autoparts_orders(buyer_id);
      CREATE INDEX IF NOT EXISTS autoparts_orders_seller_idx ON autoparts_orders(seller_id);
      CREATE INDEX IF NOT EXISTS autoparts_orders_store_idx ON autoparts_orders(store_id);
      CREATE INDEX IF NOT EXISTS autoparts_orders_listing_idx ON autoparts_orders(listing_id);
      CREATE INDEX IF NOT EXISTS autoparts_orders_status_idx ON autoparts_orders(status);
      CREATE INDEX IF NOT EXISTS autoparts_orders_payment_idx ON autoparts_orders(payment_status);
      CREATE INDEX IF NOT EXISTS autoparts_orders_stripe_pi_idx ON autoparts_orders(stripe_payment_intent_id);

      CREATE TABLE IF NOT EXISTS autoparts_favorites (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        store_id INTEGER NOT NULL REFERENCES autoparts_stores(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS autoparts_fav_user_store_uniq ON autoparts_favorites(user_id, store_id);
      CREATE INDEX IF NOT EXISTS autoparts_fav_user_idx ON autoparts_favorites(user_id);
      CREATE INDEX IF NOT EXISTS autoparts_fav_store_idx ON autoparts_favorites(store_id);

      CREATE TABLE IF NOT EXISTS autoparts_reviews (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES autoparts_orders(id),
        store_id INTEGER NOT NULL REFERENCES autoparts_stores(id),
        listing_id INTEGER NOT NULL REFERENCES autoparts_listings(id),
        customer_id INTEGER NOT NULL REFERENCES users(id),
        overall_rating INTEGER NOT NULL,
        comment TEXT NOT NULL DEFAULT '',
        owner_reply TEXT,
        owner_replied_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'published',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS autoparts_reviews_order_uniq ON autoparts_reviews(order_id);
      CREATE INDEX IF NOT EXISTS autoparts_reviews_store_idx ON autoparts_reviews(store_id);
      CREATE INDEX IF NOT EXISTS autoparts_reviews_listing_idx ON autoparts_reviews(listing_id);
      CREATE INDEX IF NOT EXISTS autoparts_reviews_customer_idx ON autoparts_reviews(customer_id);
      CREATE INDEX IF NOT EXISTS autoparts_reviews_status_idx ON autoparts_reviews(status);

      CREATE TABLE IF NOT EXISTS autoparts_reports (
        id SERIAL PRIMARY KEY,
        reporter_id INTEGER NOT NULL REFERENCES users(id),
        store_id INTEGER REFERENCES autoparts_stores(id),
        listing_id INTEGER REFERENCES autoparts_listings(id),
        review_id INTEGER REFERENCES autoparts_reviews(id),
        reason TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        resolved_by INTEGER REFERENCES users(id),
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS autoparts_reports_status_idx ON autoparts_reports(status);
      CREATE INDEX IF NOT EXISTS autoparts_reports_reporter_idx ON autoparts_reports(reporter_id);

      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS autoparts_order_id INTEGER;
      CREATE INDEX IF NOT EXISTS deliveries_autoparts_order_id_idx ON deliveries(autoparts_order_id);

      ALTER TABLE autoparts_garage_vehicles ADD COLUMN IF NOT EXISTS vin TEXT;
    `));
    applied += 1;
    logger.info("Migration: autoparts Pro Max orders / favorites / reviews / reports + deliveries.autoparts_order_id");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: autoparts Pro Max commerce failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS fulfillment_mode TEXT NOT NULL DEFAULT 'pickup';
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS carrier TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS tracking_number TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_name TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_phone TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_city TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_address TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_region TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipping_postal TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS listing_country TEXT;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS delivery_id INTEGER;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
      ALTER TABLE wholesale_orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

      CREATE TABLE IF NOT EXISTS wholesale_reviews (
        id SERIAL PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES wholesale_orders(id),
        seller_id INTEGER NOT NULL REFERENCES users(id),
        buyer_id INTEGER NOT NULL REFERENCES users(id),
        product_id INTEGER REFERENCES wholesale_products(id) ON DELETE SET NULL,
        overall_rating INTEGER NOT NULL,
        comment TEXT NOT NULL DEFAULT '',
        owner_reply TEXT,
        owner_replied_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'published',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_reviews_order_uniq ON wholesale_reviews(order_id);
      CREATE INDEX IF NOT EXISTS wholesale_reviews_seller_idx ON wholesale_reviews(seller_id);
      CREATE INDEX IF NOT EXISTS wholesale_reviews_buyer_idx ON wholesale_reviews(buyer_id);
      CREATE INDEX IF NOT EXISTS wholesale_reviews_product_idx ON wholesale_reviews(product_id);
      CREATE INDEX IF NOT EXISTS wholesale_reviews_status_idx ON wholesale_reviews(status);

      CREATE TABLE IF NOT EXISTS wholesale_reports (
        id SERIAL PRIMARY KEY,
        reporter_id INTEGER NOT NULL REFERENCES users(id),
        seller_id INTEGER REFERENCES users(id),
        product_id INTEGER REFERENCES wholesale_products(id),
        review_id INTEGER REFERENCES wholesale_reviews(id),
        order_id INTEGER REFERENCES wholesale_orders(id),
        reason TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open',
        resolved_by INTEGER REFERENCES users(id),
        resolved_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS wholesale_reports_status_idx ON wholesale_reports(status);
      CREATE INDEX IF NOT EXISTS wholesale_reports_reporter_idx ON wholesale_reports(reporter_id);

      ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS wholesale_order_id INTEGER;
      CREATE INDEX IF NOT EXISTS deliveries_wholesale_order_id_idx ON deliveries(wholesale_order_id);
    `));
    applied += 1;
    logger.info("Migration: wholesale Pro Max fulfillment / reviews / reports + deliveries.wholesale_order_id");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale Pro Max commerce failed (non-fatal)");
  }

  try {
    // Market Pro Max: bind seller reviews to a delivered purchase (one review per order).
    await db.execute(sql.raw(`
      ALTER TABLE reviews ADD COLUMN IF NOT EXISTS order_id INTEGER REFERENCES transactions(id);
      CREATE INDEX IF NOT EXISTS reviews_order_id_idx ON reviews(order_id);
      CREATE UNIQUE INDEX IF NOT EXISTS reviews_order_uidx ON reviews(order_id) WHERE order_id IS NOT NULL;
    `));
    applied += 1;
    logger.info("Migration: reviews.order_id + unique (one review per order)");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: reviews.order_id failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS market_hero_banners (
        id SERIAL PRIMARY KEY,
        source TEXT NOT NULL DEFAULT 'official',
        image_url TEXT NOT NULL,
        title TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        button_label TEXT NOT NULL DEFAULT 'Shop Now',
        target_url TEXT NOT NULL DEFAULT '/search',
        country_code TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT TRUE,
        starts_at TIMESTAMPTZ,
        expires_at TIMESTAMPTZ,
        sort_order INTEGER NOT NULL DEFAULT 100,
        selection_mode TEXT NOT NULL DEFAULT 'manual',
        eligible_categories TEXT[] NOT NULL DEFAULT '{}',
        created_by INTEGER REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS market_hero_banners_country_idx ON market_hero_banners(country_code);
      CREATE INDEX IF NOT EXISTS market_hero_banners_enabled_idx ON market_hero_banners(enabled);

      CREATE TABLE IF NOT EXISTS market_hero_banner_audit (
        id SERIAL PRIMARY KEY,
        banner_id INTEGER,
        actor_id INTEGER REFERENCES users(id),
        action TEXT NOT NULL,
        details TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS listing_hero_image_evals (
        id SERIAL PRIMARY KEY,
        listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        image_hash TEXT NOT NULL,
        image_url TEXT NOT NULL,
        quality_score REAL NOT NULL DEFAULT 0,
        lighting_score REAL NOT NULL DEFAULT 0,
        composition_score REAL NOT NULL DEFAULT 0,
        clarity_score REAL NOT NULL DEFAULT 0,
        professional BOOLEAN NOT NULL DEFAULT FALSE,
        safe BOOLEAN NOT NULL DEFAULT FALSE,
        suitable_for_banner BOOLEAN NOT NULL DEFAULT FALSE,
        reason TEXT NOT NULL DEFAULT '',
        image_approved BOOLEAN NOT NULL DEFAULT FALSE,
        image_width INTEGER,
        image_height INTEGER,
        evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (listing_id, image_hash)
      );
      CREATE INDEX IF NOT EXISTS listing_hero_image_evals_listing_idx ON listing_hero_image_evals(listing_id);

      ALTER TABLE listings ADD COLUMN IF NOT EXISTS promotional_consent BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE listings ADD COLUMN IF NOT EXISTS hero_image_quality_score REAL;
      ALTER TABLE listings ADD COLUMN IF NOT EXISTS hero_image_approved BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE listings ADD COLUMN IF NOT EXISTS hero_image_hash TEXT;
      ALTER TABLE listings ADD COLUMN IF NOT EXISTS hero_image_evaluated_at TIMESTAMPTZ;
    `));
    applied += 1;
    logger.info("Migration: market hero banners + listing hero image evals");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: market hero banners failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE promo_purchase_commissions
        ADD COLUMN IF NOT EXISTS purchase_amount_minor INTEGER,
        ADD COLUMN IF NOT EXISTS commission_amount_minor INTEGER,
        ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
        ADD COLUMN IF NOT EXISTS payout_id INTEGER,
        ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

      UPDATE promo_purchase_commissions
        SET commission_amount_minor = ROUND(commission_amount * 100)::int
        WHERE commission_amount_minor IS NULL;
      UPDATE promo_purchase_commissions
        SET purchase_amount_minor = ROUND(purchase_amount * 100)::int
        WHERE purchase_amount_minor IS NULL;

      -- Deduplicate before unique index (keep newest row per transaction).
      DELETE FROM promo_purchase_commissions a
        USING promo_purchase_commissions b
        WHERE a.transaction_id IS NOT NULL
          AND a.transaction_id = b.transaction_id
          AND a.id < b.id;

      CREATE UNIQUE INDEX IF NOT EXISTS promo_purchase_commissions_tx_uidx
        ON promo_purchase_commissions(transaction_id)
        WHERE transaction_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS promo_purchase_commissions_referrer_idx
        ON promo_purchase_commissions(referrer_user_id);
      CREATE INDEX IF NOT EXISTS promo_purchase_commissions_status_idx
        ON promo_purchase_commissions(status);

      CREATE TABLE IF NOT EXISTS referral_payouts (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id),
        amount_minor INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'USD',
        method TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        country TEXT,
        stripe_transfer_id TEXT,
        stripe_account_id TEXT,
        idempotency_key TEXT NOT NULL,
        failure_reason TEXT,
        commission_ids TEXT NOT NULL DEFAULT '[]',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        paid_at TIMESTAMPTZ
      );
      CREATE UNIQUE INDEX IF NOT EXISTS referral_payouts_idempotency_uidx
        ON referral_payouts(idempotency_key);
      CREATE INDEX IF NOT EXISTS referral_payouts_user_idx ON referral_payouts(user_id);
      CREATE INDEX IF NOT EXISTS referral_payouts_status_idx ON referral_payouts(status);
    `));
    applied += 1;
    logger.info("Migration: referral commissions minor units + payouts table");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: referral commissions/payouts failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE promo_purchase_commissions
        ADD COLUMN IF NOT EXISTS available_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS platform_revenue_minor INTEGER,
        ADD COLUMN IF NOT EXISTS referral_rate_bps INTEGER,
        ADD COLUMN IF NOT EXISTS source_type TEXT NOT NULL DEFAULT 'purchase';

      -- Allow buyer-purchase + seller-sale commissions on the same order.
      DROP INDEX IF EXISTS promo_purchase_commissions_tx_uidx;
      CREATE UNIQUE INDEX IF NOT EXISTS promo_purchase_commissions_tx_referred_uidx
        ON promo_purchase_commissions(transaction_id, buyer_user_id)
        WHERE transaction_id IS NOT NULL;

      INSERT INTO platform_settings (key, value)
        VALUES
          ('referral_of_net_revenue_pct', '0.05'),
          ('referral_min_payout_minor', '500'),
          ('referral_validation_days', '14'),
          ('referral_payout_methods', 'stripe,fm_card'),
          ('referral_payout_countries', ''),
          ('referral_payout_require_approval', 'false')
        ON CONFLICT (key) DO NOTHING;
    `));
    applied += 1;
    logger.info("Migration: referral payout rules + dual methods settings");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: referral payout rules failed (non-fatal)");
  }

  // Home "For You" / search history — schema existed in Drizzle without a startup
  // CREATE, so personalized + search-history APIs 500'd in production.
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS search_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        query TEXT NOT NULL,
        category TEXT,
        search_count INTEGER NOT NULL DEFAULT 1,
        last_searched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS search_history_user_query_uniq
        ON search_history(user_id, query);
      CREATE INDEX IF NOT EXISTS search_history_user_idx
        ON search_history(user_id);
    `));
    applied += 1;
    logger.info("Migration: search_history table for personalized feed");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: search_history failed (non-fatal)");
  }

  // Personalized feed V2 — customer recommendation feedback (not interested / hide).
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS recommendation_feedback (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        listing_id INTEGER NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
        seller_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        action TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS recommendation_feedback_user_idx
        ON recommendation_feedback(user_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS recommendation_feedback_listing_idx
        ON recommendation_feedback(listing_id);
    `));
    applied += 1;
    logger.info("Migration: recommendation_feedback for personalized feed V2");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: recommendation_feedback failed (non-fatal)");
  }

  // Séduire Beauty Pro Max — models gallery, barbershop categories, payment snapshots.
  try {
    await db.execute(sql.raw(`
      ALTER TABLE beauty_services
        ADD COLUMN IF NOT EXISTS image_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS category_slug TEXT,
        ADD COLUMN IF NOT EXISTS subcategory_slug TEXT,
        ADD COLUMN IF NOT EXISTS variations JSONB NOT NULL DEFAULT '[]'::jsonb,
        ADD COLUMN IF NOT EXISTS accepted_payment_modes JSONB NOT NULL DEFAULT '["full","deposit","pay_at_location"]'::jsonb,
        ADD COLUMN IF NOT EXISTS source_language TEXT NOT NULL DEFAULT 'en';
      CREATE INDEX IF NOT EXISTS beauty_services_category_slug_idx
        ON beauty_services(category_slug);

      ALTER TABLE beauty_appointments
        ADD COLUMN IF NOT EXISTS flexa_fee_minor_snapshot INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS balance_at_location_minor_snapshot INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS commission_policy_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'pay_at_location';

      INSERT INTO platform_settings (key, value)
        VALUES
          ('beauty_deposit_bps', '2000'),
          ('beauty_deposit_commission_bps', '3000'),
          ('beauty_full_payment_commission_bps', '600')
        ON CONFLICT (key) DO NOTHING;
    `));
    applied += 1;
    logger.info("Migration: beauty pro-max model fields + payment snapshots");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: beauty pro-max fields failed (non-fatal)");
  }

  // Module publication auto-review (16 minutes) — business + item clocks.
  try {
    await db.execute(sql.raw(`
      ALTER TABLE beauty_businesses
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS beauty_businesses_auto_approve_idx
        ON beauty_businesses(auto_approve_at);

      ALTER TABLE beauty_services
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS beauty_services_review_status_idx
        ON beauty_services(review_status);

      ALTER TABLE services_businesses
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS services_businesses_auto_approve_idx
        ON services_businesses(auto_approve_at);

      ALTER TABLE services_offerings
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS services_offerings_review_status_idx
        ON services_offerings(review_status);

      ALTER TABLE restaurants
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS restaurants_auto_approve_idx
        ON restaurants(auto_approve_at);

      ALTER TABLE restaurant_dish_models
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS restaurant_dish_models_review_status_idx
        ON restaurant_dish_models(review_status);

      ALTER TABLE restaurant_daily_menu_items
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS restaurant_daily_menu_items_review_status_idx
        ON restaurant_daily_menu_items(review_status);

      ALTER TABLE autoparts_stores
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS autoparts_stores_auto_approve_idx
        ON autoparts_stores(auto_approve_at);

      ALTER TABLE autoparts_listings
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS autoparts_listings_review_status_idx
        ON autoparts_listings(review_status);

      ALTER TABLE wholesale_warehouses
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS wholesale_warehouses_auto_approve_idx
        ON wholesale_warehouses(auto_approve_at);

      ALTER TABLE wholesale_products
        ADD COLUMN IF NOT EXISTS review_status TEXT NOT NULL DEFAULT 'approved',
        ADD COLUMN IF NOT EXISTS review_submitted_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
        ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS rejected_by INTEGER;
      CREATE INDEX IF NOT EXISTS wholesale_products_review_status_idx
        ON wholesale_products(review_status);
      ALTER TABLE wholesale_products
        ADD COLUMN IF NOT EXISTS videos text[] NOT NULL DEFAULT '{}';
    `));
    applied += 1;
    logger.info("Migration: module 16-minute publication auto-review columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: module auto-review columns failed (non-fatal)");
  }

  // Flexa Wholesale international warehouse verification patch (additive columns).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_warehouses
        ADD COLUMN IF NOT EXISTS postal_code TEXT,
        ADD COLUMN IF NOT EXISTS logo_url TEXT,
        ADD COLUMN IF NOT EXISTS warehouse_type TEXT NOT NULL DEFAULT 'private',
        ADD COLUMN IF NOT EXISTS address_visibility TEXT NOT NULL DEFAULT 'private',
        ADD COLUMN IF NOT EXISTS accepts_customers BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS documents TEXT[] NOT NULL DEFAULT '{}',
        ADD COLUMN IF NOT EXISTS verification_method TEXT,
        ADD COLUMN IF NOT EXISTS verification_reason TEXT,
        ADD COLUMN IF NOT EXISTS verification_evidence JSONB NOT NULL DEFAULT '{}'::jsonb;

      -- Normalize legacy under_review → manual_review for new engine (keep under_review readable).
      UPDATE wholesale_warehouses
        SET verification_status = 'manual_review'
        WHERE verification_status = 'under_review';
    `));
    applied += 1;
    logger.info("Migration: wholesale warehouse international verification columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale warehouse verification columns failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_warehouses
        ADD COLUMN IF NOT EXISTS email TEXT,
        ADD COLUMN IF NOT EXISTS phone TEXT,
        ADD COLUMN IF NOT EXISTS logo_url TEXT,
        ADD COLUMN IF NOT EXISTS cover_image_url TEXT,
        ADD COLUMN IF NOT EXISTS description TEXT;
      CREATE INDEX IF NOT EXISTS wholesale_warehouses_seller_idx
        ON wholesale_warehouses (seller_id);
    `));
    applied += 1;
    logger.info("Migration: wholesale warehouse contact + media columns (V2)");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale warehouse V2 columns failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_warehouses
        ADD COLUMN IF NOT EXISTS postal_code TEXT,
        ADD COLUMN IF NOT EXISTS place_id TEXT,
        ADD COLUMN IF NOT EXISTS address_source TEXT NOT NULL DEFAULT 'manual';
      ALTER TABLE wholesale_warehouses
        ALTER COLUMN city DROP NOT NULL;
      ALTER TABLE wholesale_warehouses
        ALTER COLUMN city SET DEFAULT '';
    `));
    applied += 1;
    logger.info("Migration: wholesale warehouse address autocomplete columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale warehouse address columns failed (non-fatal)");
  }

  // Flexa Services digital provider profile — cover photo (additive).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE digital_freelancer_profiles
        ADD COLUMN IF NOT EXISTS cover_photo_url TEXT,
        ADD COLUMN IF NOT EXISTS cover_position REAL NOT NULL DEFAULT 0.5;
    `));
    applied += 1;
    logger.info("Migration: digital freelancer cover photo columns");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: digital freelancer cover columns failed (non-fatal)");
  }

  // Digital provider favorites (additive).
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS digital_provider_favorites (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, provider_id)
      );
      CREATE INDEX IF NOT EXISTS digital_provider_favorites_provider_idx
        ON digital_provider_favorites (provider_id);
    `));
    applied += 1;
    logger.info("Migration: digital provider favorites table");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: digital provider favorites failed (non-fatal)");
  }

  // Digital provider profile — public professional fields + portfolio projects.
  try {
    await db.execute(sql.raw(`
      ALTER TABLE digital_freelancer_profiles
        ADD COLUMN IF NOT EXISTS professional_category TEXT,
        ADD COLUMN IF NOT EXISTS location_public TEXT,
        ADD COLUMN IF NOT EXISTS availability TEXT,
        ADD COLUMN IF NOT EXISTS experience_text TEXT;
      CREATE TABLE IF NOT EXISTS digital_portfolio_projects (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        images TEXT[] NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'published',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS digital_portfolio_projects_user_idx
        ON digital_portfolio_projects (user_id);
      CREATE INDEX IF NOT EXISTS digital_portfolio_projects_status_idx
        ON digital_portfolio_projects (status);
    `));
    applied += 1;
    logger.info("Migration: digital provider about fields + portfolio projects");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: digital portfolio projects failed (non-fatal)");
  }

  // Wholesale product likes + comments (public engagement; independent of favorites).
  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS wholesale_product_likes (
        product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (product_id, user_id)
      );
      CREATE INDEX IF NOT EXISTS wholesale_product_likes_product_idx
        ON wholesale_product_likes(product_id);
      CREATE INDEX IF NOT EXISTS wholesale_product_likes_user_idx
        ON wholesale_product_likes(user_id);
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_product_likes_product_user_uidx
        ON wholesale_product_likes(product_id, user_id);

      CREATE TABLE IF NOT EXISTS wholesale_product_comments (
        id SERIAL PRIMARY KEY,
        product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS wholesale_product_comments_product_idx
        ON wholesale_product_comments(product_id);
      CREATE INDEX IF NOT EXISTS wholesale_product_comments_user_idx
        ON wholesale_product_comments(user_id);
      CREATE INDEX IF NOT EXISTS wholesale_product_comments_product_created_idx
        ON wholesale_product_comments(product_id, created_at DESC);
    `));
    applied += 1;
    logger.info("Migration: wholesale product likes + comments");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale product social failed (non-fatal)");
  }

  // Flexa Services — category-specific dynamic form attributes (additive, backward-compatible).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE services_businesses
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';

      ALTER TABLE services_offerings
        ADD COLUMN IF NOT EXISTS category_slug TEXT,
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';
      CREATE INDEX IF NOT EXISTS services_offerings_category_slug_idx
        ON services_offerings(category_slug);

      ALTER TABLE services_quotes
        ADD COLUMN IF NOT EXISTS category_slug TEXT,
        ADD COLUMN IF NOT EXISTS request_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';
    `));
    applied += 1;
    logger.info("Migration: services category form attributes");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: services category form attributes failed (non-fatal)");
  }

  // Global marketplace category form attributes (wholesale / restaurant / beauty / autoparts).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_products
        ADD COLUMN IF NOT EXISTS category_slug TEXT,
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';
      CREATE INDEX IF NOT EXISTS wholesale_products_category_slug_idx
        ON wholesale_products(category_slug);

      ALTER TABLE restaurant_dish_models
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';

      ALTER TABLE beauty_services
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';

      ALTER TABLE autoparts_listings
        ADD COLUMN IF NOT EXISTS category_slug TEXT,
        ADD COLUMN IF NOT EXISTS category_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ADD COLUMN IF NOT EXISTS form_schema_version TEXT NOT NULL DEFAULT '1.0';
      CREATE INDEX IF NOT EXISTS autoparts_listings_category_slug_idx
        ON autoparts_listings(category_slug);
    `));
    applied += 1;
    logger.info("Migration: global marketplace category form attributes");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: global marketplace category form attributes failed (non-fatal)");
  }

  // Market listings — AI rapid review auto-approve clock (16 minutes).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE listings
        ADD COLUMN IF NOT EXISTS auto_approve_at TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS listings_auto_approve_at_idx
        ON listings(auto_approve_at)
        WHERE moderation_status = 'pending' AND auto_approve_at IS NOT NULL;

      -- Backfill existing pending listings so the sweep can pick them up soon.
      UPDATE listings
        SET auto_approve_at = COALESCE(moderated_at, created_at) + INTERVAL '16 minutes'
        WHERE moderation_status = 'pending'
          AND auto_approve_at IS NULL
          AND COALESCE(lifecycle_status, '') NOT IN ('rejected', 'suspended', 'archived');
    `));
    applied += 1;
    logger.info("Migration: listings AI rapid-review auto_approve_at");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: listings auto_approve_at failed (non-fatal)");
  }

  // Wholesale seller depot hours — additive JSONB (default empty).
  try {
    await db.execute(sql.raw(`
      ALTER TABLE wholesale_seller_settings
        ADD COLUMN IF NOT EXISTS hours JSONB NOT NULL DEFAULT '{}'::jsonb;
    `));
    applied += 1;
    logger.info("Migration: wholesale_seller_settings.hours");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale seller hours failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS wholesale_team_members (
        id SERIAL PRIMARY KEY,
        seller_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        member_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'staff',
        status TEXT NOT NULL DEFAULT 'pending',
        invite_notification_id INTEGER,
        accepted_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_team_members_seller_member_uidx
        ON wholesale_team_members(seller_id, member_user_id);
      CREATE INDEX IF NOT EXISTS wholesale_team_members_seller_idx
        ON wholesale_team_members(seller_id);
      CREATE INDEX IF NOT EXISTS wholesale_team_members_member_idx
        ON wholesale_team_members(member_user_id);
      INSERT INTO wholesale_team_members (seller_id, member_user_id, role, status, invite_notification_id, accepted_at)
      SELECT actor_id, user_id,
        COALESCE(NULLIF(split_part(COALESCE(message, ''), '|', 2), ''), 'staff'),
        CASE WHEN is_read THEN 'active' ELSE 'pending' END,
        id,
        CASE WHEN is_read THEN created_at ELSE NULL END
      FROM notifications
      WHERE type = 'wholesale_team_invite'
      ON CONFLICT (seller_id, member_user_id) DO NOTHING;
    `));
    applied += 1;
    logger.info("Migration: wholesale_team_members");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale_team_members failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      CREATE TABLE IF NOT EXISTS wholesale_compare (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        product_id INTEGER NOT NULL REFERENCES wholesale_products(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS wholesale_compare_user_product_uidx
        ON wholesale_compare(user_id, product_id);
      CREATE INDEX IF NOT EXISTS wholesale_compare_user_idx
        ON wholesale_compare(user_id);
    `));
    applied += 1;
    logger.info("Migration: wholesale_compare");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: wholesale_compare failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE restaurants
        ADD COLUMN IF NOT EXISTS reservation_fee REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS reservation_fee_minor INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE restaurant_reservations
        ADD COLUMN IF NOT EXISTS delivery_address TEXT NOT NULL DEFAULT '',
        ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'deposit',
        ADD COLUMN IF NOT EXISTS amount_due REAL NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS amount_due_minor INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'USD',
        ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_required',
        ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT,
        ADD COLUMN IF NOT EXISTS stripe_charge_currency TEXT,
        ADD COLUMN IF NOT EXISTS stripe_charge_minor INTEGER,
        ADD COLUMN IF NOT EXISTS stripe_fx_rate REAL;
      CREATE INDEX IF NOT EXISTS restaurant_reservations_payment_intent_idx
        ON restaurant_reservations(stripe_payment_intent_id);
    `));
    applied += 1;
    logger.info("Migration: restaurant_reservation_payment");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: restaurant_reservation_payment failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE digital_service_orders
        ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid',
        ADD COLUMN IF NOT EXISTS stripe_payment_intent_id TEXT,
        ADD COLUMN IF NOT EXISTS receipt_url TEXT;
      CREATE INDEX IF NOT EXISTS digital_service_orders_payment_intent_idx
        ON digital_service_orders(stripe_payment_intent_id);

      CREATE TABLE IF NOT EXISTS digital_chat_payment_requests (
        id SERIAL PRIMARY KEY,
        conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        order_id INTEGER NOT NULL REFERENCES digital_service_orders(id) ON DELETE CASCADE,
        service_id INTEGER REFERENCES digital_service_listings(id) ON DELETE SET NULL,
        provider_id INTEGER NOT NULL REFERENCES users(id),
        client_id INTEGER NOT NULL REFERENCES users(id),
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        description TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        idempotency_key TEXT NOT NULL,
        stripe_session_id TEXT,
        checkout_url TEXT,
        stripe_payment_intent_id TEXT,
        receipt_url TEXT,
        payment_message_id INTEGER,
        receipt_message_id INTEGER,
        notice_message_id INTEGER,
        paid_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (provider_id, idempotency_key)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS digital_chat_payment_requests_session_idx
        ON digital_chat_payment_requests(stripe_session_id)
        WHERE stripe_session_id IS NOT NULL;
      CREATE INDEX IF NOT EXISTS digital_chat_payment_requests_conversation_idx
        ON digital_chat_payment_requests(conversation_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS digital_chat_payment_requests_intent_idx
        ON digital_chat_payment_requests(stripe_payment_intent_id);
      ALTER TABLE digital_chat_payment_requests
        ALTER COLUMN order_id DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS title TEXT,
        ADD COLUMN IF NOT EXISTS deliverables TEXT,
        ADD COLUMN IF NOT EXISTS delivery_days INTEGER,
        ADD COLUMN IF NOT EXISTS revisions INTEGER,
        ADD COLUMN IF NOT EXISTS send_checkout_link BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS amount_paid_cents INTEGER NOT NULL DEFAULT 0;
      CREATE TABLE IF NOT EXISTS digital_chat_checkout_sessions (
        stripe_session_id TEXT PRIMARY KEY,
        payment_request_id INTEGER NOT NULL REFERENCES digital_chat_payment_requests(id) ON DELETE CASCADE,
        amount_cents INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `));
    applied += 1;
    logger.info("Migration: digital_chat_payment_requests");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: digital_chat_payment_requests failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE digital_chat_payment_requests
        ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS payment_attempt INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS open_payment_intent_id TEXT,
        ADD COLUMN IF NOT EXISTS open_amount_cents INTEGER,
        ADD COLUMN IF NOT EXISTS refunded_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE digital_chat_checkout_sessions
        ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'stripe',
        ADD COLUMN IF NOT EXISTS refund_id TEXT,
        ADD COLUMN IF NOT EXISTS refunded_cents INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE wholesale_payment_requests
        ADD COLUMN IF NOT EXISTS refund_id TEXT,
        ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS refund_reason TEXT;
      CREATE TABLE IF NOT EXISTS wholesale_payment_refunds (
        payment_intent_id TEXT PRIMARY KEY,
        payment_request_id INTEGER NOT NULL REFERENCES wholesale_payment_requests(id) ON DELETE CASCADE,
        refund_id TEXT NOT NULL,
        reason TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `));
    applied += 1;
    logger.info("Migration: quote_money_safety");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: quote_money_safety failed (non-fatal)");
  }

  try {
    await db.execute(sql.raw(`
      ALTER TABLE autoparts_orders ADD COLUMN IF NOT EXISTS platform_commission_minor INTEGER;
      ALTER TABLE services_bookings ADD COLUMN IF NOT EXISTS platform_commission_minor INTEGER;
      ALTER TABLE wholesale_payment_requests ADD COLUMN IF NOT EXISTS platform_commission_minor INTEGER;
    `));
    applied += 1;
    logger.info("Migration: module commission snapshots");
  } catch (err: any) {
    failed += 1;
    logger.warn({ err: err?.message }, "Migration: module commission snapshots failed");
  }

  logger.info({ applied, failed }, "Startup migrations complete");
}

