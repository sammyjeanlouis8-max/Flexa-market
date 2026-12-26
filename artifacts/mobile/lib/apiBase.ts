/**
 * Production API bases.
 * Apex flexamarket.com is the primary ingress; www currently fails TLS handshake
 * on some clients, so we always strip www. DigitalOcean app URL is a failover
 * when Cloudflare/DNS is unreachable from the device.
 */
const APEX_API = "https://flexamarket.com/api";
const DO_APP_API = "https://lionfish-app-feohg.ondigitalocean.app/api";

function normalizeDomain(raw: string | undefined | null): string {
  const trimmed = String(raw || "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  if (!trimmed) return "flexamarket.com";
  // Broken www TLS — force apex for our marketplace domain.
  return trimmed.replace(/^www\./i, "");
}

/** Synchronous API base used by the rest of the app. */
export function getBaseUrl(): string {
  const domain = normalizeDomain(process.env.EXPO_PUBLIC_DOMAIN);
  return `https://${domain}/api`;
}

function isProductionApiBase(base: string): boolean {
  return base === APEX_API || base === DO_APP_API;
}

/** Default hosted checkout stays in the same environment as the API. */
export function getCheckoutWebOrigin(): string {
  const api = getBaseUrl();
  const production = isProductionApiBase(api);
  const fallback = production ? "https://flexamarket.com" : api.replace(/\/api$/, "");
  const configured = process.env.EXPO_PUBLIC_WEB_ORIGIN?.trim().replace(/\/+$/, "");
  if (!configured) return fallback;
  try {
    const url = new URL(configured);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return fallback;
    const productionHost = isProductionApiBase(`https://${url.hostname.replace(/^www\./i, "")}/api`);
    // A staging API must not open a production payment page for its order ID.
    if (!production && productionHost) return fallback;
    return configured;
  } catch {
    return fallback;
  }
}

/** Ordered bases to try when the primary host is unreachable. */
export function getApiBaseCandidates(): string[] {
  const primary = getBaseUrl();
  // A custom host (staging, local QA, or another environment) must never
  // forward credentials or account creation to the production environment.
  if (!isProductionApiBase(primary)) return [primary];
  const ordered = [primary, APEX_API, DO_APP_API];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const b of ordered) {
    if (!seen.has(b)) {
      seen.add(b);
      out.push(b);
    }
  }
  return out;
}

/**
 * Fetch against the primary API, then failover hosts on network failure or 5xx.
 * 4xx responses are returned as-is (auth/validation errors).
 */
export async function fetchApiWithFailover(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  const bases = getApiBaseCandidates();
  let lastError: unknown = null;

  for (let i = 0; i < bases.length; i += 1) {
    const base = bases[i];
    try {
      const res = await fetch(`${base}${suffix}`, init);
      // Real client/auth errors — do not hop hosts.
      if (res.status > 0 && res.status < 500) return res;
      // 5xx: try next host if any remain.
      if (i < bases.length - 1) continue;
      return res;
    } catch (e) {
      lastError = e;
      if (i < bases.length - 1) continue;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Can't reach the server right now.");
}
