import { createHmac } from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { normalizeEvidence } from "./identityImage";
import { logger } from "./logger";
import {
  privateIdentityStorage,
  removeIdentityImage,
  storeIdentityImage,
} from "./wasabi";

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
  const failed: string[] = [];
  for (let i = 0; i < 100; i++) {
    const more = await db.transaction(async (tx) => {
      const {
        rows: [row],
      } = await tx.execute(
        sql`SELECT object_key FROM identity_evidence WHERE (delete_after<=now() OR subject IS NULL) AND object_key <> ALL(${sql.param(failed)}::text[]) ORDER BY delete_after LIMIT 1 FOR UPDATE SKIP LOCKED`,
      );
      if (!row) return false;
      try {
        await removeIdentityImage(String(row.object_key));
      } catch {
        // Keep the failed record for the next sweep without starving later rows.
        failed.push(String(row.object_key));
        return true;
      }
      await tx.execute(
        sql`DELETE FROM identity_evidence WHERE object_key=${row.object_key}`,
      );
      return true;
    });
    if (!more) break;
  }
  if (failed.length)
    logger.error(
      { count: failed.length },
      "Private evidence deletion pending retry",
    );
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

// Legacy module forms use the same private storage, retention and reuse controls.
export async function storeModuleEvidence(
  subject: number,
  prefix: string,
  buffer: Buffer,
  mimetype: string,
  consentVersion?: string,
) {
  const {
    rows: [user],
  } = await db.execute(
    sql`SELECT country FROM users WHERE id=${subject} AND NOT is_banned`,
  );
  const country = String(user?.country ?? "");
  const policy = countryPolicy(country),
    secret = process.env.IDV_EVIDENCE_SECRET;
  if (
    !policy ||
    (prefix.startsWith("driver-docs/") && consentVersion !== policy.version) ||
    !secret ||
    secret.length < 32 ||
    !privateIdentityStorage() ||
    !process.env.IDV_MANUAL_COUNTRIES?.split("|").includes(country)
  )
    throw Error("Private evidence collection unavailable");
  const image = await normalizeEvidence({ buffer, mimetype });
  const fingerprint = createHmac("sha256", secret).update(image).digest("hex");
  let key = "";
  try {
    return await db.transaction(async (tx) => {
      const same = await tx.execute(
        sql`SELECT 1 FROM users WHERE id=${subject} AND country=${country} AND NOT is_banned FOR UPDATE`,
      );
      if (!same.rows.length) throw Error();
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${fingerprint},0))`,
      );
      const duplicate = await tx.execute(
        sql`SELECT 1 FROM identity_evidence WHERE fingerprint=${fingerprint} AND subject IS DISTINCT FROM ${subject} LIMIT 1`,
      );
      if (duplicate.rows.length) throw Error("Evidence requires review");
      if (consentVersion)
        await tx.execute(
          sql`INSERT INTO identity_history(subject,actor,event) VALUES(${subject},${subject},${"driver_consent_" + consentVersion})`,
        );
      key = await storeIdentityImage(image, "image/jpeg", prefix);
      await tx.execute(
        sql`INSERT INTO identity_evidence(object_key,subject,fingerprint,delete_after) VALUES(${key},${subject},${fingerprint},now()+make_interval(days=>${policy.retentionDays}))`,
      );
      return key;
    });
  } catch {
    if (key) await removeIdentityImage(key).catch(() => undefined);
    throw Error("Unable to store private evidence");
  }
}
