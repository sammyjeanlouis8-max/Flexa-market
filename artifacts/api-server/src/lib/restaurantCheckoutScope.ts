/** A retry key identifies a checkout, but never grants access to it. */
export function matchesRestaurantCheckout(
  order: { customerId: number | null; restaurantId: number },
  customerId: number,
  restaurantId: number,
): boolean {
  return order.customerId === customerId && order.restaurantId === restaurantId;
}
