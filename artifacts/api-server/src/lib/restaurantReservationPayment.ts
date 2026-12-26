export type ReservationFulfillment = "pickup" | "delivery";
export type ReservationPaymentMode = "deposit" | "full";

export function reservationCharge(input: {
  fulfillment?: string | null;
  paymentMode?: string | null;
  dishTotalMinor: number;
  reservationFeeMinor: number;
  quantity: number;
  deliveryFeeMinor?: number;
}): { fulfillment: ReservationFulfillment; paymentMode: ReservationPaymentMode; amountMinor: number } {
  const fulfillment: ReservationFulfillment = input.fulfillment === "delivery" ? "delivery" : "pickup";
  const paymentMode: ReservationPaymentMode =
    fulfillment === "delivery" || input.paymentMode === "full" ? "full" : "deposit";
  const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
  const dishTotalMinor = Math.max(0, Math.round(Number(input.dishTotalMinor) || 0));
  const feeMinor = Math.max(0, Math.round(Number(input.reservationFeeMinor) || 0)) * quantity;
  const deliveryFeeMinor = fulfillment === "delivery" ? Math.max(0, Math.round(Number(input.deliveryFeeMinor) || 0)) : 0;
  const amountMinor = paymentMode === "full" ? dishTotalMinor + deliveryFeeMinor : Math.min(feeMinor, dishTotalMinor || feeMinor);
  return { fulfillment, paymentMode, amountMinor };
}
