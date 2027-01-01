/** Registration referral codes are optional, even if a submitted code is invalid. */
export type RegistrationPromoStatus = "not_provided" | "applied" | "invalid";

export async function resolveRegistrationPromoCode(
  raw: string | null | undefined,
  lookup: (normalized: string) => Promise<{ id: number; isBanned: boolean | null } | undefined>,
): Promise<{ promoCodeStatus: RegistrationPromoStatus; referredByUserId: number | null }> {
  const code = raw?.trim().toUpperCase() ?? "";
  if (!code) return { promoCodeStatus: "not_provided", referredByUserId: null };
  if (!/^[A-Z0-9]{4,16}$/.test(code)) {
    return { promoCodeStatus: "invalid", referredByUserId: null };
  }
  // Lookup errors are not invalid codes: preserve normal database-error handling.
  const referrer = await lookup(code);
  if (!referrer || referrer.isBanned) {
    return { promoCodeStatus: "invalid", referredByUserId: null };
  }
  return { promoCodeStatus: "applied", referredByUserId: referrer.id };
}
