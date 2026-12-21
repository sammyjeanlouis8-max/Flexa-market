// Additive. Existing purchases and provider identifiers remain untouched.
export const marketFulfillmentMigration = `
CREATE TABLE IF NOT EXISTS market_jurisdictions (
 country text NOT NULL CHECK(country ~ '^[A-Z]{2}$'),
 region text NOT NULL CHECK(length(region) BETWEEN 1 AND 60),
 enabled boolean NOT NULL DEFAULT false,
 registration text NOT NULL DEFAULT 'unverified',
 provider text NOT NULL DEFAULT 'unverified',
 liability text CHECK(liability IN ('seller','platform')),
 pricing text CHECK(pricing IN ('inclusive','exclusive')),
 filing text NOT NULL DEFAULT 'unconfigured',
 remittance text NOT NULL DEFAULT 'unverified',
 revision integer NOT NULL DEFAULT 1,
 PRIMARY KEY(country,region)
);
INSERT INTO market_jurisdictions(country,region) VALUES ('US','FL'),('HT','*'),('DO','*') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS market_seller_terms (
 seller integer PRIMARY KEY REFERENCES users(id), country text NOT NULL,
 terms jsonb NOT NULL, revision integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS market_fulfillments (
 id uuid PRIMARY KEY, buyer integer NOT NULL REFERENCES users(id), seller integer NOT NULL REFERENCES users(id),
 country text NOT NULL, region text NOT NULL, currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 method text NOT NULL CHECK(method IN ('pickup','personal','carrier')),
 snapshot jsonb NOT NULL, account text NOT NULL, request_key text NOT NULL,
 status text NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','paid','confirmed','preparing','ready','out','shipped','failed','rescheduled','delivered','picked_up','completed','cancelled','returned','lost')),
 payment text NOT NULL DEFAULT 'pending' CHECK(payment IN ('pending','paid','expired')),
 refund text NOT NULL DEFAULT 'none' CHECK(refund IN ('none','pending','partial_review','refunded')),
 dispute text NOT NULL DEFAULT 'none' CHECK(dispute IN ('none','open','reviewed')),
 paid_at timestamptz, checkout_started timestamptz, transaction_id integer UNIQUE REFERENCES transactions(id), session_id text UNIQUE, intent text UNIQUE,
 tax_calculation text UNIQUE NOT NULL, tax_transaction text UNIQUE,
 total_minor integer NOT NULL CHECK(total_minor>0), tax_minor integer NOT NULL CHECK(tax_minor BETWEEN 0 AND total_minor),
 tax_refunded integer NOT NULL DEFAULT 0 CHECK(tax_refunded BETWEEN 0 AND tax_minor),
 version integer NOT NULL DEFAULT 1, tracking jsonb, eta timestamptz,
 pin_box text, pin_expiry timestamptz, attempts integer NOT NULL DEFAULT 0, locked_until timestamptz,
 proof_key text UNIQUE, proof_expiry timestamptz, verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(buyer,request_key), CHECK(buyer<>seller),
 CHECK(method <> 'pickup' OR (snapshot->>'delivery')::integer=0)
);
CREATE UNIQUE INDEX IF NOT EXISTS market_open_cart ON market_fulfillments(buyer,seller,md5((snapshot->'items')::text))
 WHERE payment='pending' AND checkout_started IS NOT NULL;
CREATE INDEX IF NOT EXISTS market_seller_queue ON market_fulfillments(seller,created_at DESC);
CREATE INDEX IF NOT EXISTS market_buyer_queue ON market_fulfillments(buyer,created_at DESC);
CREATE TABLE IF NOT EXISTS market_fulfillment_audit (
 id bigserial PRIMARY KEY, order_id uuid REFERENCES market_fulfillments(id), actor integer REFERENCES users(id),
 action text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS market_direct_balances (
 account text NOT NULL, intent text NOT NULL, charge text NOT NULL,
 balance_id text NOT NULL, currency text NOT NULL, gross integer NOT NULL,
 seller_net integer NOT NULL, fees jsonb NOT NULL,
 PRIMARY KEY(account,intent), UNIQUE(account,charge), UNIQUE(account,balance_id)
);
CREATE TABLE IF NOT EXISTS market_tax_adjustments (
 refund_id text PRIMARY KEY, order_id uuid NOT NULL REFERENCES market_fulfillments(id),
 amount_minor integer NOT NULL CHECK(amount_minor>0), tax_minor integer CHECK(tax_minor>=0),
 reversal_id text UNIQUE, created_at timestamptz NOT NULL DEFAULT now()
);
`;
