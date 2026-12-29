import { getStripeClient } from "./stripeClient";
import { deriveStripeConnectStatus } from "./stripeConnectStatus";

const STRIPE_COUNTRY_CODES: Record<string, string> = {
  "united states": "US", usa: "US", us: "US", canada: "CA", ca: "CA",
  mexico: "MX", mexique: "MX", meksik: "MX", mx: "MX",
  "united kingdom": "GB", australia: "AU", france: "FR", germany: "DE",
  spain: "ES", italy: "IT", japan: "JP", singapore: "SG", netherlands: "NL",
  belgium: "BE", austria: "AT", denmark: "DK", finland: "FI", norway: "NO",
  sweden: "SE", switzerland: "CH", ireland: "IE", portugal: "PT",
  "new zealand": "NZ", "czech republic": "CZ", poland: "PL", romania: "RO",
  slovakia: "SK", slovenia: "SI", hungary: "HU", bulgaria: "BG", estonia: "EE",
  latvia: "LV", lithuania: "LT", luxembourg: "LU", malta: "MT", cyprus: "CY",
  greece: "GR", croatia: "HR", iceland: "IS", india: "IN", indonesia: "ID",
  israel: "IL", malaysia: "MY", philippines: "PH", "south africa": "ZA",
  thailand: "TH", "united arab emirates": "AE", "saudi arabia": "SA",
  kenya: "KE", brazil: "BR", "hong kong": "HK", gibraltar: "GI", liechtenstein: "LI",
};

function normalizeCountry(country?: string | null): string {
  return (country ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
}

export function getStripeOnlySellerCountryCode(country?: string | null): string | null {
  const normalized = normalizeCountry(country);
  return Object.hasOwn(STRIPE_COUNTRY_CODES, normalized) ? STRIPE_COUNTRY_CODES[normalized] : null;
}

export function isStripeOnlySellerCountry(country?: string | null): boolean {
  return !["haiti", "ayiti", "ht"].includes(normalizeCountry(country));
}

export function isStripeOnlySale(sellerCountry?: string | null, listingCountry?: string | null): boolean {
  return isStripeOnlySellerCountry(sellerCountry) || isStripeOnlySellerCountry(listingCountry);
}

/** Keep the seller's bank geography; for a Haiti admin's overseas listing use the listing destination. */
export function getNewSaleStripeCountry(sellerCountry?: string | null, listingCountry?: string | null): string | null | undefined {
  return isStripeOnlySellerCountry(sellerCountry) ? sellerCountry : listingCountry;
}

// Standard Connect separate-charges-and-transfers regions, verified against
// https://docs.stripe.com/connect/connect-cross-border-payouts (2026-12-29).
// Global Payouts, stablecoin previews and custom arrangements are different rails.
const STANDARD_CONNECT_REGIONS = new Set([
  "AT","AU","BE","BG","CA","CH","CY","CZ","DE","DK","EE","ES","FI","FR","GB",
  "GR","HR","HU","IE","IT","LI","LT","LU","LV","MT","NL","NO","PL","PT","RO",
  "SE","SG","SI","SK","US",
]);

export function supportsStandardConnectRoute(platform: string, destination: string): boolean {
  // Preserve the existing domestic-country path; cross-border requires both
  // countries in Stripe's published self-serve list.
  const origin = platform.trim().toUpperCase();
  const target = destination.trim().toUpperCase();
  if (!origin || !target || target === "HT") return false;
  if (origin === target) return Object.values(STRIPE_COUNTRY_CODES).includes(target);
  return STANDARD_CONNECT_REGIONS.has(origin) && STANDARD_CONNECT_REGIONS.has(target);
}

function platformCountryCode(): string {
  return (process.env.STRIPE_PLATFORM_COUNTRY || "US").trim().toUpperCase();
}

export async function requireSupportedStripeSellerCountry(country?: string | null): Promise<void> {
  if (!isStripeOnlySellerCountry(country)) return;
  const code = getStripeOnlySellerCountryCode(country);
  if (!code || !supportsStandardConnectRoute(platformCountryCode(), code)) {
    throw new Error("STRIPE_COUNTRY_UNSUPPORTED");
  }
}

/** Check provider readiness, not just the cached "connected" label. Fail closed. */
export async function requireActiveStripeDestination(stripeAccountId?: string | null, sellerCountry?: string | null): Promise<void> {
  if (!stripeAccountId) throw new Error("STRIPE_SETUP_REQUIRED");
  if (sellerCountry !== undefined && isStripeOnlySellerCountry(sellerCountry) && !getStripeOnlySellerCountryCode(sellerCountry)) {
    throw new Error("STRIPE_COUNTRY_UNSUPPORTED");
  }
  const stripe = await getStripeClient();
  const account = await stripe.accounts.retrieve(stripeAccountId);
  if ("deleted" in account && account.deleted) throw new Error("STRIPE_SETUP_REQUIRED");
  const countryCode = getStripeOnlySellerCountryCode(sellerCountry);
  if (countryCode && account.country !== countryCode) throw new Error("STRIPE_ACCOUNT_COUNTRY_MISMATCH");
  if (deriveStripeConnectStatus(account) !== "active") throw new Error("STRIPE_SETUP_REQUIRED");
  // Settlement retries without a profile country still verify the provider's
  // actual destination country; a cached account ID is not sufficient.
  if (!account.country || !supportsStandardConnectRoute(platformCountryCode(), account.country) ||
      account.tos_acceptance?.service_agreement === "recipient") {
    throw new Error("STRIPE_COUNTRY_UNSUPPORTED");
  }
  if (sellerCountry !== undefined) await requireSupportedStripeSellerCountry(sellerCountry);
}