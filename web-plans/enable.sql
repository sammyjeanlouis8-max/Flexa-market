BEGIN;
CREATE OR REPLACE FUNCTION flexa_market_cap(p text,e timestamptz) RETURNS int
LANGUAGE sql STABLE AS $$
 SELECT CASE
   WHEN e IS NOT NULL AND e<=now() THEN 3
   WHEN p IN ('standard','premium','vip') THEN NULL
   WHEN e IS NULL THEN 3
   WHEN p='web_basic' THEN 15
   WHEN p='web_professional' THEN 100
   ELSE 3
 END
$$;
CREATE OR REPLACE FUNCTION flexa_check_market() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cap int;
BEGIN
 IF NEW.status<>'available' OR NEW.moderation_status<>'approved' OR NEW.lifecycle_status IN ('suspended','archived') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.seller_id=NEW.seller_id AND OLD.status='available' AND OLD.moderation_status='approved' AND OLD.lifecycle_status NOT IN ('suspended','archived') THEN RETURN NEW; END IF;
 SELECT CASE
   WHEN role IN ('admin','superadmin','super_admin') OR COALESCE(is_super_admin,false) OR COALESCE(is_admin,false) THEN NULL
   ELSE flexa_market_cap(subscription_plan,subscription_expires_at)
 END
 INTO cap FROM users WHERE id=NEW.seller_id FOR UPDATE;
 IF cap IS NOT NULL AND (SELECT count(*) FROM listings WHERE seller_id=NEW.seller_id AND id<>NEW.id AND status='available'
 AND moderation_status='approved' AND lifecycle_status NOT IN ('suspended','archived'))>=cap
 THEN RAISE EXCEPTION 'MARKET_LIMIT' USING ERRCODE='P0001'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS flexa_market_limit ON listings;
CREATE TRIGGER flexa_market_limit BEFORE INSERT OR UPDATE OF seller_id,status,moderation_status,lifecycle_status ON listings
 FOR EACH ROW EXECUTE FUNCTION flexa_check_market();
CREATE OR REPLACE FUNCTION flexa_reduce_market() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cap int:=flexa_market_cap(NEW.subscription_plan,NEW.subscription_expires_at);
BEGIN
 IF cap IS NOT NULL AND NEW.role NOT IN ('admin','superadmin','super_admin')
   AND COALESCE(NEW.is_super_admin,false)=false
   AND COALESCE(NEW.is_admin,false)=false
   AND (OLD.subscription_plan IN ('web_basic','web_business','web_professional')
     OR NEW.subscription_plan IN ('web_basic','web_business','web_professional')) THEN
 UPDATE listings SET status='subscription_hidden' WHERE id IN
 (SELECT id FROM listings WHERE seller_id=NEW.id AND status='available' AND moderation_status='approved'
 AND lifecycle_status NOT IN ('suspended','archived') ORDER BY created_at,id OFFSET cap);
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS flexa_market_reduce ON users;
CREATE TRIGGER flexa_market_reduce AFTER UPDATE OF subscription_plan,subscription_expires_at ON users
 FOR EACH ROW EXECUTE FUNCTION flexa_reduce_market();
COMMIT;
