/**
 * A device or registration network can belong to a family, shop, shared
 * phone, carrier NAT, or a second-hand device. It is not proof of abuse.
 * Only velocity/possible ban links warrant review; no access decision here.
 */
export const SHARED_DEVICE_REVIEW_AT = 5;
export const SHARED_NETWORK_REVIEW_AT = 10;
export const REGISTRATION_ATTEMPTS_PER_HOUR = 10;
export const GUARDIAN_INDEPENDENT_RISK_MINIMUM = 20;

export function normalizeRegistrationDeviceId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (id.length < 8 || id.length > 256 || /^(unknown|null|undefined|anonymous)$/i.test(id)) return null;
  return id;
}

export function registrationSharingReview(input: {
  recentDeviceAccounts: number;
  recentNetworkAccounts: number;
  linkedBannedDeviceAccountId?: number | null;
}): string[] {
  const reasons: string[] = [];
  if (input.linkedBannedDeviceAccountId != null) {
    reasons.push(`Possible shared device with previously banned account #${input.linkedBannedDeviceAccountId}; human review required, not proof of identity`);
  }
  if (input.recentDeviceAccounts >= SHARED_DEVICE_REVIEW_AT) {
    reasons.push(`Unusual registration volume: ${input.recentDeviceAccounts} other accounts on this device in 24h; review only`);
  }
  if (input.recentNetworkAccounts >= SHARED_NETWORK_REVIEW_AT) {
    reasons.push(`Unusual registration volume: ${input.recentNetworkAccounts} other accounts on this network in 24h; review only`);
  }
  return reasons;
}

/** Recognize old registration-only flags without clearing any stored flag. */
export function isLegacySharingOnlyFlag(reason: string | null | undefined): boolean {
  if (!reason?.trim()) return false;
  const legacyGuardian = reason.match(/^Risk leve \(skor \d{1,3}\/100\) — (.+)$/);
  if (legacyGuardian) {
    // Do not discount a Guardian flag that mentions another prior flag or
    // independent evidence: only exact device/IP-only legacy reasons qualify.
    return legacyGuardian[1].split(";").every(part =>
      /^(?:\d+ lòt kont pataje menm IP|\d+ kont lòt pataje menm IP|\d+ lòt kont pataje menm aparèy|yon lòt kont pataje menm aparèy)$/.test(part.trim()),
    );
  }
  return reason.split(";").every(part =>
    /^(?:Device reused from account #\d+ \(.+\)|IP \S+ shares \d+ existing account\(s\): #\d+(?:, #\d+)*)$/.test(part.trim()),
  );
}

export function summarizeAccountSharing(input: {
  isFlagged: boolean;
  flagReason?: string | null;
  isBanned: boolean;
  isTrusted: boolean;
  linkedByIpCount: number;
  linkedByDeviceCount: number;
}): { score: number; level: "low" | "medium" | "high"; factors: string[] } {
  if (input.isBanned) return { score: 100, level: "high", factors: ["Account is banned"] };
  if (input.isTrusted) return { score: 0, level: "low", factors: ["Marked as trusted by admin"] };
  let score = 0;
  const factors: string[] = [];
  if (input.isFlagged && !isLegacySharingOnlyFlag(input.flagReason)) {
    score += 25;
    factors.push("Account has a review flag");
  }
  if (input.linkedByIpCount > 0) {
    factors.push(`${input.linkedByIpCount} other account(s) share the registration network (informational)`);
  }
  if (input.linkedByDeviceCount > 0) {
    factors.push(`${input.linkedByDeviceCount} other account(s) share the device (informational)`);
  }
  // Lifetime correlations, however numerous, do not increase the risk score.
  return { score, level: score >= 25 ? "medium" : "low", factors };
}

/** High-risk review requires evidence beyond IP/device correlations. */
export function hasIndependentRiskEvidence(input: {
  score: number;
  behaviorScore: number;
  paymentScore: number;
  contentScore: number;
}): boolean {
  return input.score >= 60 &&
    input.behaviorScore + input.paymentScore + input.contentScore >= GUARDIAN_INDEPENDENT_RISK_MINIMUM;
}
