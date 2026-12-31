export type VerifiedBoostCheckout = {
  plan: "1day" | "3day" | "7day";
  durationDays: 1 | 3 | 7;
  hasVideo: boolean;
};

// A redirect query or HTTP 200 alone never proves successful payment.
export function readVerifiedBoostCheckout(payload: unknown, listingId: number): VerifiedBoostCheckout | null {
  if (typeof payload !== "object" || payload === null) return null;
  const value = payload as Record<string, unknown>;
  if (value.activated !== true || value.listingId !== listingId || typeof value.hasVideo !== "boolean") return null;
  const durations = { "1day": 1, "3day": 3, "7day": 7 } as const;
  const plan = value.plan;
  if (plan !== "1day" && plan !== "3day" && plan !== "7day") return null;
  if (value.durationDays !== durations[plan]) return null;
  return { plan, durationDays: durations[plan], hasVideo: value.hasVideo };
}
