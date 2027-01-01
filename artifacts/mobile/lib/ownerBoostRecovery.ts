import type { BoosterCampaign } from "./boostApi";

/** Owner-only recovery cards. Never count these rows in paid delivery or budget totals. */
export function selectRecoveryCampaigns(campaigns: BoosterCampaign[]): BoosterCampaign[] {
  const seen = new Set<number>();
  return campaigns.filter(c => {
    if (!Number.isSafeInteger(c.boostId) || c.boostId <= 0 || seen.has(c.boostId)) return false;
    const p = c.paymentStatus;
    if (p !== "sandbox" && p !== "draft" && p !== "pending" && p !== "processing" && p !== "pending_review") return false;
    seen.add(c.boostId);
    return true;
  });
}
