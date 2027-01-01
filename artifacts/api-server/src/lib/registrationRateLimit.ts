import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { REGISTRATION_ATTEMPTS_PER_HOUR } from "./accountSharingPolicy";

const WINDOW_MS = 60 * 60 * 1000;
export const REGISTRATION_IDENTITY_ATTEMPTS_PER_HOUR = 5;

// Same normalization as registration. A client-provided device ID is not
// trusted as an exemption; changing it cannot reset either quota.
function identityKey(req: Request): string {
  const ip = ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown");
  const raw = req.body?.email;
  const email = typeof raw === "string" && raw.length <= 320
    ? raw.trim().toLowerCase()
    : "";
  const identity = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "invalid";
  return `${ip}:${createHash("sha256").update(identity).digest("hex")}`;
}

function registrationCooldown(_req: Request, res: Response): void {
  const raw = Number(res.getHeader("Retry-After"));
  const seconds = Number.isFinite(raw) && raw > 0
    ? Math.min(WINDOW_MS / 1000, Math.ceil(raw))
    : WINDOW_MS / 1000;
  res.setHeader("Retry-After", String(seconds));
  res.status(429).json({
    error: `Too many attempts. Please wait ${Math.ceil(seconds / 60)} minute(s) and try again. Existing accounts remain active.`,
    code: "REGISTRATION_RATE_LIMITED",
    retryAfterSeconds: seconds,
  });
}

/**
 * Identity throttling comes first to stop repeated attempts by one address
 * from exhausting the shared network budget. The existing aggregate IP
 * limit remains unchanged; there is no exemption for devices or emails.
 * Only POST /auth/register is mounted with these guards.
 */
export function createRegistrationLimiters() {
  const identityLimiter = rateLimit({
    windowMs: WINDOW_MS,
    max: REGISTRATION_IDENTITY_ATTEMPTS_PER_HOUR,
    keyGenerator: identityKey,
    standardHeaders: true,
    legacyHeaders: false,
    handler: registrationCooldown,
  });
  const networkLimiter = rateLimit({
    windowMs: WINDOW_MS,
    max: REGISTRATION_ATTEMPTS_PER_HOUR,
    standardHeaders: true,
    legacyHeaders: false,
    handler: registrationCooldown,
  });
  return [identityLimiter, networkLimiter] as const;
}
