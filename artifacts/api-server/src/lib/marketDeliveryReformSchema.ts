// Additive. Existing users, listings, orders, pickup and financial tables are untouched.
export const MARKET_DELIVERY_SETTINGS_MIGRATION = `
CREATE TABLE IF NOT EXISTS market_delivery_settings (
  seller_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  origin_address_id INTEGER REFERENCES user_addresses(id) ON DELETE SET NULL,
  country TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  policy JSONB NOT NULL CHECK (jsonb_typeof(policy) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)
`;
