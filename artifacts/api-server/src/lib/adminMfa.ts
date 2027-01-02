/**
 * Administrative MFA (TOTP).
 * Required for admins and super admins: middlewares/auth.ts withholds their
 * role until the session passes a check. Optional for moderators.
 * Once enrolled, critical actions also require X-Admin-Mfa-Code.
 * Secrets are never returned after enrollment confirmation.
 */
import crypto from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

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
  const cleaned = input.replace(/=+$/, "").toUpperCase().replace(/[^A-Z2-7]/g, "");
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
  return Array.from({ length: count }, () => crypto.randomBytes(5).toString("hex"));
}

export function hashRecoveryCode(code: string): string {
  return crypto.createHash("sha256").update(code.trim().toLowerCase()).digest("hex");
}

/** RFC 6238 TOTP (SHA-1, 30s, 6 digits) with ±1 window. */
export function verifyTotp(secretBase32: string, code: string, window = 1): boolean {
  const cleaned = String(code ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(cleaned)) return false;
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
    if (otp === cleaned) return true;
  }
  return false;
}

export function buildOtpauthUrl(opts: { email: string; secret: string }): string {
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
    const row = ((result as any).rows ?? result)?.[0];
    if (!row) return { enrolled: false, enabled: false, enrolledAt: null };
    return {
      enrolled: true,
      enabled: Boolean(row.enabled),
      enrolledAt: row.enrolled_at ? new Date(row.enrolled_at).toISOString() : null,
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
  options: { failClosed?: boolean } = {},
): Promise<string | null> {
  try {
    const result = await db.execute(sql`
      SELECT secret_encrypted, enabled
      FROM admin_mfa_secrets
      WHERE user_id = ${userId}
      LIMIT 1
    `);
    const row = ((result as any).rows ?? result)?.[0];
    if (!row || !row.enabled) return null; // soft migration — not enrolled ⇒ pass
    if (!code || !verifyTotp(String(row.secret_encrypted), String(code))) {
      // Try recovery codes
      if (code) {
        const hash = hashRecoveryCode(String(code));
        const used = await db.execute(sql`
          UPDATE admin_mfa_recovery_codes
          SET used_at = NOW()
          WHERE user_id = ${userId}
            AND code_hash = ${hash}
            AND used_at IS NULL
          RETURNING id
        `);
        if (((used as any).rows ?? used)?.[0]) return null;
      }
      return "Multi-factor authentication code required for this action";
    }
    return null;
  } catch {
    return options.failClosed ? "MFA verification unavailable. Try again later." : null;
  }
}

/** Store plaintext TOTP secret server-side only; never send after confirm. */
export async function upsertPendingMfaSecret(userId: number, secret: string): Promise<void> {
  await db.execute(sql`
    INSERT INTO admin_mfa_secrets (user_id, secret_encrypted, enabled, enrolled_at)
    VALUES (${userId}, ${secret}, false, NULL)
    ON CONFLICT (user_id) DO UPDATE
      SET secret_encrypted = EXCLUDED.secret_encrypted,
          enabled = false,
          enrolled_at = NULL,
          updated_at = NOW()
      WHERE admin_mfa_secrets.enabled = false
  `);
}

export async function enableMfa(userId: number): Promise<void> {
  await db.execute(sql`
    UPDATE admin_mfa_secrets
    SET enabled = true, enrolled_at = COALESCE(enrolled_at, NOW()), updated_at = NOW()
    WHERE user_id = ${userId}
  `);
}

export async function replaceRecoveryCodes(userId: number, codes: string[]): Promise<void> {
  await db.execute(sql`DELETE FROM admin_mfa_recovery_codes WHERE user_id = ${userId}`);
  for (const code of codes) {
    await db.execute(sql`
      INSERT INTO admin_mfa_recovery_codes (user_id, code_hash)
      VALUES (${userId}, ${hashRecoveryCode(code)})
    `);
  }
}

export async function getPendingSecret(userId: number): Promise<string | null> {
  const result = await db.execute(sql`
    SELECT secret_encrypted, enabled FROM admin_mfa_secrets WHERE user_id = ${userId} LIMIT 1
  `);
  const row = ((result as any).rows ?? result)?.[0];
  if (!row || row.enabled) return null;
  return String(row.secret_encrypted);
}
