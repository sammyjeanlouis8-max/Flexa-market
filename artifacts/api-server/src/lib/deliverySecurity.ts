/**
 * Cryptographically secure delivery / return confirmation codes and PIN
 * attempt / lockout helpers for Haiti domestic Flexa Driver deliveries.
 *
 * PINs must never be logged, pushed to drivers/sellers, or regenerated with
 * Math.random(). Callers own SMS / email / buyer-only notification fan-out.
 */
import { randomInt, randomBytes } from "node:crypto";

/** Six-digit buyer delivery PIN / seller return confirmation code. */
export const DELIVERY_CODE_MIN = 100000;
export const DELIVERY_CODE_MAX_EXCLUSIVE = 1000000;

/** Failed PIN attempts before temporary lockout (configurable via env). */
export const DEFAULT_PIN_MAX_ATTEMPTS = 5;

/** Lockout duration after max failed PIN attempts. */
export const DEFAULT_PIN_LOCKOUT_MS = 15 * 60 * 1000;

/** Default PIN lifetime from generation / rotation (48h). */
export const DEFAULT_PIN_TTL_MS = 48 * 60 * 60 * 1000;

const TRACKING_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/I/1

export function resolvePinMaxAttempts(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.DELIVERY_PIN_MAX_ATTEMPTS ?? DEFAULT_PIN_MAX_ATTEMPTS);
  if (!Number.isFinite(raw) || raw < 1 || raw > 20) return DEFAULT_PIN_MAX_ATTEMPTS;
  return Math.floor(raw);
}

export function resolvePinLockoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.DELIVERY_PIN_LOCKOUT_MS ?? DEFAULT_PIN_LOCKOUT_MS);
  if (!Number.isFinite(raw) || raw < 60_000) return DEFAULT_PIN_LOCKOUT_MS;
  return Math.floor(raw);
}

export function resolvePinTtlMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.DELIVERY_PIN_TTL_MS ?? DEFAULT_PIN_TTL_MS);
  if (!Number.isFinite(raw) || raw < 60_000) return DEFAULT_PIN_TTL_MS;
  return Math.floor(raw);
}

/** Cryptographically secure 6-digit numeric code (100000–999999). */
export function genDeliveryCode(): string {
  return randomInt(DELIVERY_CODE_MIN, DELIVERY_CODE_MAX_EXCLUSIVE).toString();
}

/** Cryptographically secure FM-XXXXXXXXX tracking number. */
export function generateTrackingNumber(): string {
  const bytes = randomBytes(9);
  let rand = "";
  for (let i = 0; i < 9; i++) {
    rand += TRACKING_CHARS[bytes[i]! % TRACKING_CHARS.length];
  }
  return `FM-${rand}`;
}

export function pinExpiresAt(from: Date = new Date(), ttlMs = resolvePinTtlMs()): Date {
  return new Date(from.getTime() + ttlMs);
}

export type PinGateState = {
  attemptCount: number | null | undefined;
  lockedUntil: Date | string | null | undefined;
  expiresAt: Date | string | null | undefined;
  codeVerifiedAt?: Date | string | null | undefined;
};

export type PinGateResult =
  | { ok: true }
  | { ok: false; status: 409 | 410 | 423 | 429; error: string; retryAfterMs?: number };

function asDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Pre-check before comparing the submitted code.
 * Does not increment attempts — callers record failures separately.
 */
export function evaluatePinGate(
  state: PinGateState,
  now: Date = new Date(),
  opts?: { maxAttempts?: number },
): PinGateResult {
  if (state.codeVerifiedAt) {
    return { ok: false, status: 409, error: "Delivery already confirmed" };
  }

  const lockedUntil = asDate(state.lockedUntil);
  if (lockedUntil && lockedUntil.getTime() > now.getTime()) {
    return {
      ok: false,
      status: 423,
      error: "Too many failed attempts. Try again later.",
      retryAfterMs: lockedUntil.getTime() - now.getTime(),
    };
  }

  const expiresAt = asDate(state.expiresAt);
  if (expiresAt && expiresAt.getTime() <= now.getTime()) {
    return { ok: false, status: 410, error: "Confirmation code expired" };
  }

  const maxAttempts = opts?.maxAttempts ?? resolvePinMaxAttempts();
  const attempts = state.attemptCount ?? 0;
  if (attempts >= maxAttempts && lockedUntil && lockedUntil.getTime() > now.getTime()) {
    return {
      ok: false,
      status: 429,
      error: "Too many failed attempts. Try again later.",
      retryAfterMs: lockedUntil.getTime() - now.getTime(),
    };
  }

  return { ok: true };
}

/** Compute next attempt / lockout fields after a wrong code. */
export function nextFailedPinState(
  currentAttempts: number | null | undefined,
  now: Date = new Date(),
  opts?: { maxAttempts?: number; lockoutMs?: number },
): { pinAttemptCount: number; pinLockedUntil: Date | null } {
  const maxAttempts = opts?.maxAttempts ?? resolvePinMaxAttempts();
  const lockoutMs = opts?.lockoutMs ?? resolvePinLockoutMs();
  const pinAttemptCount = (currentAttempts ?? 0) + 1;
  const pinLockedUntil =
    pinAttemptCount >= maxAttempts ? new Date(now.getTime() + lockoutMs) : null;
  return { pinAttemptCount, pinLockedUntil };
}

/** Reset attempt counters when a new code is issued. */
export function freshPinSecurityFields(now: Date = new Date()): {
  pinAttemptCount: number;
  pinLockedUntil: null;
  verificationCodeExpiresAt: Date;
} {
  return {
    pinAttemptCount: 0,
    pinLockedUntil: null,
    verificationCodeExpiresAt: pinExpiresAt(now),
  };
}

export function freshReturnCodeSecurityFields(): {
  returnCodeAttemptCount: number;
  returnCodeLockedUntil: null;
} {
  return {
    returnCodeAttemptCount: 0,
    returnCodeLockedUntil: null,
  };
}
