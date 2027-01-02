// Mirror the transitions accepted by POST /orders/:id/pickup-update.
// Only known active states may offer actions or prompt for an address.
export function pickupState(status: string) {
  switch (status) {
    case "pending":
    case "ready_to_ship":
      return { step: 0, next: "en_route", label: "fulfillment.waiting" } as const;
    case "en_route":
      return { step: 1, next: "arrived", label: "fulfillment.buyerWay" } as const;
    case "arrived":
      return { step: 2, next: "collected", label: "fulfillment.buyerHere" } as const;
    case "collected":
    case "delivered":
    case "completed":
      return { next: null, label: "fulfillment.collected" } as const;
    case "cancelled":
    case "canceled":
      return { next: null, label: "fulfillment.cancelled" } as const;
    default:
      return null;
  }
}
