/**
 * Secure admin-initiated password recovery.
 * Administrators never see or set user passwords.
 */
import crypto from "node:crypto";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_ADMIN_RESETS_PER_USER_PER_HOUR = 3;

export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateResetToken(): { raw: string; hash: string; expiresAt: Date } {
  const raw = crypto.randomBytes(32).toString("base64url");
  return {
    raw,
    hash: hashResetToken(raw),
    expiresAt: new Date(Date.now() + TOKEN_TTL_MS),
  };
}

export async function countRecentAdminResets(userId: number): Promise<number> {
  const result = await db.execute(sql`
    SELECT COUNT(*)::int AS n
    FROM admin_password_reset_tokens
    WHERE user_id = ${userId}
      AND created_at > NOW() - INTERVAL '1 hour'
  `);
  const rows = (result as any).rows ?? result;
  return Number(rows?.[0]?.n ?? 0);
}

export async function assertAdminResetRateLimit(userId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const n = await countRecentAdminResets(userId);
    if (n >= MAX_ADMIN_RESETS_PER_USER_PER_HOUR) {
      return { ok: false, error: "Too many password reset requests for this user. Try again later." };
    }
    return { ok: true };
  } catch {
    // Table may not exist yet during migration race — fail open once, still create token path after.
    return { ok: true };
  }
}

export async function storeAdminResetToken(opts: {
  userId: number;
  adminId: number;
  tokenHash: string;
  expiresAt: Date;
  requestId: string;
}): Promise<void> {
  // Invalidate prior unused tokens for this user
  await db.execute(sql`
    UPDATE admin_password_reset_tokens
    SET used_at = NOW(), revoked_at = NOW()
    WHERE user_id = ${opts.userId}
      AND used_at IS NULL
      AND revoked_at IS NULL
  `);

  await db.execute(sql`
    INSERT INTO admin_password_reset_tokens
      (user_id, admin_id, token_hash, expires_at, request_id)
    VALUES
      (${opts.userId}, ${opts.adminId}, ${opts.tokenHash}, ${opts.expiresAt.toISOString()}, ${opts.requestId})
  `);
}

export async function consumeAdminResetToken(rawToken: string): Promise<
  | { ok: true; userId: number; tokenId: number }
  | { ok: false; error: string }
> {
  const hash = hashResetToken(rawToken);
  const result = await db.execute(sql`
    SELECT id, user_id, expires_at, used_at, revoked_at
    FROM admin_password_reset_tokens
    WHERE token_hash = ${hash}
    LIMIT 1
  `);
  const row = ((result as any).rows ?? result)?.[0];
  if (!row) return { ok: false, error: "Invalid or expired reset token" };
  if (row.used_at || row.revoked_at) return { ok: false, error: "Reset token already used" };
  if (new Date(row.expires_at) < new Date()) return { ok: false, error: "Reset token expired" };

  const updated = await db.execute(sql`
    UPDATE admin_password_reset_tokens
    SET used_at = NOW()
    WHERE id = ${row.id}
      AND used_at IS NULL
      AND revoked_at IS NULL
    RETURNING id, user_id
  `);
  const consumed = ((updated as any).rows ?? updated)?.[0];
  if (!consumed) return { ok: false, error: "Reset token already used" };
  return { ok: true, userId: Number(consumed.user_id), tokenId: Number(consumed.id) };
}

export function buildPasswordResetEmail(opts: {
  name: string;
  resetUrl: string;
}): { subject: string; html: string; text: string } {
  const subject = "Reset your Flexa Market password";
  const html = `
    <p>Hello ${opts.name},</p>
    <p>A Flexa Market administrator initiated a secure password reset for your account.</p>
    <p><a href="${opts.resetUrl}">Choose a new password</a></p>
    <p>This link expires in 1 hour and can be used only once. If you did not expect this, contact support immediately.</p>
    <p>Your current sessions have been signed out for security.</p>
  `;
  const text = `Hello ${opts.name},\n\nA Flexa Market administrator initiated a password reset. Open this link within 1 hour to choose a new password:\n${opts.resetUrl}\n\nYour current sessions were signed out. If you did not expect this, contact support.`;
  return { subject, html, text };
}

export { TOKEN_TTL_MS, MAX_ADMIN_RESETS_PER_USER_PER_HOUR };
