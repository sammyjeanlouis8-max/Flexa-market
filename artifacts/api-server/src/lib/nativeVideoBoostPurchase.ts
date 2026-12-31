import { nativeVideoBoostPlanIdForProduct, type NativeVideoBoostPlanId } from "./boostTargeting";

type RevenueCatNonSubscription = {
  id?: string;
  is_sandbox?: boolean;
  purchase_date?: string;
  refunded_at?: string | null;
  store_transaction_id?: string;
};

type RevenueCatSubscriberResponse = {
  subscriber?: {
    non_subscriptions?: Record<string, RevenueCatNonSubscription[]>;
  };
};

export type VideoBoostPurchaseVerification =
  | { ok: true; planId: NativeVideoBoostPlanId; transactionId: string; sandbox: boolean; grossUsd: number | null }
  | { ok: false; reason: "unconfigured" | "not_found" | "upstream"; error: string };

function revenueCatSecret(): string | null {
  const key = process.env.REVENUECAT_SECRET_API_KEY || process.env.REVENUECAT_API_KEY;
  if (!key || !key.trim() || key.includes("$(")) return null;
  return key.trim();
}

type PurchaseInput = { userId: number; productId: string; transactionId: string };
type StorePurchase = {
  customer_id?: unknown;
  store_purchase_identifier?: unknown;
  status?: unknown;
  product_id?: unknown;
  store?: unknown;
  environment?: unknown;
  revenue_in_usd?: { currency?: unknown; gross?: unknown };
};

// The v1 non_subscriptions collection may omit the store transaction ID.
// V2 looks up that exact purchase and maps its internal product to the store SKU.
async function verifyWithV2(
  input: PurchaseInput, planId: NativeVideoBoostPlanId, project: string, key: string,
): Promise<VideoBoostPurchaseVerification> {
  const base = "https://api.revenuecat.com/v2/projects/" + encodeURIComponent(project);
  const transactionId = input.transactionId.trim();
  const missing = { ok: false, reason: "not_found", error: "No matching Video Boost transaction was found." } as const;
  const get = async (path: string) => {
    const res = await fetch(base + path, {
      headers: { Authorization: "Bearer " + key, Accept: "application/json" },
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });
    if (!res.ok) throw new Error("Purchase lookup failed");
    return res.json();
  };
  try {
    const body = await get("/purchases?store_purchase_identifier=" + encodeURIComponent(transactionId)) as
      { items?: StorePurchase[] };
    if (!Array.isArray(body.items)) throw new Error("Invalid response");
    const matches = body.items.filter(row =>
      row?.customer_id === String(input.userId) && row.status === "owned" &&
      (row.store === "app_store" || row.store === "play_store") &&
      (typeof row.store_purchase_identifier === "string" || Number.isSafeInteger(row.store_purchase_identifier)) &&
      String(row.store_purchase_identifier) === transactionId
    );
    const row = matches[0];
    if (matches.length !== 1 || !row || typeof row.product_id !== "string" || !/^prod[a-zA-Z0-9_-]+$/.test(row.product_id)) return missing;
    if (row.environment !== "production" && row.environment !== "sandbox") return missing;
    const product = await get("/products/" + encodeURIComponent(row.product_id)) as { store_identifier?: string };
    if (product.store_identifier !== input.productId) return missing;
    const amount = row.revenue_in_usd?.gross;
    const grossUsd = row.revenue_in_usd?.currency === "USD" && typeof amount === "number" &&
      Number.isFinite(amount) && amount >= 0 ? amount : null;
    return { ok: true, planId, transactionId, sandbox: row.environment === "sandbox", grossUsd };
  } catch {
    return { ok: false, reason: "upstream", error: "RevenueCat purchase lookup unavailable. Retry activation." };
  }
}

/** Verify a Video Boost consumable against RevenueCat. Never treats a client claim as payment. */
export async function verifyNativeVideoBoostPurchase(input: PurchaseInput): Promise<VideoBoostPurchaseVerification> {
  const planId = nativeVideoBoostPlanIdForProduct(input.productId);
  if (!planId || !input.transactionId?.trim()) {
    return { ok: false, reason: "not_found", error: "Unknown Video Boost product." };
  }
  const project = process.env.REVENUECAT_PROJECT_ID?.trim();
  const v2Key = process.env.REVENUECAT_V2_SECRET_API_KEY?.trim();
  if (v2Key && project) return verifyWithV2(input, planId, project, v2Key);
  if (v2Key) return { ok: false, reason: "unconfigured", error: "RevenueCat project ID is missing." };
  const secret = revenueCatSecret();
  if (!secret) {
    return {
      ok: false,
      reason: "unconfigured",
      error: "Video Boost purchase verification is not configured on the server.",
    };
  }

  let response: Response;
  try {
    response = await fetch(`https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(String(input.userId))}`, {
      signal: AbortSignal.timeout(6000),
      redirect: "error",
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json",
      },
    });
  } catch (err) {
    return {
      ok: false,
      reason: "upstream",
      error: err instanceof Error ? err.message : "RevenueCat verification failed.",
    };
  }
  if (!response.ok) {
    return { ok: false, reason: "upstream", error: `RevenueCat verification failed (${response.status}).` };
  }

  const body = await response.json().catch(() => null) as RevenueCatSubscriberResponse | null;
  if (!body?.subscriber) return { ok: false, reason: "upstream", error: "Invalid RevenueCat subscriber response." };
  const purchases = body.subscriber?.non_subscriptions ?? {};
  const rows = purchases[input.productId];
  const transactionId = input.transactionId.trim();
  const match = Array.isArray(rows) && rows.find(row =>
    !row?.refunded_at && row?.store_transaction_id === transactionId
  );
  if (!match) {
    return { ok: false, reason: "not_found", error: "No matching Video Boost transaction was found." };
  }
  if (typeof match.is_sandbox !== "boolean") {
    return { ok: false, reason: "upstream", error: "Missing store purchase environment." };
  }
  return { ok: true, planId, transactionId, sandbox: match.is_sandbox, grossUsd: null };
}

export function isVideoDraft(boost: {
  paymentStatus: string | null; campaignStatus: string | null; plan: string;
  videoUrl: string | null; adFormat: string | null; paymentRef: string | null;
}, plan: string) {
  return boost.paymentStatus === "draft" && boost.campaignStatus === "draft" &&
    boost.plan === plan && boost.adFormat === "video" && !!boost.videoUrl && boost.paymentRef === null;
}

/** Only disclose a previously applied receipt to its authenticated campaign owner. */
export function duplicateNativeBoostReceipt(
  used: { id: number; userId: number | null; plan: string; paymentStatus: string; paymentMethod: string },
  draft: { userId: number; plan: string; createdAt: Date },
) {
  const sameOwner = used.userId === draft.userId && used.plan === draft.plan;
  const consumed = (used.paymentStatus === "sandbox" && used.paymentMethod === "iap_sandbox") ||
    (used.paymentStatus === "paid" && ["apple_or_google_iap", "iap_pending_price"].includes(used.paymentMethod));
  return {
    error: "This store purchase was already used for another campaign.",
    code: "STORE_PURCHASE_ALREADY_USED",
    ...(sameOwner && consumed ? {
      previousBoostId: used.id,
      draftCreatedAt: draft.createdAt.getTime(),
    } : {}),
  };
}
