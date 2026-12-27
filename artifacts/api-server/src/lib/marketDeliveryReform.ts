import { z } from "zod";
import { knownLocalCurrencyForCountry } from "./flexaCurrency";

/**
 * Experimental delivery policy. All money is in the country's integer minor units.
 * Distance is measured along the road; never use city centroids or a guessed distance.
 * This module is deliberately independent of payment, settlement and fulfillment.
 */
export const METERS_PER_MILE = 1609.344;
const MAX_DISTANCE_MILES = 1000;
const MAX_FEE_MINOR = 1_000_000_000;
export const QUOTE_TTL_MS = 5 * 60_000;

const miles = z
  .number()
  .finite()
  .min(0)
  .max(MAX_DISTANCE_MILES)
  .refine(
    (n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-7,
    "Use at most three decimal places in miles",
  );
const fee = z.number().int().min(0).max(MAX_FEE_MINOR);
const id = z.number().int().positive().max(2_147_483_647);

export const deliverySettingsInput = z
  .object({
    enabled: z.boolean(),
    originAddressId: id,
    maxMiles: miles.refine((n) => n > 0, "Maximum distance must be positive"),
    freeMiles: miles.nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    tiers: z
      .array(
        z
          .object({
            fromMiles: miles,
            toMiles: miles,
            feeMinor: fee,
          })
          .strict(),
      )
      .max(50),
  })
  .strict()
  .superRefine((settings, ctx) => {
    const fail = (message: string) =>
      ctx.addIssue({ code: "custom", path: ["tiers"], message });
    if (settings.freeMiles !== null && settings.freeMiles > settings.maxMiles) {
      ctx.addIssue({
        code: "custom",
        path: ["freeMiles"],
        message: "Free distance cannot exceed maximum distance",
      });
      return;
    }
    // (from, to] except the first paid band includes 0 when no free zone is configured.
    // Require coverage without gaps or overlapping bands. A fully free radius has no tiers.
    let expected = settings.freeMiles ?? 0;
    for (const tier of settings.tiers) {
      if (
        tier.fromMiles !== expected ||
        tier.toMiles <= tier.fromMiles ||
        tier.toMiles > settings.maxMiles
      ) {
        fail(
          "Distance tiers must be ordered, contiguous, non-overlapping and within the maximum",
        );
        return;
      }
      expected = tier.toMiles;
    }
    if (expected !== settings.maxMiles)
      fail("Distance tiers must cover the entire paid distance");
  });

export type DeliverySettingsInput = z.infer<typeof deliverySettingsInput>;
export type DeliverySettings = DeliverySettingsInput & {
  sellerId: number;
  country: string;
  updatedAt: string;
};

export type DeliveryAddress = {
  id: number;
  country: string;
  street: string;
  city: string;
  region: string;
  postalCode: string | null;
  apartment: string | null;
};

// Only explicit aliases, never substring matches or same-currency equivalence.
export function deliveryCountryKey(country: string | null | undefined): string {
  const key = (country ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "");
  const aliases: Record<string, string> = {
    ht: "haiti",
    do: "dominican republic",
    "republique dominicaine": "dominican republic",
    us: "united states",
    usa: "united states",
    "united states of america": "united states",
    ca: "canada",
    fr: "france",
    gb: "united kingdom",
    uk: "united kingdom",
  };
  return Object.hasOwn(aliases, key) ? aliases[key]! : key;
}

export function sameDeliveryCountry(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const key = deliveryCountryKey(a);
  return !!key && key === deliveryCountryKey(b);
}

export function assertCountryCurrency(country: string, currency: string): void {
  if (knownLocalCurrencyForCountry(country) !== currency) {
    throw new DeliveryQuoteError(
      "INVALID_CURRENCY",
      "Use the local currency of the marketplace country.",
    );
  }
}

export class DeliveryQuoteError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 422,
  ) {
    super(message);
    this.name = "DeliveryQuoteError";
  }
}

export type RoadEvidence = {
  source: "osrm";
  distanceMeters: number;
  measuredAt: string;
};

/** Evidence may ONLY originate from an approved server-side provider; never deserialize from client input. */
export type CarrierEvidence = {
  country: string;
  currency: string;
  carrierId: string;
  serviceId: string;
  providerQuoteId: string;
  source: string;
  feeMinor: number;
  quotedAt: string;
  expiresAt: string;
};

export type QuoteItem = {
  listingId: number;
  sellerId: number;
  country: string;
  quantity: number;
  weightLbs: number | null;
  packageLengthIn: number | null;
  packageWidthIn: number | null;
  packageHeightIn: number | null;
};

export type SellerQuoteInput = {
  sellerId: number;
  country: string;
  currency: string;
  settings: DeliverySettings | null;
  origin: DeliveryAddress;
  destination: DeliveryAddress;
  items: QuoteItem[];
  road: RoadEvidence | null;
  carrierQuotes: CarrierEvidence[];
};

function validRoad(
  road: RoadEvidence | null,
  now: number,
): road is RoadEvidence {
  if (
    !road ||
    road.source !== "osrm" ||
    !Number.isFinite(road.distanceMeters) ||
    road.distanceMeters < 0
  )
    return false;
  const measured = Date.parse(road.measuredAt);
  return (
    Number.isFinite(measured) &&
    measured <= now &&
    now - measured < QUOTE_TTL_MS
  );
}

export function localFeeMinor(
  settings: DeliverySettingsInput,
  distanceMeters: number,
): number | null {
  if (
    !settings.enabled ||
    !Number.isFinite(distanceMeters) ||
    distanceMeters < 0
  )
    return null;
  if (distanceMeters > settings.maxMiles * METERS_PER_MILE) return null;
  if (
    settings.freeMiles !== null &&
    distanceMeters <= settings.freeMiles * METERS_PER_MILE
  )
    return 0;
  return (
    settings.tiers.find(
      (tier) =>
        distanceMeters <= tier.toMiles * METERS_PER_MILE &&
        (distanceMeters > tier.fromMiles * METERS_PER_MILE ||
          (tier.fromMiles === 0 && settings.freeMiles === null)),
    )?.feeMinor ?? null
  );
}

function usableCarrier(
  q: CarrierEvidence,
  input: SellerQuoteInput,
  now: number,
): boolean {
  const issued = Date.parse(q.quotedAt);
  const expiry = Date.parse(q.expiresAt);
  return (
    sameDeliveryCountry(q.country, input.country) &&
    q.currency === input.currency &&
    !!q.carrierId.trim() &&
    !!q.serviceId.trim() &&
    !!q.providerQuoteId.trim() &&
    !!q.source.trim() &&
    Number.isSafeInteger(q.feeMinor) &&
    q.feeMinor >= 0 &&
    q.feeMinor <= MAX_FEE_MINOR &&
    Number.isFinite(issued) &&
    Number.isFinite(expiry) &&
    issued <= now &&
    now - issued < QUOTE_TTL_MS &&
    expiry > now
  );
}

function compareText(a: string, b: string): number {
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * Candidate choice, consistently applied per seller: verified road + eligible local
 * rate wins (including free delivery). Otherwise cheapest valid live carrier wins.
 * No invented rates. A carrier's actual cost is not the customer's local fee.
 * Alternative carrier fulfillment at a different cost is NOT yet authorized.
 */
export function buildSellerQuote(input: SellerQuoteInput, now = Date.now()) {
  assertCountryCurrency(input.country, input.currency);
  if (
    !sameDeliveryCountry(input.country, input.origin.country) ||
    !sameDeliveryCountry(input.country, input.destination.country) ||
    !input.items.length ||
    input.items.some(
      (item) =>
        item.sellerId !== input.sellerId ||
        !sameDeliveryCountry(input.country, item.country) ||
        !id.safeParse(item.listingId).success ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 99,
    )
  ) {
    throw new DeliveryQuoteError(
      "COUNTRY_OR_SELLER_MISMATCH",
      "Items, seller, origin and destination must match the marketplace.",
    );
  }
  const settings = input.settings;
  if (
    settings &&
    (!sameDeliveryCountry(settings.country, input.country) ||
      settings.sellerId !== input.sellerId ||
      settings.originAddressId !== input.origin.id ||
      settings.currency !== input.currency)
  ) {
    throw new DeliveryQuoteError(
      "SETTINGS_MISMATCH",
      "Seller delivery settings no longer match the origin or marketplace.",
    );
  }
  if (settings) {
    const {
      sellerId: _sellerId,
      country: _country,
      updatedAt: _updatedAt,
      ...policy
    } = settings;
    if (!deliverySettingsInput.safeParse(policy).success)
      throw new DeliveryQuoteError(
        "INVALID_SETTINGS",
        "Seller delivery settings need to be updated.",
      );
  }
  const road = validRoad(input.road, now) ? input.road : null;
  const local =
    settings && road ? localFeeMinor(settings, road.distanceMeters) : null;
  const carriers = input.carrierQuotes
    .filter((q) => usableCarrier(q, input, now))
    .sort(
      (a, b) =>
        a.feeMinor - b.feeMinor ||
        compareText(a.carrierId, b.carrierId) ||
        compareText(a.serviceId, b.serviceId) ||
        compareText(a.providerQuoteId, b.providerQuoteId),
    );
  const selectedCarrier = local === null ? carriers[0] : undefined;
  if (local === null && !selectedCarrier) {
    throw new DeliveryQuoteError(
      "DELIVERY_UNAVAILABLE",
      !road && settings?.enabled
        ? "Road distance could not be verified and no live carrier rate is available. Try a different address or an eligible pickup."
        : "No verified delivery service is available for this address. Try a different address or an eligible pickup.",
    );
  }
  const feeMinor = local ?? selectedCarrier!.feeMinor;
  const expires = Math.min(
    now + QUOTE_TTL_MS,
    local !== null
      ? Date.parse(road!.measuredAt) + QUOTE_TTL_MS
      : Math.min(
          Date.parse(selectedCarrier!.quotedAt) + QUOTE_TTL_MS,
          Date.parse(selectedCarrier!.expiresAt),
        ),
  );
  return {
    sellerId: input.sellerId,
    country: input.country,
    currency: input.currency,
    feeMinor,
    source:
      local !== null
        ? ("seller_distance_tier" as const)
        : ("live_carrier" as const),
    road,
    origin: { ...input.origin },
    destination: { ...input.destination },
    settings: settings ? structuredClone(settings) : null,
    items: structuredClone(input.items),
    personalEligible: local !== null,
    carrierQuotes: structuredClone(carriers),
    selectedCarrier: selectedCarrier ? { ...selectedCarrier } : null,
    quotedAt: new Date(now).toISOString(),
    expiresAt: new Date(expires).toISOString(),
  };
}

export function buildCartDeliveryQuote(
  groups: SellerQuoteInput[],
  now = Date.now(),
) {
  if (
    !groups.length ||
    new Set(groups.map((g) => g.sellerId)).size !== groups.length ||
    new Set(groups.flatMap((g) => g.items.map((item) => item.listingId)))
      .size !== groups.reduce((n, g) => n + g.items.length, 0)
  ) {
    throw new DeliveryQuoteError(
      "INVALID_CART",
      "A delivery quote requires one group per seller and unique listings.",
    );
  }
  const first = groups[0]!;
  if (
    groups.some(
      (g) =>
        !sameDeliveryCountry(g.country, first.country) ||
        g.currency !== first.currency ||
        JSON.stringify(g.destination) !== JSON.stringify(first.destination),
    )
  ) {
    throw new DeliveryQuoteError(
      "MIXED_MARKET",
      "All items must use the same destination, marketplace and currency.",
    );
  }
  const quotes = groups
    .map((group) => buildSellerQuote(group, now))
    .sort((a, b) => a.sellerId - b.sellerId);
  const totalFeeMinor = quotes.reduce((sum, quote) => sum + quote.feeMinor, 0);
  if (!Number.isSafeInteger(totalFeeMinor))
    throw new DeliveryQuoteError(
      "INVALID_TOTAL",
      "Could not calculate delivery total.",
    );
  return {
    country: first.country,
    currency: first.currency,
    totalFeeMinor,
    groups: quotes,
    quotedAt: new Date(now).toISOString(),
    expiresAt: new Date(
      Math.min(...quotes.map((q) => Date.parse(q.expiresAt))),
    ).toISOString(),
  };
}
