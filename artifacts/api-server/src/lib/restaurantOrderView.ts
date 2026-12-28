type OrderRow = {
  confirmationPin?: string | null;
  stripePaymentIntentId?: string | null;
  [key: string]: unknown;
};

/** Customers need the PIN. Owners and staff must not receive it. */
export function shapeRestaurantOrderForViewer<T extends OrderRow>(
  order: T,
  viewer: "customer" | "owner" | "staff",
): T {
  if (viewer === "customer") {
    return { ...order, stripePaymentIntentId: order.stripePaymentIntentId ?? null };
  }
  return {
    ...order,
    confirmationPin: null,
    stripePaymentIntentId: viewer === "staff" ? order.stripePaymentIntentId ?? null : null,
  };
}
