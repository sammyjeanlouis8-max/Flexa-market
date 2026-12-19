import { nativeVideoBoostPlanIdForProduct, type NativeVideoBoostPlanId } from "./boostTargeting";

type RevenueCatNonSubscription = {
  id?: string;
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
  | { ok: true; planId: NativeVideoBoostPlanId; transactionId: string }
  | { ok: false; reason: "unconfigured" | "not_found" | "upstream"; error: string };

function revenueCatSecret(): string | null {
  const key = process.env.REVENUECAT_SECRET_API_KEY || process.env.REVENUECAT_API_KEY;
  if (!key || !key.trim() || key.includes("$(")) return null;
  return key.trim();
}

/** Verify a Video Boost consumable against RevenueCat. Never treats a client claim as payment. */
export async function verifyNativeVideoBoostPurchase(input: {
  userId: number;
  productId: string;
  transactionId: string;
}): Promise<VideoBoostPurchaseVerification> {
  const planId = nativeVideoBoostPlanIdForProduct(input.productId);
  if (!planId || !input.transactionId?.trim()) {
    return { ok: false, reason: "not_found", error: "Unknown Video Boost product." };
  }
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

  const body = (await response.json()) as RevenueCatSubscriberResponse;
  const purchases = body.subscriber?.non_subscriptions ?? {};
  const rows = purchases[input.productId];
  const transactionId = input.transactionId.trim();
  const match = Array.isArray(rows) && rows.find(row =>
    !row?.refunded_at && row?.store_transaction_id === transactionId
  );
  if (!match) {
    return { ok: false, reason: "not_found", error: "No matching Video Boost transaction was found." };
  }
  return { ok: true, planId, transactionId };
}

export function isVideoDraft(boost: {
  paymentStatus: string | null; campaignStatus: string | null; plan: string;
  videoUrl: string | null; adFormat: string | null; paymentRef: string | null;
}, plan: string) {
  return boost.paymentStatus === "draft" && boost.campaignStatus === "draft" &&
    boost.plan === plan && boost.adFormat === "video" && !!boost.videoUrl && boost.paymentRef === null;
}
