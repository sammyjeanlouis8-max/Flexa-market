import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";

if (!process.env.SESSION_SECRET) {
  throw new Error("SESSION_SECRET environment variable must be set — refusing to start without it.");
}

const JWT_SECRET = process.env.SESSION_SECRET;
const BCRYPT_WORK_FACTOR = 12;

/** Minimum length for new passwords (register, reset, change). Keep in sync with clients. */
export const MIN_PASSWORD_LENGTH = 8;

/**
 * Map a Zod issue from RegisterBody into a user-facing error.
 * Prefer Zod's specific message (e.g. password min length) over a generic
 * "required or invalid" string that hides the real fix.
 */
export function formatRegisterValidationError(
  issue: { message?: string; path?: readonly PropertyKey[] } | undefined,
): { error: string; field?: string } {
  const firstPath = issue?.path?.[0];
  const field = typeof firstPath === "string" ? firstPath
    : typeof firstPath === "number" ? String(firstPath) : undefined;
  const zodMessage = typeof issue?.message === "string" ? issue.message.trim() : "";
  const looksGeneric =
    !zodMessage ||
    /^required$/i.test(zodMessage) ||
    /^invalid/i.test(zodMessage) ||
    /received\s+undefined/i.test(zodMessage);
  const FIELD_LABELS: Record<string, string> = {
    name: "Full name",
    email: "Email",
    password: "Password",
    phone: "Phone number",
    country: "Country",
  };
  const label = field ? (FIELD_LABELS[field] ?? field) : null;
  const error = !looksGeneric
    ? zodMessage
    : label
      ? `${label} is required or invalid`
      : (zodMessage || "Invalid request");
  return { error, field };
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

function isSha256Hash(hash: string): boolean {
  return SHA256_HEX_RE.test(hash);
}

function sha256Hash(password: string): string {
  return crypto.createHash("sha256").update(password + JWT_SECRET).digest("hex");
}

export function hashPassword(password: string): string {
  return bcrypt.hashSync(password, BCRYPT_WORK_FACTOR);
}

export function verifyPassword(password: string, hash: string): boolean {
  if (!hash || hash === "PHONE_ONLY_NO_PASSWORD" || hash.startsWith("!deleted!")) {
    return false;
  }
  if (isSha256Hash(hash)) {
    // Preserve the exact case-sensitive legacy hash comparison.
    const expected = Buffer.from(sha256Hash(password), "utf8");
    const supplied = Buffer.from(hash, "utf8");
    return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
  }
  return bcrypt.compareSync(password, hash);
}

export function isLegacySha256Hash(hash: string): boolean {
  return isSha256Hash(hash);
}

/** Access-token TTL. Override with JWT_EXPIRES_IN (e.g. 7d, 14d, 24h). Default 7d (CORE-011). */
export function getJwtExpiresIn(): string {
  const raw = String(process.env.JWT_EXPIRES_IN || "7d").trim();
  return /^\d+[smhd]$/i.test(raw) ? raw : "7d";
}

/** Seconds an authenticator check stays valid for staff access on the same session. */
export const ADMIN_MFA_SESSION_SECONDS = 12 * 60 * 60;

/** `mfaAt` is the unix time of the session's last authenticator check. */
export function generateToken(userId: number, mfaAt?: number): string {
  return jwt.sign(mfaAt ? { userId, mfaAt } : { userId }, JWT_SECRET, { expiresIn: getJwtExpiresIn() as jwt.SignOptions["expiresIn"] });
}

export type TokenPayload = { userId: number; iat: number; mfaAt?: number };

export function hasFreshAdminMfa(payload: TokenPayload): boolean {
  return !!payload.mfaAt && Date.now() / 1000 - payload.mfaAt < ADMIN_MFA_SESSION_SECONDS;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as TokenPayload;
    return payload;
  } catch {
    return null;
  }
}

export function extractToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") return null;
  return parts[1];
}

/** `userId` is the account whose email received the code, or null if the phone had no account. */
export function generatePhoneToken(phone: string, country: string, userId: number | null): string {
  return jwt.sign({ phone, country, userId, type: "phone-verified" }, JWT_SECRET, { expiresIn: "30m" });
}

export function verifyPhoneToken(token: string): { phone: string; country: string; userId: number | null } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { phone: string; country: string; userId?: number | null; type: string };
    if (payload.type !== "phone-verified") return null;
    return { phone: payload.phone, country: payload.country, userId: payload.userId ?? null };
  } catch {
    return null;
  }
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}
