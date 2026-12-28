/** Only dedicated QA / App Review accounts may receive sandbox subscriptions.
 * Never infer environment from the client, SKU, order ID or NODE_ENV.
 */
export function subscriptionEnvironmentAllowed(environment: unknown, userId: number): boolean {
  if (environment === "PRODUCTION") return true;
  if (environment !== "SANDBOX" || !Number.isSafeInteger(userId) || userId <= 0) return false;
  return (process.env.REVENUECAT_SANDBOX_USER_IDS ?? "")
    .split(",").some(value => value.trim() === String(userId));
}

export const NATIVE_METHOD = "apple_or_google_iap";
const UNPRICED_METHOD = "iap_pending_price";
const TEST_METHOD = "iap_sandbox";

export function nativeCampaignPayment(sandbox: boolean, grossUsd: number | null) {
  if (sandbox) {
    return { price: 0, paymentMethod: TEST_METHOD, paymentStatus: "sandbox", campaignStatus: "completed" };
  }
  // boosts.price is NOT NULL. Keep unknown amounts out of recognized revenue
  // and mark them for reconciliation rather than substituting a campaign budget.
  const priced = grossUsd !== null && Number.isFinite(grossUsd) && grossUsd >= 0;
  return {
    price: priced ? grossUsd : 0,
    paymentMethod: priced ? NATIVE_METHOD : UNPRICED_METHOD,
    paymentStatus: "paid",
    campaignStatus: "active",
  };
}

export function isNativeStorePayment(method: string) {
  return method === NATIVE_METHOD || method === UNPRICED_METHOD || method === TEST_METHOD;
}

export function cancellationCreditUsd(method: string, budget: number, remainingRatio: number): number {
  if (isNativeStorePayment(method)) return 0;
  const ratio = Math.max(0, Math.min(1, remainingRatio));
  return Number((Math.max(0, budget) * ratio).toFixed(2));
}
