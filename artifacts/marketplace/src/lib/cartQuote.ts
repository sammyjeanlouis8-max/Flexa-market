type Line = { listingId: number; quantity?: number; title: string };

function cents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error("Invalid USD quote");
  }
  return Math.round(value * 100);
}

export function shippingStreet(street: string, apartment: string) {
  return [street.trim(), apartment.trim()].filter(Boolean).join(", ");
}

export async function quoteCart(
  items: Line[], city: string, country: string, token: string, signal: AbortSignal,
) {
  const lines = await Promise.all(items.map(async item => {
    const quantity = item.quantity ?? 1;
    const response = await fetch("/api/stripe/checkout/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        listingId: item.listingId, quantity, shippingCity: city.trim(),
        shippingCountry: country.trim(), deliveryMethod: "auto",
      }),
      signal,
    });
    if (response.status === 401) throw new Error("AUTH_REQUIRED");
    const data = await response.json();
    if (!response.ok) throw new Error(`${item.title} · ${data.error || response.statusText}`);
    if (data.paymentCurrency !== "USD" || data.listingId !== item.listingId ||
        data.quantity !== quantity || typeof data.deliveryMethod !== "string" || !data.deliveryMethod || data.deliveryMethod==="auto") {
      throw new Error("Invalid checkout quote");
    }
    // Match the three independently rounded Stripe line items.
    const product = cents(data.convertedSubtotal);
    const delivery = cents(data.deliveryFee);
    const fees = cents(data.buyerFees);
    return { ...item, deliveryMethod: String(data.deliveryMethod), quantity, product, delivery, fees, total: product + delivery + fees };
  }));
  return {
    lines,
    product: lines.reduce((sum, line) => sum + line.product, 0),
    fees: lines.reduce((sum, line) => sum + line.fees, 0),
    total: lines.reduce((sum, line) => sum + line.total, 0),
  };
}
