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
  issue: { message?: string; path?: (string | number)[] } | undefined,
): { error: string; field?: string } {
  const field = issue?.path?.[0] as string | undefined;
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
    return sha256Hash(password) === hash;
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

type SessionTokenPayload = { userId: number; iat: number; issuedAtMs?: number };

export function generateToken(userId: number, replacementCutoff?: Date | null): string {
  // The replacement session must be strictly newer than a cutoff written by
  // this request (even if the clock has not advanced by a millisecond).
  const issuedAtMs = Math.max(Date.now(), replacementCutoff ? replacementCutoff.getTime() + 1 : 0);
  return jwt.sign({ userId, issuedAtMs, iat: Math.floor(issuedAtMs / 1000) }, JWT_SECRET, {
    expiresIn: getJwtExpiresIn() as jwt.SignOptions["expiresIn"],
  });
}

export function verifyToken(token: string): SessionTokenPayload | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as SessionTokenPayload;
    if (!Number.isSafeInteger(payload.userId) || !Number.isSafeInteger(payload.iat)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** Legacy sessions retain seconds precision; an ambiguous equal cutoff fails closed. */
export function isSessionRevoked(payload: SessionTokenPayload, cutoff: Date | string | null | undefined): boolean {
  if (!cutoff) return false;
  const precise = payload.issuedAtMs;
  const issuedAt = typeof precise === "number" && Number.isSafeInteger(precise)
    && Math.floor(precise / 1000) === payload.iat ? precise : payload.iat * 1000;
  return issuedAt <= new Date(cutoff).getTime();
}

export function extractToken(authHeader?: string): string | null {
  if (!authHeader) return null;
  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0] !== "Bearer") return null;
  return parts[1];
}

export function generatePhoneToken(phone: string, country: string): string {
  return jwt.sign({ phone, country, type: "phone-verified" }, JWT_SECRET, { expiresIn: "30m" });
}

export function verifyPhoneToken(token: string): { phone: string; country: string } | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { phone: string; country: string; type: string };
    if (payload.type !== "phone-verified") return null;
    return { phone: payload.phone, country: payload.country };
  } catch {
    return null;
  }
}

export function generateOtp(): string {
  return String(crypto.randomInt(100000, 1000000));
}
