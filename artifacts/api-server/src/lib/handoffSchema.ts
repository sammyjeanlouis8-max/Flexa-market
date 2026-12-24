export const handoffSchema = `
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS handoff_door boolean DEFAULT false,
 ADD COLUMN IF NOT EXISTS handoff_unit text, ADD COLUMN IF NOT EXISTS handoff_instructions text;
CREATE TABLE IF NOT EXISTS market_handoffs(
 order_id integer PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
 buyer_id integer NOT NULL REFERENCES users(id), seller_id integer NOT NULL REFERENCES users(id),
 address_key text NOT NULL, address text NOT NULL, country text NOT NULL,
 stage text NOT NULL DEFAULT 'ready', doorstep boolean NOT NULL DEFAULT false,
 instructions text, unit text, accepted_at timestamptz, arrived_at timestamptz,
 delivered_at timestamptz, release_at timestamptz, place text, note text, hidden boolean DEFAULT false,
 lat double precision, lng double precision, accuracy real, gps_at timestamptz,
 pin text, attempts int NOT NULL DEFAULT 0, locked_until timestamptz,
 rating int CHECK (rating BETWEEN 1 AND 5), rated_at timestamptz, follow_at timestamptz,
 reminded_at timestamptz, decision text, final_at timestamptz,
 claim text, complaint text, reviewed_by integer, review_text text, reviewed_at timestamptz,
 allow_reference boolean NOT NULL DEFAULT false, created_at timestamptz DEFAULT now(),
 CHECK (buyer_id<>seller_id), CHECK(lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)
);
CREATE INDEX IF NOT EXISTS mh_inbox ON market_handoffs(buyer_id,delivered_at DESC);
CREATE INDEX IF NOT EXISTS mh_due ON market_handoffs(follow_at) WHERE reminded_at IS NULL;
CREATE TABLE IF NOT EXISTS market_proofs(
 order_id integer REFERENCES market_handoffs(order_id) ON DELETE CASCADE,
 kind text CHECK(kind IN ('door','building','claim','reference')), jpeg bytea NOT NULL,
 taken_at timestamptz DEFAULT now(), PRIMARY KEY(order_id,kind)
);
CREATE TABLE IF NOT EXISTS market_order_alerts(
 seller_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 unopened integer NOT NULL DEFAULT 0, last_opened_at timestamptz
);
CREATE TABLE IF NOT EXISTS market_order_push_sent(
 order_id integer PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE, seller_id integer NOT NULL, opened boolean DEFAULT false
);
CREATE TABLE IF NOT EXISTS market_handoff_events(
 id serial PRIMARY KEY, order_id integer NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
 recipient integer NOT NULL, actor integer NOT NULL, event text NOT NULL, body text NOT NULL,
 sent_at timestamptz, lease_until timestamptz, UNIQUE(order_id,event,recipient)
);`;
