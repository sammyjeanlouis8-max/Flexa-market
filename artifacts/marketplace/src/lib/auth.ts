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

/** Prefer a clearer copy for unreachable API / deploy blips (status 0 or 5xx). */
export function isUnreachableAuthStatus(status: number | undefined): boolean {
  return status === 0 || status === undefined || status >= 500;
}
