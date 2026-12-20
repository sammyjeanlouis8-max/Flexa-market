export const commissionMigration = `
-- Each change is itself the audit record. Never update an earlier revision.
CREATE TABLE IF NOT EXISTS commission_revisions (
  scope text NOT NULL CHECK (scope IN ('market_pro','market_free','beauty_full','beauty_deposit')),
  version integer NOT NULL CHECK (version > 0),
  bps integer NOT NULL CHECK (bps BETWEEN 0 AND 10000),
  enabled boolean NOT NULL,
  actor integer NOT NULL REFERENCES users(id),
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, version)
);
CREATE TABLE IF NOT EXISTS stripe_charge_fees (
  charge_id text PRIMARY KEY,
  intent text NOT NULL UNIQUE,
  balance_id text NOT NULL UNIQUE,
  currency text NOT NULL,
  fee integer NOT NULL CHECK (fee >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
`;
