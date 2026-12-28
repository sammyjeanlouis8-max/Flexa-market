/**
 * Flexa Services dual model helpers:
 * - Pricing: fixed | starting | hourly | quote  (Fiverr fixed vs Thumbtack quote)
 * - Delivery: at_business | at_customer | both | remote  (on-site vs remote)
 */

export const SERVICES_PRICE_TYPES = [
  "fixed",
  "hourly",
  "quote",
  "starting",
  "per_project",
  "per_unit",
  "packages",
] as const;
export type ServicesPriceType = (typeof SERVICES_PRICE_TYPES)[number];

/** Map dynamic-form pricingModel values onto stored offering priceType. */
export function mapFormPricingModelToPriceType(model: string | null | undefined): ServicesPriceType {
  const m = String(model || "fixed").toLowerCase();
  if (m === "custom" || m === "custom_quotation") return "quote";
  if ((SERVICES_PRICE_TYPES as readonly string[]).includes(m)) return m as ServicesPriceType;
  return "fixed";
}

export const SERVICES_DELIVERY_MODES = [
  "at_business",
  "at_customer",
  "both",
  "remote",
] as const;
export type ServicesDeliveryMode = (typeof SERVICES_DELIVERY_MODES)[number];

export function isServicesPriceType(v: string): v is ServicesPriceType {
  return (SERVICES_PRICE_TYPES as readonly string[]).includes(v);
}

export function isServicesDeliveryMode(v: string): v is ServicesDeliveryMode {
  return (SERVICES_DELIVERY_MODES as readonly string[]).includes(v);
}

/** Primary customer CTA for an offering. */
export function primaryCtaForPriceType(priceType: string | null | undefined): "book" | "quote" {
  const t = String(priceType || "fixed").toLowerCase();
  return t === "quote" ? "quote" : "book";
}

export function normalizeOfferingPricing(input: {
  priceType: string;
  priceMinor: number;
}): { ok: true; priceType: ServicesPriceType; priceMinor: number } | { ok: false; error: string } {
  const priceType = String(input.priceType || "fixed").toLowerCase();
  if (!isServicesPriceType(priceType)) {
    return { ok: false, error: `Invalid priceType. Allowed: ${SERVICES_PRICE_TYPES.join(", ")}` };
  }
  let priceMinor = Math.max(0, Math.floor(Number(input.priceMinor) || 0));
  if (priceType === "quote") {
    priceMinor = 0;
  } else if (
    (priceType === "fixed" || priceType === "per_project" || priceType === "per_unit") &&
    priceMinor <= 0
  ) {
    return { ok: false, error: "Priced services require a price greater than 0" };
  } else if (
    (priceType === "starting" || priceType === "hourly" || priceType === "packages") &&
    priceMinor < 0
  ) {
    return { ok: false, error: "Invalid price" };
  }
  return { ok: true, priceType: priceType as ServicesPriceType, priceMinor };
}

export function normalizeOfferingDelivery(
  serviceLocation: string | null | undefined,
): { ok: true; serviceLocation: ServicesDeliveryMode } | { ok: false; error: string } {
  const loc = String(serviceLocation || "at_customer").toLowerCase();
  // Map UX "on_site" → at_customer (home / commune work)
  const mapped = loc === "on_site" ? "at_customer" : loc;
  if (!isServicesDeliveryMode(mapped)) {
    return {
      ok: false,
      error: `Invalid serviceLocation. Allowed: ${SERVICES_DELIVERY_MODES.join(", ")}`,
    };
  }
  return { ok: true, serviceLocation: mapped };
}

export function offeringPriceLabel(input: {
  priceType: string;
  price: number;
  currency: string;
  formatMoney: (amount: number, currency: string) => string;
}): string {
  const t = String(input.priceType || "fixed").toLowerCase();
  if (t === "quote") return "On quote";
  if (t === "starting") return `From ${input.formatMoney(input.price, input.currency)}`;
  if (t === "hourly") return `${input.formatMoney(input.price, input.currency)}/hr`;
  if (t === "per_project") return `${input.formatMoney(input.price, input.currency)} / project`;
  if (t === "per_unit") return `${input.formatMoney(input.price, input.currency)} / unit`;
  if (t === "packages") return `Packages from ${input.formatMoney(input.price, input.currency)}`;
  return input.formatMoney(input.price, input.currency);
}

/**
 * Digital (Fiverr) gigs are worldwide — no geo gate.
 * Local (Thumbtack) gigs require country + service-area match before listing.
 */
export function matchesServiceGeography(
  serviceType: "digital" | "local",
  matchesLocalCountryAndArea: boolean,
): boolean {
  return serviceType === "digital" || (serviceType === "local" && matchesLocalCountryAndArea);
}
