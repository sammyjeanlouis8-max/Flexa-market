/** Only the actual buyer can authorize release after the seller delivers. */
export function digitalOrderTransition(input: {
  role: "buyer" | "seller";
  current: string;
  next: string;
  payment: string;
  hasPaymentRequest: boolean;
  openDispute: boolean;
}): "allow" | "replay" | "deny" {
  const { role, current, next, payment, hasPaymentRequest, openDispute } = input;
  if (role === "buyer" && current === "completed" && next === "completed") return "replay";
  if (role === "seller" && current === "delivered" && next === "delivered") return "replay";
  if (["completed", "cancelled"].includes(current) || openDispute) return "deny";
  const working = ["confirmed", "pending_payment", "in_progress", "revision_requested"];
  if (role === "seller" && working.includes(current) && ["in_progress", "delivered"].includes(next)) return "allow";
  if (role === "buyer" && current === "delivered" && next === "completed") return payment === "paid" ? "allow" : "deny";
  if (role === "buyer" && current === "delivered" && next === "revision_requested") return "allow";
  // Never discard an order while a charge could still settle.
  if (next === "cancelled" && working.includes(current) && payment === "unpaid" && !hasPaymentRequest) return "allow";
  return "deny";
}

export function digitalPayoutRoute(country: unknown): "fm_wallet" | "stripe_connect" | null {
  const normalized = String(country ?? "").trim().toLowerCase();
  if (!normalized) return null;
  return ["ht", "haiti", "haïti", "ayiti"].includes(normalized) ? "fm_wallet" : "stripe_connect";
}

export function digitalSettlementAmount(input: { gross: number; commission: number | null; net: number | null }) {
  const { gross, commission, net } = input;
  if (!Number.isSafeInteger(gross) || gross <= 0 || commission === null || net === null ||
      !Number.isSafeInteger(commission) || !Number.isSafeInteger(net) || commission < 0 || net <= 0 ||
      commission + net !== gross) throw new Error("Invalid frozen digital order accounting");
  return net;
}

export function digitalTransferGroup(orderId: number) {
  return `FM_DIGITAL_${orderId}`;
}
