/** Stripe 3DS callbacks must be consumed by the payment SDK, not navigate to
 * a nonexistent screen and interrupt PaymentSheet. Leave all other links alone. */
export async function redirectSystemPath({ path, initial }: {path: string | null; initial: boolean}) {
  if (!path || !/^flexamarket:\/\/stripe-redirect(?:[/?#]|$)/i.test(path)) return path;
  try {
    const { handleURLCallback } = require("@stripe/stripe-react-native") as typeof import("@stripe/stripe-react-native");
    await handleURLCallback(path);
  } catch {
    // A cold start/older binary may have no active SDK session.
    // Never mark a payment paid from redirect parameters.
  }
  return initial ? "/" : null;
}
