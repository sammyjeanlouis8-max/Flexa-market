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
