import { createHash } from "node:crypto";

// Keep retries stable, but separate new purchases and changed Stripe parameters.
// Do not put raw addresses or phone numbers into the key.
export function listingPaymentKey(
  kind: "checkout" | "intent",
  buyerId: number,
  attemptId: unknown,
  params: object,
) {
  const attempt = typeof attemptId === "string" && attemptId.length <= 128 ? attemptId : "";
  const digest = createHash("sha256")
    .update(JSON.stringify([buyerId, attempt, params]))
    .digest("hex");
  return `listing-${kind}-${digest}`;
}

// Older clients have no attempt ID. Keep retries stable while payment is
// pending, then start a new generation after a terminal order.
export async function resolveListingAttempt(
  supplied: unknown,
  latestTerminalId: () => Promise<number | undefined>,
): Promise<string> {
  if (typeof supplied === "string" && supplied.trim() && supplied.length <= 128) return supplied;
  return `legacy-after-${(await latestTerminalId()) ?? 0}`;
}
