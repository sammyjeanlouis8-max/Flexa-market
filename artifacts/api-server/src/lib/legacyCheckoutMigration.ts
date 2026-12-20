// No approvals are seeded. Only an operator with independently verified
// evidence may authorize an existing tax-exempt legacy combination.
export const legacyCheckoutMigration = `
CREATE TABLE IF NOT EXISTS market_legacy_approvals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  listing_id integer NOT NULL REFERENCES listings(id),
  seller integer NOT NULL REFERENCES users(id),
  country text NOT NULL CHECK(country ~ '^[A-Z]{2}$'),
  region text NOT NULL CHECK(length(trim(region)) BETWEEN 1 AND 60),
  city text NOT NULL CHECK(length(trim(city)) BETWEEN 1 AND 120),
  route text NOT NULL CHECK(route IN ('checkout','intent','purchase','cart','bnpl')),
  rail text NOT NULL CHECK(rail IN ('stripe','wallet','usdt','moncash','natcash','klarna','affirm','afterpay_clearpay')),
  method text NOT NULL CHECK(method IN ('pickup','car','motorcycle')),
  category integer NOT NULL,
  price_minor integer NOT NULL CHECK(price_minor>0),
  delivery_minor integer NOT NULL CHECK(delivery_minor>=0 AND (method<>'pickup' OR delivery_minor=0)),
  tax_basis text NOT NULL CHECK(tax_basis='verified_exempt_including_fees'),
  evidence text NOT NULL CHECK(length(trim(evidence))>0),
  approved_by integer NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  CHECK(approved_by<>seller)
);
CREATE INDEX IF NOT EXISTS market_legacy_policy_lookup ON market_legacy_approvals(listing_id,seller) WHERE enabled;
CREATE TABLE IF NOT EXISTS market_legacy_attempts (
  buyer integer NOT NULL REFERENCES users(id),
  listing_id integer NOT NULL REFERENCES listings(id),
  attempt text NOT NULL,
  fingerprint text NOT NULL,
  approval bigint NOT NULL REFERENCES market_legacy_approvals(id),
  amount_minor integer NOT NULL CHECK(amount_minor>0),
  transaction_id integer UNIQUE REFERENCES transactions(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  CHECK(voided_at IS NULL OR transaction_id IS NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS market_legacy_active_attempt ON market_legacy_attempts(buyer,listing_id,attempt) WHERE voided_at IS NULL;
CREATE TABLE IF NOT EXISTS market_transfer_claims (
  transaction_id integer PRIMARY KEY REFERENCES transactions(id),
  seller integer NOT NULL REFERENCES users(id),
  destination text NOT NULL,
  amount_minor integer NOT NULL CHECK(amount_minor>0),
  created_at timestamptz NOT NULL DEFAULT now()
);
`;
