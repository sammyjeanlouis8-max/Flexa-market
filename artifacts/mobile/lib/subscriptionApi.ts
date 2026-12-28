import { getApiBase } from "./api";

export type SubscriptionPlan = {
  id: string;
  name: string;
  priceUsd: number;
  tier: number;
  videoEnabled?: boolean;
  maxListings?: number | null;
  featuredBadge?: boolean;
  features?: { key: string; count?: number }[];
};

export type MySubscription = {
  plan: string;
  planName: string;
  tier: number;
  videoEnabled?: boolean;
  maxListings?: number | null;
  featuredBadge?: boolean;
  priceUsd?: number;
  expiresAt: string | null;
  isExpired: boolean;
  status: string;
  cancelAtPeriodEnd?: boolean;
  billingProvider?: string | null;
  source?: string | null;
  activeMarketListings?: number;
  professionalModules?: boolean;
  entitlementPlanId?: string;
};

export type NativeEntitlement = {
  sellerSubscriptionsEnabled: boolean;
  entitlement: {
    planId: string;
    rawPlan: string;
    displayName: string;
    marketListingLimit: number | null;
    professionalModules: boolean;
    videoEnabled: boolean;
    targetPriceUsd: number;
  };
  activeMarketListings: number;
  expiresAt: string | null;
  status: string;
  cancelAtPeriodEnd: boolean;
  billingProvider: string | null;
  source: string | null;
  paidActive: boolean;
  canPurchaseNative: boolean;
  revenueCatAppUserId: string;
  pendingSync: boolean;
};

type AuthOpts = { token: string; signal?: AbortSignal };

async function readJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export async function fetchSubscriptionPlans(
  opts: { signal?: AbortSignal } = {},
): Promise<SubscriptionPlan[]> {
  const res = await fetch(`${getApiBase()}/subscription/plans`, {
    headers: { Accept: "application/json" },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Plans failed (${res.status})`);
  return Array.isArray(data) ? data : [];
}

export async function fetchMySubscription(opts: AuthOpts): Promise<MySubscription> {
  const res = await fetch(`${getApiBase()}/subscription/my`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Subscription failed (${res.status})`);
  return data as MySubscription;
}

export async function fetchNativeEntitlement(opts: AuthOpts): Promise<NativeEntitlement> {
  const res = await fetch(`${getApiBase()}/subscription/native/entitlement`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Entitlement failed (${res.status})`);
  return data as NativeEntitlement;
}

export async function pollNativePurchaseStatus(
  opts: AuthOpts & { plan?: string },
): Promise<{ active: boolean; plan: string | null; pending: boolean }> {
  const q = opts.plan ? `?plan=${encodeURIComponent(opts.plan)}` : "";
  const res = await fetch(`${getApiBase()}/subscription/native/purchase-status${q}`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${opts.token}`,
    },
    signal: opts.signal,
  });
  const data = await readJson(res);
  if (!res.ok) throw new Error(data.error || `Purchase status failed (${res.status})`);
  return {
    active: data.active === true,
    plan: data.plan ?? null,
    pending: !!data.pending,
  };
}

/** After store purchase: poll server webhook sync. Never treat device callback alone as access. */
export async function waitForNativePurchaseSync(
  opts: AuthOpts & { plan?: string; attempts?: number; intervalMs?: number },
): Promise<"synced" | "timeout"> {
  const attempts = opts.attempts ?? 30;
  const intervalMs = opts.intervalMs ?? 2000;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (opts.signal?.aborted) return "timeout";
  opts.signal?.addEventListener("abort", cancel);
  // Bound the whole confirmation window even if a status request stalls.
  const deadline = setTimeout(cancel, 60_000);
  try {
    for (let i = 0; i < attempts && !controller.signal.aborted; i++) {
      try {
        const s = await pollNativePurchaseStatus({
          token: opts.token,
          plan: opts.plan,
          signal: controller.signal,
        });
        if (s.active && (!opts.plan || s.plan === opts.plan)) return "synced";
      } catch {
        // A network error does not mean the store payment failed.
      }
      if (i + 1 < attempts && !controller.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
      }
    }
    return "timeout";
  } finally {
    clearTimeout(deadline);
    opts.signal?.removeEventListener("abort", cancel);
  }
}
