import { describe, expect, it } from "vitest";
import {
  assertCountryCurrency,
  buildCartDeliveryQuote,
  buildSellerQuote,
  deliverySettingsInput,
  localFeeMinor,
  METERS_PER_MILE,
  QUOTE_TTL_MS,
  type DeliverySettings,
  type SellerQuoteInput,
  type CarrierEvidence,
  type DeliveryAddress,
} from "../lib/marketDeliveryReform";
import {
  exactAddressCoordinates,
  verifiedPreviewRoad,
} from "../lib/marketDeliveryRoad";
import {
  settingsForm,
  settingsPayload,
  type DeliverySettingsResponse,
} from "../../../../lib/marketplace-policy/market-delivery-settings";

const now = Date.parse("2026-12-25T12:00:00Z");
const iso = (n: number) => new Date(n).toISOString();
const address = (id: number, street = "10 Test Road"): DeliveryAddress => ({
  id,
  country: "United States",
  street,
  city: "Test City",
  region: "Florida",
  postalCode: "12345",
  apartment: "Private unit",
});
const settings: DeliverySettings = {
  originAddressId: 1,
  sellerId: 11,
  country: "USA",
  currency: "USD",
  enabled: true,
  maxMiles: 10,
  freeMiles: 2,
  updatedAt: iso(now - 1000),
  tiers: [
    { fromMiles: 2, toMiles: 5, feeMinor: 600 },
    { fromMiles: 5, toMiles: 10, feeMinor: 900 },
  ],
};
const policy = ({
  sellerId: _sellerId,
  country: _country,
  updatedAt: _updatedAt,
  ...value
}: DeliverySettings) => value;
const group = (distance = 3, sellerId = 11): SellerQuoteInput => ({
  sellerId,
  country: "United States",
  currency: "USD",
  origin: address(sellerId === 11 ? 1 : sellerId),
  destination: address(2),
  settings: {
    ...structuredClone(settings),
    sellerId,
    originAddressId: sellerId === 11 ? 1 : sellerId,
  },
  items: [
    {
      listingId: sellerId + 100,
      sellerId,
      country: "USA",
      quantity: 1,
      weightLbs: 2,
      packageLengthIn: 4,
      packageWidthIn: 5,
      packageHeightIn: 6,
    },
  ],
  road: {
    source: "osrm",
    distanceMeters: distance * METERS_PER_MILE,
    measuredAt: iso(now - 2000),
  },
  carrierQuotes: [],
});
const carrier = (
  feeMinor = 1800,
  carrierId = "carrier-b",
): CarrierEvidence => ({
  country: "USA",
  currency: "USD",
  carrierId,
  serviceId: "ground",
  providerQuoteId: "live-test-1",
  source: "mock-live-provider",
  feeMinor,
  quotedAt: iso(now - 1000),
  expiresAt: iso(now + 120_000),
});

describe("seller delivery configuration", () => {
  it("allows contiguous paid tiers and an optional free band", () => {
    expect(deliverySettingsInput.safeParse(policy(settings)).success).toBe(
      true,
    );
    expect(
      deliverySettingsInput.safeParse({
        ...policy(settings),
        freeMiles: null,
        tiers: [{ fromMiles: 0, toMiles: 10, feeMinor: 1 }],
      }).success,
    ).toBe(true);
  });
  it("allows a completely free service, explicitly", () => {
    expect(
      deliverySettingsInput.safeParse({
        ...policy(settings),
        freeMiles: 10,
        tiers: [],
      }).success,
    ).toBe(true);
  });
  it.each([
    {
      tiers: [
        { fromMiles: 2, toMiles: 6, feeMinor: 100 },
        { fromMiles: 5, toMiles: 10, feeMinor: 100 },
      ],
    },
    { tiers: [{ fromMiles: 3, toMiles: 10, feeMinor: 100 }] },
    { tiers: [{ fromMiles: 2, toMiles: 9, feeMinor: 100 }] },
    { tiers: [{ fromMiles: 2, toMiles: 10, feeMinor: -1 }] },
    { tiers: [{ fromMiles: 2, toMiles: 10, feeMinor: 1.2 }] },
    { tiers: [{ fromMiles: 2, toMiles: 11, feeMinor: 1 }] },
    { freeMiles: 11 },
    { maxMiles: 0 },
    { maxMiles: Infinity },
    { maxMiles: 10.0001 },
    { currency: "usd" },
    { sellerId: 99 },
    { originAddressId: 0 },
  ])("rejects invalid or client-controlled settings: %j", (invalid) => {
    expect(
      deliverySettingsInput.safeParse({ ...policy(settings), ...invalid })
        .success,
    ).toBe(false);
  });
  it("does not accept foreign currency or an unknown market's implicit USD", () => {
    expect(() => assertCountryCurrency("Haiti", "USD")).toThrow();
    expect(() => assertCountryCurrency("Unknown", "USD")).toThrow();
    expect(() => assertCountryCurrency("__proto__", "USD")).toThrow();
    expect(() => assertCountryCurrency("Haiti", "HTG")).not.toThrow();
  });
});

describe("deterministic road + carrier quotes", () => {
  it.each([
    [0, 0],
    [2, 0],
    [2.00001, 600],
    [5, 600],
    [5.00001, 900],
    [10, 900],
    [10.00001, null],
  ])("returns the correct fee at %s miles", (distance, expected) => {
    expect(localFeeMinor(settings, distance * METERS_PER_MILE)).toBe(expected);
  });
  it("does not silently treat zero miles as free when no free zone is set", () => {
    const paid = {
      ...settings,
      freeMiles: null,
      tiers: [{ fromMiles: 0, toMiles: 10, feeMinor: 123 }],
    };
    expect(localFeeMinor(paid, 0)).toBe(123);
    expect(localFeeMinor(paid, -1)).toBeNull();
    expect(localFeeMinor(paid, NaN)).toBeNull();
    expect(localFeeMinor({ ...paid, enabled: false }, 100)).toBeNull();
  });
  it("uses the seller rate in range, without switching to a cheaper carrier", () => {
    const input = group(3);
    input.carrierQuotes = [carrier(10)];
    const quote = buildSellerQuote(input, now);
    expect(quote).toMatchObject({
      feeMinor: 600,
      personalEligible: true,
      source: "seller_distance_tier",
      selectedCarrier: null,
    });
    expect(quote.expiresAt).toBe(iso(now - 2000 + QUOTE_TTL_MS));
  });
  it("chooses the cheapest valid live carrier outside the radius with deterministic ties", () => {
    const input = group(10.1);
    input.carrierQuotes = [
      carrier(100, "z"),
      carrier(100, "a"),
      carrier(180),
      { ...carrier(1), country: "Canada" },
    ];
    expect(buildSellerQuote(input, now)).toMatchObject({
      feeMinor: 100,
      personalEligible: false,
      source: "live_carrier",
      selectedCarrier: { carrierId: "a" },
      expiresAt: iso(now + 120_000),
    });
  });
  it("fails closed if no route and no live carrier, but permits a trusted carrier rate", () => {
    const input = group();
    input.road = null;
    expect(() => buildSellerQuote(input, now)).toThrow(
      /Road distance could not be verified/,
    );
    input.carrierQuotes = [carrier()];
    expect(buildSellerQuote(input, now)).toMatchObject({
      feeMinor: 1800,
      personalEligible: false,
      road: null,
    });
  });
  it("rejects stale and future road timestamps, expired/negative/mismatched carrier rates", () => {
    const input = group();
    input.road = { ...input.road!, measuredAt: iso(now - QUOTE_TTL_MS) };
    input.carrierQuotes = [
      { ...carrier(), expiresAt: iso(now) },
      { ...carrier(), feeMinor: -1 },
      { ...carrier(), currency: "CAD" },
    ];
    expect(() => buildSellerQuote(input, now)).toThrow(/could not be verified/);
    input.road.measuredAt = iso(now + 1);
    expect(() => buildSellerQuote(input, now)).toThrow();
  });
  it("requires origin ownership and country matching before using a plausible rate", () => {
    const input = group();
    input.settings!.originAddressId = 500;
    expect(() => buildSellerQuote(input, now)).toThrow(
      /settings no longer match/,
    );
    input.settings = null;
    input.destination.country = "Canada";
    input.carrierQuotes = [carrier()];
    expect(() => buildSellerQuote(input, now)).toThrow(/must match/);
  });
  it("snapshots original policy and evidence without sharing mutable tier or carrier references", () => {
    const input = group(4);
    input.carrierQuotes = [carrier()];
    const quote = buildSellerQuote(input, now);
    input.settings!.tiers[0]!.feeMinor = 999;
    input.origin.street = "changed";
    input.carrierQuotes[0]!.feeMinor = 0;
    expect(quote.feeMinor).toBe(600);
    expect(quote.settings?.tiers[0]?.feeMinor).toBe(600);
    expect(quote.origin.street).toBe("10 Test Road");
    expect(quote.carrierQuotes[0]?.feeMinor).toBe(1800);
  });
  it("calculates a single rate per seller group even for multiple items", () => {
    const a = group(4);
    a.items.push({ ...a.items[0]!, listingId: 999, quantity: 2 });
    const b = group(7, 12);
    const quote = buildCartDeliveryQuote([b, a], now);
    expect(quote.totalFeeMinor).toBe(1500);
    expect(quote.groups.map((q) => q.sellerId)).toEqual([11, 12]);
  });
  it("never returns a partial, duplicate or mixed-market cart quote", () => {
    expect(() =>
      buildCartDeliveryQuote([group(), group(15, 12)], now),
    ).toThrow();
    expect(() => buildCartDeliveryQuote([group(), group()], now)).toThrow(
      /one group per seller/,
    );
    const b = group(5, 12);
    b.destination = address(3);
    expect(() => buildCartDeliveryQuote([group(), b], now)).toThrow(
      /same destination/,
    );
  });
});

const exact = {
  geometry: { coordinates: [-80, 26] },
  properties: {
    countrycode: "US",
    city: "Test City",
    state: "Florida",
    postcode: "12345",
    street: "Test Road",
    housenumber: "10",
  },
};
describe("road provider", () => {
  it("requires one exact house/street/city/state/postal and an explicit country", () => {
    expect(exactAddressCoordinates(address(1), [exact])).toEqual({
      lat: 26,
      lng: -80,
    });
    expect(
      exactAddressCoordinates(address(1), [
        {
          ...exact,
          properties: { ...exact.properties, housenumber: undefined },
        },
      ]),
    ).toBeNull();
    expect(
      exactAddressCoordinates(address(1), [
        { ...exact, properties: { ...exact.properties, countrycode: "CA" } },
      ]),
    ).toBeNull();
    expect(
      exactAddressCoordinates(address(1), [
        exact,
        { ...exact, geometry: { coordinates: [-81, 26] } },
      ]),
    ).toBeNull();
  });
  it("does not call external providers when disabled", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls++;
      throw new Error("should not call");
    }) as typeof fetch;
    expect(
      await verifiedPreviewRoad(address(1), address(2), {
        enabled: false,
        fetcher,
      }),
    ).toBeNull();
    expect(calls).toBe(0);
  });
  it("uses raw road meters and never passes unit/contact details to providers", async () => {
    const urls: string[] = [];
    const fetcher = (async (url: string) => {
      urls.push(url);
      if (url.includes("photon")) return Response.json({ features: [exact] });
      return Response.json({
        code: "Ok",
        routes: [{ distance: 8046.71 }],
        waypoints: [{ distance: 1 }, { distance: 1 }],
      });
    }) as typeof fetch;
    const result = await verifiedPreviewRoad(address(1), address(2), {
      enabled: true,
      fetcher,
      clock: () => now,
    });
    expect(result).toEqual({
      source: "osrm",
      distanceMeters: 8046.71,
      measuredAt: iso(now),
    });
    expect(urls).toHaveLength(3);
    expect(urls.join(" ")).not.toContain("Private");
  });
  it.each([
    null,
    { code: "NoRoute" },
    {
      code: "Ok",
      routes: [{ distance: 100 }],
      waypoints: [{ distance: 1 }, { distance: 100 }],
    },
  ])("fails closed on unavailable or imprecise routes", async (data) => {
    const fetcher = (async (url: string) =>
      url.includes("photon")
        ? Response.json({ features: [exact] })
        : data
          ? Response.json(data)
          : new Response("", { status: 502 })) as typeof fetch;
    expect(
      await verifiedPreviewRoad(address(1), address(2), {
        enabled: true,
        fetcher,
      }),
    ).toBeNull();
  });
});

describe("shared native and web form contract", () => {
  const data: DeliverySettingsResponse = {
    country: "USA",
    currency: "USD",
    currencyDecimals: 2,
    settings: policy(settings),
    origins: [
      {
        id: 1,
        label: "Origin",
        street: "10 Test Road",
        city: "Test City",
        country: "USA",
      },
    ],
    previewOnly: true,
    needsReview: false,
  };
  it("round-trips saved rates and never invents defaults", () => {
    expect(settingsPayload(settingsForm(data), data)).toEqual(policy(settings));
    const empty = { ...data, settings: null };
    expect(settingsPayload(settingsForm(empty), empty)).toBeNull();
  });
  it("parses decimal commas without rounding or accepting negative/excess precision", () => {
    const form = settingsForm(data);
    form.tiers[0]!.fee = "1,23";
    expect(settingsPayload(form, data)?.tiers[0]?.feeMinor).toBe(123);
    for (const fee of ["1.234", "-1", "", "Infinity", "1e3"]) {
      form.tiers[0]!.fee = fee;
      expect(settingsPayload(form, data)).toBeNull();
    }
  });
});
