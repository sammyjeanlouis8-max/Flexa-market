import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { logger } from "./logger";
import { privateIdentityStorage, removeIdentityImage } from "./wasabi";

export const identityMigrations = [
  {
    name: "users.identity_consent_v3",
    sql: `ALTER TABLE users ADD COLUMN IF NOT EXISTS kyc_policy_version text,
 ADD COLUMN IF NOT EXISTS kyc_draft_type text, ADD COLUMN IF NOT EXISTS kyc_country text, ADD COLUMN IF NOT EXISTS kyc_delete_after timestamptz`,
  },
  {
    name: "users.identity_evidence_v3",
    sql: `CREATE TABLE IF NOT EXISTS identity_evidence(
 object_key text PRIMARY KEY, subject integer REFERENCES users(id) ON DELETE SET NULL,
 fingerprint text NOT NULL, delete_after timestamptz NOT NULL)`,
  },
  {
    name: "users.identity_fingerprint_v3",
    sql: "CREATE INDEX IF NOT EXISTS identity_reuse ON identity_evidence(fingerprint)",
  },
  {
    name: "users.identity_expiry_v3",
    sql: "CREATE INDEX IF NOT EXISTS identity_expiry ON identity_evidence(delete_after)",
  },
];

export function countryPolicy(country: string) {
  try {
    const policies = JSON.parse(process.env.IDV_COUNTRY_POLICIES || "{}");
    if (!country || !Object.hasOwn(policies, country)) return null;
    const { version, noticeUrl, retentionDays } = policies[country];
    if (
      typeof version !== "string" ||
      !/^[a-zA-Z0-9._-]{1,64}$/.test(version) ||
      typeof noticeUrl !== "string" ||
      !Number.isSafeInteger(retentionDays) ||
      retentionDays < 1 ||
      retentionDays > 3650
    )
      return null;
    const notice = new URL(noticeUrl);
    if (notice.protocol !== "https:" || notice.username || notice.password)
      return null;
    return {
      version: String(version),
      noticeUrl: notice.href,
      retentionDays: Number(retentionDays),
    };
  } catch {
    return null;
  }
}

export async function expireEvidence() {
  await db.execute(sql`UPDATE users SET kyc_document_url=NULL,kyc_back_key=NULL,kyc_selfie_url=NULL,
 kyc_session=NULL,kyc_delete_after=NULL,
 kyc_status=CASE WHEN kyc_status IN ('pending','in_progress') THEN 'additional_information_required' ELSE kyc_status END
 WHERE kyc_delete_after<=now()`);
  if (!privateIdentityStorage()) return;
  for (let i = 0; i < 100; i++) {
    const more = await db.transaction(async (tx) => {
      const {
        rows: [row],
      } = await tx.execute(
        sql`SELECT object_key FROM identity_evidence WHERE delete_after<=now() OR subject IS NULL ORDER BY delete_after LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!row) return false;
      await removeIdentityImage(String(row.object_key));
      await tx.execute(
        sql`DELETE FROM identity_evidence WHERE object_key=${row.object_key}`,
      );
      return true;
    });
    if (!more) break;
  }
}

export function startEvidenceCleanup() {
  let running = false;
  const sweep = async () => {
    if (running) return;
    running = true;
    try {
      await expireEvidence();
    } catch {
      logger.error("Identity retention sweep failed");
    } finally {
      running = false;
    }
  };
  void sweep();
  setInterval(sweep, 300000).unref();
}
