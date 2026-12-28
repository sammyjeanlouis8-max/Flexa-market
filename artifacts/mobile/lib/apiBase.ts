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
  if (process.env.EXPO_PUBLIC_DEVICE_QA === "1" && !/^flexa-device-qa-[a-z0-9-]+\.ondigitalocean\.app$/.test(domain)) {
    throw new Error("Device QA requires its isolated DigitalOcean hostname");
  }
  return `https://${domain}/api`;
}

/** Ordered bases to try when the primary host is unreachable. */
export function getApiBaseCandidates(): string[] {
  const primary = getBaseUrl();
  const ordered = process.env.EXPO_PUBLIC_DEVICE_QA === "1" ? [primary] : [primary, APEX_API, DO_APP_API];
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
