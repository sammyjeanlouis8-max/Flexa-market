BEGIN;
DROP TRIGGER IF EXISTS flexa_market_reduce ON users;
DROP TRIGGER IF EXISTS flexa_market_limit ON listings;
DROP FUNCTION IF EXISTS flexa_reduce_market();
DROP FUNCTION IF EXISTS flexa_check_market();
DROP FUNCTION IF EXISTS flexa_market_cap(text,timestamptz);
COMMIT;
