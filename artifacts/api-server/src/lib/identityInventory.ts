import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

// Aggregate only. Never infer missing expiry, legal consent or evidence from a
// copied module badge, and never write to an existing account during inventory.
export async function identityInventory() {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
    );
    await tx.execute(sql`SET LOCAL statement_timeout='30s'`);
    const result = await tx.execute(sql`
 WITH latest AS (
 SELECT DISTINCT ON(user_id) user_id,status FROM restaurant_identity_verifications ORDER BY user_id,id DESC
 ), sources AS (
 SELECT id AS subject,'market' source FROM users WHERE kyc_status='approved'
 UNION SELECT user_id,'seller_profile' FROM seller_identity_profiles WHERE lower(identity_status) IN ('approved','verified')
 UNION SELECT user_id,'restaurant' FROM latest WHERE status='verified'
 UNION SELECT owner_id,'restaurant' FROM restaurants r WHERE identity_status='verified'
 AND NOT EXISTS (SELECT 1 FROM latest WHERE user_id=r.owner_id)
 UNION SELECT owner_id,'beauty' FROM beauty_businesses WHERE identity_status='verified'
 UNION SELECT owner_id,'services' FROM services_businesses WHERE identity_status='verified'
 ), inventory AS (
 SELECT source, CASE
 WHEN is_banned OR kyc_status NOT IN ('approved','not_submitted','not_verified') THEN 'central_block'
 WHEN kyc_expires_at<=now() THEN 'expired'
 WHEN kyc_country IS NOT NULL AND kyc_country IS DISTINCT FROM country THEN 'country_changed'
 WHEN kyc_status<>'approved' THEN 'legacy_only'
 WHEN kyc_expires_at IS NULL OR kyc_country IS NULL OR kyc_policy_version IS NULL OR kyc_consent_at IS NULL OR kyc_decision_mode IS NULL THEN 'missing_provenance'
 ELSE 'central_record' END AS category
 FROM sources JOIN users ON users.id=subject)
 SELECT source,category,count(*)::int AS accounts FROM inventory GROUP BY source,category ORDER BY source,category`);
    return result.rows;
  });
}
