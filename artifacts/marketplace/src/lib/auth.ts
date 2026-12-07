export const getToken = (): string | null => {
  return localStorage.getItem("flexamarket_token");
};

export const setToken = (token: string): void => {
  localStorage.setItem("flexamarket_token", token);
};

export const clearToken = (): void => {
  localStorage.removeItem("flexamarket_token");
};

/**
 * True only when the API explicitly signals a suspended/banned account.
 * Bare HTTP 403 (Cloudflare challenge HTML, WAF, etc.) must NOT send
 * users to the suspended screen or look like a hard connection failure.
 */
export function isSuspendedAuthError(
  status: number | undefined,
  data: unknown,
): boolean {
  const payload =
    data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  if (payload.suspended === true) return true;
  const msg = String(payload.error ?? "").toLowerCase();
  return (
    msg.includes("suspend") ||
    msg.includes("sispann") ||
    msg.includes("banned")
  );
}

/**
 * Unreachable / deploy-window failures.
 * - status 0 / undefined → browser never got a usable HTTP response (TLS, DNS,
 *   connection reset, aborted fetch during App Platform cutover)
 * - status >= 500 → origin/proxy error (often mid-redeploy)
 *
 * Do NOT treat 429, 401, 403, or 428 as unreachable.
 */
export function isUnreachableAuthStatus(status: number | undefined): boolean {
  return status === 0 || status === undefined || status >= 500;
}

export type AuthFailureKind =
  | "network"
  | "server"
  | "rate_limit"
  | "suspended"
  | "credentials"
  | "eula"
  | "unknown";

/**
 * Classify auth failures for user-facing copy without exposing secrets,
 * stack traces, or provider internals.
 */
export function classifyAuthFailure(
  status: number | undefined,
  data: unknown,
): AuthFailureKind {
  if (isSuspendedAuthError(status, data)) return "suspended";
  if (status === 429) return "rate_limit";
  if (status === 428) return "eula";
  if (status === 0 || status === undefined) return "network";
  if (typeof status === "number" && status >= 500) return "server";
  if (status === 401 || status === 400) return "credentials";
  return "unknown";
}

/** i18n key for classified auth failures (safe public strings only). */
export function authFailureMessageKey(kind: AuthFailureKind): string {
  switch (kind) {
    case "network":
      return "auth.networkError";
    case "server":
      return "auth.serverUnavailable";
    case "rate_limit":
      return "auth.rateLimited";
    case "eula":
      return "auth.eulaRequired";
    case "suspended":
      return "auth.accountSuspended";
    case "credentials":
      return "auth.invalidCredentials";
    default:
      return "auth.loginFailed";
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Transient statuses worth auto-retrying on login (deploy cutovers).
 * Never retry credential / validation / suspend responses.
 */
export function shouldRetryAuthStatus(status: number | undefined): boolean {
  return isUnreachableAuthStatus(status);
}
