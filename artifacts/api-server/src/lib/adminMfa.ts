/**
 * Administrative MFA (TOTP) — soft migration.
 * Existing admins without MFA continue to work.
 * Once enrolled, critical actions require X-Admin-Mfa-Code.
 * Secrets are never returned after enrollment confirmation.
 */
import crypto from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";
import { openMfaSecret, sealMfaSecret } from "./adminMfaKeys";

const ISSUER = "Flexa Market Admin";

function base32Encode(buf: Buffer): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += alphabet[(value << (5 - bits)) & 31];
  return output;
}

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const cleaned = input
    .replace(/=+$/, "")
    .toUpperCase()
    .replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateRecoveryCodes(count = 8): string[] {
  return Array.from({ length: count }, () =>
    crypto.randomBytes(16).toString("hex"),
  );
}

export function hashRecoveryCode(code: string): string {
  return crypto
    .createHash("sha256")
    .update(code.trim().toLowerCase())
    .digest("hex");
}

/** RFC 6238 TOTP (SHA-1, 30s, 6 digits) with ±1 window. */
export function verifyTotp(secretBase32: string, code: string, window = 1) {
  return totpStep(secretBase32, code, window) !== null;
}
function totpStep(
  secretBase32: string,
  code: string,
  window = 1,
): number | null {
  const cleaned = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(cleaned)) return null;
  const key = base32Decode(secretBase32);
  const timestep = Math.floor(Date.now() / 1000 / 30);
  for (let w = -window; w <= window; w++) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(timestep + w));
    const hmac = crypto.createHmac("sha1", key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0xf;
    const bin =
      ((hmac[offset] & 0x7f) << 24) |
      ((hmac[offset + 1] & 0xff) << 16) |
      ((hmac[offset + 2] & 0xff) << 8) |
      (hmac[offset + 3] & 0xff);
    const otp = String(bin % 1_000_000).padStart(6, "0");
    if (crypto.timingSafeEqual(Buffer.from(otp), Buffer.from(cleaned)))
      return timestep + w;
  }
  return null;
}

export function buildOtpauthUrl(opts: {
  email: string;
  secret: string;
}): string {
  const label = encodeURIComponent(`${ISSUER}:${opts.email}`);
  return `otpauth://totp/${label}?secret=${opts.secret}&issuer=${encodeURIComponent(ISSUER)}&digits=6&period=30`;
}

export async function getAdminMfaStatus(userId: number): Promise<{
  enrolled: boolean;
  enabled: boolean;
  enrolledAt: string | null;
}> {
  try {
    const result = await db.execute(sql`
      SELECT enabled, enrolled_at
      FROM admin_mfa_secrets
      WHERE user_id = ${userId}
      LIMIT 1
    `);
    const row = result.rows[0];
    if (!row) return { enrolled: false, enabled: false, enrolledAt: null };
    return {
      enrolled: true,
      enabled: Boolean(row.enabled),
      enrolledAt: row.enrolled_at
        ? new Date(String(row.enrolled_at)).toISOString()
        : null,
    };
  } catch {
    return { enrolled: false, enabled: false, enrolledAt: null };
  }
}

/**
 * Soft step-up: only enforced when the actor has MFA enabled.
 * Returns null when OK, or an error message.
 */
export async function requireAdminMfaIfEnrolled(
  userId: number,
  code: string | undefined | null,
  options: { failClosed?: boolean; requireEnrolled?: boolean } = {},
): Promise<string | null> {
  try {
    // No submitted code means there is no token to consume. Avoid reading the
    // secret or starting a transaction just to check enrollment.
    if (!code) {
      if (options.requireEnrolled) return "MFA verification required";
      const result = await db.execute(
        sql`SELECT enabled FROM admin_mfa_secrets WHERE user_id=${userId}`,
      );
      return result.rows[0]?.enabled
        ? "Multi-factor authentication code required for this action"
        : null;
    }
    return await db.transaction(async (tx) => {
      const {
        rows: [row],
      } = await tx.execute(
        sql`SELECT enabled,secret_encrypted,last_used_step FROM admin_mfa_secrets WHERE user_id=${userId} FOR UPDATE`,
      );
      if (!row?.enabled)
        return options.requireEnrolled ? "MFA enrollment required" : null;
      const denied =
        "Multi-factor authentication code required for this action";
      if (typeof code !== "string" || code.length > 64) return denied;
      const secret = openMfaSecret(userId, String(row.secret_encrypted));
      const step = totpStep(secret, code);
      if (step !== null) {
        if (row.last_used_step !== null && step <= Number(row.last_used_step))
          return denied;
        await tx.execute(
          sql`UPDATE admin_mfa_secrets SET last_used_step=${step} WHERE user_id=${userId}`,
        );
        return null;
      }
      // Keep previously issued recovery codes valid. New codes contain 128 random bits.
      if (!/^(?:[a-f0-9]{10}|[a-f0-9]{32})$/i.test(code.trim())) return denied;
      const used = await tx.execute(
        sql`UPDATE admin_mfa_recovery_codes SET used_at=now() WHERE user_id=${userId} AND code_hash=${hashRecoveryCode(code)} AND used_at IS NULL RETURNING id`,
      );
      return used.rows.length ? null : denied;
    });
  } catch {
    return "MFA verification unavailable. Try again later.";
  }
}

export async function upsertPendingMfaSecret(userId: number, secret: string) {
  const sealed = sealMfaSecret(userId, secret);
  const result =
    await db.execute(sql`INSERT INTO admin_mfa_secrets(user_id,secret_encrypted,enabled) VALUES(${userId},${sealed},false)
 ON CONFLICT(user_id) DO UPDATE SET secret_encrypted=excluded.secret_encrypted,updated_at=now()
 WHERE NOT admin_mfa_secrets.enabled RETURNING user_id`);
  return result.rows.length === 1;
}

export async function confirmAdminMfa(userId: number, code: string) {
  return db.transaction(async (tx) => {
    const {
      rows: [row],
    } = await tx.execute(
      sql`SELECT secret_encrypted FROM admin_mfa_secrets WHERE user_id=${userId} AND NOT enabled AND updated_at>now()-interval '10 minutes' FOR UPDATE`,
    );
    if (!row) return null;
    const step = totpStep(
      openMfaSecret(userId, String(row.secret_encrypted)),
      code,
    );
    if (step === null) return null;
    const codes = generateRecoveryCodes();
    await tx.execute(
      sql`UPDATE admin_mfa_secrets SET enabled=true,enrolled_at=now(),updated_at=now(),last_used_step=${step} WHERE user_id=${userId}`,
    );
    await tx.execute(
      sql`DELETE FROM admin_mfa_recovery_codes WHERE user_id=${userId}`,
    );
    for (const recovery of codes)
      await tx.execute(
        sql`INSERT INTO admin_mfa_recovery_codes(user_id,code_hash) VALUES(${userId},${hashRecoveryCode(recovery)})`,
      );
    return codes;
  });
}

// Explicit, operator-controlled backfill and rotation. No secret leaves the process.
export async function rotateMfaBatch() {
  const active = process.env.ADMIN_MFA_ACTIVE_KEY_ID;
  if (!active) throw Error("MFA key unavailable");
  return db.transaction(async (tx) => {
    const { rows } = await tx.execute(
      sql`SELECT user_id,secret_encrypted FROM admin_mfa_secrets WHERE split_part(secret_encrypted,'.',2)<>${active} OR split_part(secret_encrypted,'.',1)<>'v1' ORDER BY user_id LIMIT 100 FOR UPDATE SKIP LOCKED`,
    );
    for (const row of rows) {
      const userId = Number(row.user_id),
        stored = String(row.secret_encrypted);
      const secret = /^[A-Z2-7]{32}$/.test(stored)
        ? stored
        : openMfaSecret(userId, stored);
      const sealed = sealMfaSecret(userId, secret);
      await tx.execute(
        sql`UPDATE admin_mfa_secrets SET secret_encrypted=${sealed} WHERE user_id=${userId}`,
      );
    }
    return rows.length;
  });
}

// Dry run and post-rotation verification. Check the active key even on an empty
// installation and authenticate every envelope, including the active version.
export async function inspectMfaKeys() {
  const active = process.env.ADMIN_MFA_ACTIVE_KEY_ID;
  const probe = generateTotpSecret();
  if (openMfaSecret(1, sealMfaSecret(1, probe)) !== probe)
    throw Error("MFA key unavailable");
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`,
    );
    const counts = { current: 0, legacy: 0, previous: 0 };
    let after = 0;
    for (;;) {
      const { rows } = await tx.execute(
        sql`SELECT user_id,secret_encrypted FROM admin_mfa_secrets WHERE user_id>${after} ORDER BY user_id LIMIT 100`,
      );
      if (!rows.length) return counts;
      for (const row of rows) {
        after = Number(row.user_id);
        const stored = String(row.secret_encrypted);
        if (/^[A-Z2-7]{32}$/.test(stored)) counts.legacy++;
        else {
          if (!/^[A-Z2-7]{32}$/.test(openMfaSecret(after, stored)))
            throw Error("Invalid MFA enrollment");
          if (stored.startsWith(`v1.${active}.`)) counts.current++;
          else counts.previous++;
        }
      }
    }
  });
}
