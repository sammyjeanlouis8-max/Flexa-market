type OrderAddress = {
  deliveryType?: string | null;
  deliveryMethod?: string | null;
  shippingStreet?: string | null;
  shippingRegion?: string | null;
  shippingZip?: string | null;
};

export function isPickupOrder(order: OrderAddress) {
  return order.deliveryType === "pickup" || order.deliveryMethod === "pickup";
}

// Apply at checkout and on reads, including historical orders with saved addresses.
export function orderAddressFields(order: OrderAddress) {
  if (isPickupOrder(order)) return { street: null, region: null, zip: null };
  return {
    street: order.shippingStreet ?? null,
    region: order.shippingRegion ?? null,
    zip: order.shippingZip ?? null,
  };
}
