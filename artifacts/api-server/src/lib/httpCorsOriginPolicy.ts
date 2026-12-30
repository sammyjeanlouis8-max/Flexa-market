import cors from "cors";
import type { RequestHandler } from "express";

const FIRST_PARTY_ORIGINS = new Set([
  "https://flexamarket.com",
  "https://www.flexamarket.com",
  // Exact production failover from mobile/lib/apiBase.ts; never allow *.ondigitalocean.app.
  "https://lionfish-app-feohg.ondigitalocean.app",
]);

interface CorsPolicyOptions {
  nodeEnv?: string;
  additionalOrigins?: string;
}

/** Exact serialized origins only. No wildcard or arbitrary subdomain matching. */
function secureConfiguredOrigin(value: string): string | undefined {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.origin !== value || parsed.username || parsed.password) return undefined;
    return parsed.origin;
  } catch {
    return undefined;
  }
}

export function createHttpCorsOriginPolicy(options: CorsPolicyOptions = {}) {
  const allowed = new Set(FIRST_PARTY_ORIGINS);
  for (const raw of (options.additionalOrigins ?? "").split(",")) {
    const origin = secureConfiguredOrigin(raw.trim());
    if (origin) allowed.add(origin);
  }
  const localDevelopment = options.nodeEnv === "development" || options.nodeEnv === "test";

  return (origin: string | undefined): boolean => {
    // Native clients and server-to-server webhooks need no CORS response header.
    // False here suppresses CORS headers; authentication and request routing are unchanged.
    if (!origin) return false;
    if (allowed.has(origin)) return true;
    if (!localDevelopment) return false;
    try {
      const url = new URL(origin);
      return url.origin === origin
        && (url.protocol === "http:" || url.protocol === "https:")
        && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    } catch {
      return false;
    }
  };
}

/** Vary on Origin even when CORS headers are suppressed, so shared caches
 * do not reuse a no-Origin/denied response for an allowed browser request. */
export function createHttpCorsMiddleware(options: CorsPolicyOptions = {}): RequestHandler {
  const allowed = createHttpCorsOriginPolicy(options);
  const middleware = cors({ origin: (origin, callback) => callback(null, allowed(origin)) });
  return (req, res, next) => {
    res.vary("Origin");
    return middleware(req, res, next);
  };
}
