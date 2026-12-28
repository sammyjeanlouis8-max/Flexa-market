/**
 * Stripe Connect status + onboard / dashboard links for sellers.
 * Uses /api/stripe/connect/* — no FM Wallet.
 */
import { getApiBase } from "./api";

export type StripeConnectStatus = {
  stripeAccountId?: string | null;
  stripeAccountStatus?: string | null;
  chargesEnabled?: boolean;
  payoutsEnabled?: boolean;
  detailsSubmitted?: boolean;
  country?: string | null;
  error?: string;
};

type AuthOpts = { token: string; signal?: AbortSignal };

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchStripeConnectStatus(opts: AuthOpts): Promise<StripeConnectStatus> {
  const res = await fetch(`${getApiBase()}/stripe/connect/status`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) {
    return { error: data.error || `Connect status failed (${res.status})` };
  }
  return data as StripeConnectStatus;
}

export async function createStripeConnectOnboardLink(
  opts: AuthOpts,
): Promise<{ url: string }> {
  const res = await fetch(`${getApiBase()}/stripe/connect/onboard`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    body: "{}",
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok || !data.url) {
    const err = new Error(data.error || `Connect onboard failed (${res.status})`) as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return { url: String(data.url) };
}

export async function createStripeConnectDashboardLink(
  opts: AuthOpts,
): Promise<{ url: string }> {
  const res = await fetch(`${getApiBase()}/stripe/connect/dashboard`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    body: "{}",
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok || !data.url) {
    throw new Error(data.error || `Connect dashboard failed (${res.status})`);
  }
  return { url: String(data.url) };
}
