import {
  dedupeOverlappingPlaces,
  MAX_GEO_PLACES,
  normalizePlaceInput,
  placesToLegacyAudience,
  resolveHaitiPlaceIdsByName,
  serializeGeoPlaces,
  type GeoPlace,
} from "./geoPlaces";

export const VALID_PLANS = ["1day", "3day", "7day"] as const;
export type Plan = (typeof VALID_PLANS)[number];

export const VALID_PAY_METHODS = ["card", "usdt", "moncash", "natcash", "sepa", "apple", "wallet"] as const;
export type PayMethod = (typeof VALID_PAY_METHODS)[number];

export const PLAN_META: Record<Plan, { days: number; basePrice: number }> = {
  "1day": { days: 1, basePrice: 2.00 },
  "3day": { days: 3, basePrice: 5.00 },
  "7day": { days: 7, basePrice: 10.00 },
};

/**
 * Native iOS/Android Boost Video only — fixed store-billing SKUs.
 * Web / PLAN_META stay on the flexible $2/$5/$10 catalog.
 */
export const NATIVE_VIDEO_BOOST_PLAN_IDS = ["1day", "7day"] as const;
export type NativeVideoBoostPlanId = (typeof NATIVE_VIDEO_BOOST_PLAN_IDS)[number];

export const NATIVE_VIDEO_BOOST_PLANS: Record<
  NativeVideoBoostPlanId,
  { days: number; amountUsd: number; iapProductId: string; label: string }
> = {
  "1day": {
    days: 1,
    amountUsd: 5.0,
    iapProductId: "com.flexamarket.mobile.boost.video.1day",
    label: "1 day",
  },
  "7day": {
    days: 7,
    amountUsd: 15.0,
    iapProductId: "com.flexamarket.mobile.boost.video.7day",
    label: "7 days",
  },
};

export function isNativeVideoBoostPlanId(raw: unknown): raw is NativeVideoBoostPlanId {
  return raw === "1day" || raw === "7day";
}

const LEGACY_NATIVE_VIDEO_BOOST_PRODUCTS: Record<string, NativeVideoBoostPlanId> = {
  "com.flexamarket.boost.video.1day": "1day",
  "com.flexamarket.boost.video.7day": "7day",
};

export function nativeVideoBoostPlanIdForProduct(productId: unknown): NativeVideoBoostPlanId | null {
  if (typeof productId !== "string") return null;
  const id = productId.trim();
  if (id === NATIVE_VIDEO_BOOST_PLANS["1day"].iapProductId) return "1day";
  if (id === NATIVE_VIDEO_BOOST_PLANS["7day"].iapProductId) return "7day";
  return Object.prototype.hasOwnProperty.call(LEGACY_NATIVE_VIDEO_BOOST_PRODUCTS, id)
    ? LEGACY_NATIVE_VIDEO_BOOST_PRODUCTS[id] ?? null : null;
}

/** Strict fixed-price validation for native video boosts (no custom budget). */
export function validateNativeVideoBoostPricing(input: {
  planId?: unknown;
  budget?: unknown;
  durationDays?: unknown;
}):
  | {
      ok: true;
      planId: NativeVideoBoostPlanId;
      days: number;
      amountUsd: number;
      iapProductId: string;
    }
  | { ok: false; error: string } {
  if (!isNativeVideoBoostPlanId(input.planId)) {
    return { ok: false, error: "Native video boosts only support 1-day ($5) or 7-day ($15) plans" };
  }
  const meta = NATIVE_VIDEO_BOOST_PLANS[input.planId];
  if (input.durationDays != null && input.durationDays !== "") {
    const days = Number(input.durationDays);
    if (!Number.isFinite(days) || Math.round(days) !== meta.days) {
      return { ok: false, error: `Duration must be ${meta.days} day(s) for the selected plan` };
    }
  }
  if (input.budget != null && input.budget !== "") {
    const budget = roundUsdCents(typeof input.budget === "number" ? input.budget : parseFloat(String(input.budget)));
    if (!Number.isFinite(budget) || Math.abs(budget - meta.amountUsd) > 0.009) {
      return {
        ok: false,
        error: `Payable amount must be $${meta.amountUsd.toFixed(2)} USD for the ${meta.label} plan`,
      };
    }
  }
  return {
    ok: true,
    planId: input.planId,
    days: meta.days,
    amountUsd: meta.amountUsd,
    iapProductId: meta.iapProductId,
  };
}

/** Preset chips shown in UI; continuous 1–50 km also accepted on validate. */
export const VALID_RADIUS_KM = [1, 5, 10, 20, 25, 50] as const;
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 50;

export function isValidRadiusKm(n: number | null | undefined): boolean {
  if (n == null || !Number.isFinite(n)) return false;
  const r = Math.round(n);
  return r >= MIN_RADIUS_KM && r <= MAX_RADIUS_KM;
}

export const EUROPE_COUNTRIES = new Set<string>([
  "France", "Germany", "Spain", "Italy", "Portugal", "Belgium", "Netherlands",
  "Ireland", "Austria", "Finland", "Greece", "Luxembourg", "Slovakia", "Slovenia",
  "Estonia", "Latvia", "Lithuania", "Cyprus", "Malta", "United Kingdom",
  "Switzerland", "Norway", "Sweden", "Denmark", "Poland", "Czech Republic",
  "Hungary", "Romania", "Bulgaria", "Croatia", "Iceland",
]);

export function getAllowedMethods(country: string | null | undefined): PayMethod[] {
  // wallet = promo balance; always available alongside country-specific methods.
  if (country === "Haiti") return ["wallet", "moncash", "natcash"];
  if (country && EUROPE_COUNTRIES.has(country)) return ["wallet", "card", "sepa", "apple", "moncash"];
  return ["wallet", "card", "moncash"];
}

export const HAITI_DEPARTMENTS = [
  "Ouest", "Sud-Est", "Nord", "Nord-Est", "Artibonite",
  "Centre", "Sud", "Grand'Anse", "Nord-Ouest", "Nippes",
] as const;

export const VALID_OBJECTIVES = ["auto", "messages", "views"] as const;
export type Objective = (typeof VALID_OBJECTIVES)[number];

export const VALID_AUDIENCE_TYPES = ["advantage_plus", "custom"] as const;
export type AudienceType = (typeof VALID_AUDIENCE_TYPES)[number];

export const VALID_GENDERS = ["all", "male", "female"] as const;
export type Gender = (typeof VALID_GENDERS)[number];

export type Audience = {
  country: string;
  /** Primary / legacy single state (first of `states` when multi). */
  state?: string | null;
  /** Multiple departments / states selected for targeting. */
  states?: string[] | null;
  city?: string | null;
  cities?: string[] | null;
  neighborhood?: string | null;
  radiusKm?: number | null;
  /** Structured worldwide places (ids + coords). Encoded into interests for storage. */
  places?: GeoPlace[] | null;
  /** Interests array including optional geo places marker payload. */
  interests?: string[] | null;
  audienceType?: AudienceType | null;
  ageMin?: number | null;
  ageMax?: number | null;
  gender?: Gender | null;
  objective?: Objective | null;
  audienceName?: string | null;
};

/** Encode multi-state selection into the legacy single `state` text column. */
export function encodeAudienceStates(states: string[] | null | undefined, fallback?: string | null): string | null {
  const cleaned = (states ?? [])
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  if (cleaned.length > 1) return cleaned.join(",");
  if (cleaned.length === 1) return cleaned[0];
  return fallback?.trim() || null;
}

/** Decode legacy single state or comma-separated multi-state column. */
export function decodeAudienceStates(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

/** True when a viewer state matches a boost audience state column (single or multi). */
export function audienceStateMatches(audienceState: string | null | undefined, viewerState: string): boolean {
  if (!audienceState) return true;
  const needle = viewerState.trim().toLowerCase();
  if (!needle) return true;
  return decodeAudienceStates(audienceState).some((s) => s.toLowerCase() === needle);
}

export type AudienceValidation =
  | { ok: true; audience: Audience }
  | { ok: false; error: string };

export function validateAudience(
  raw: unknown,
  userCountry: string | null | undefined,
): AudienceValidation {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Audience required" };
  const a = raw as Record<string, unknown>;

  const country = typeof a.country === "string" ? a.country.trim() : "";
  if (!country) return { ok: false, error: "Audience country required" };
  if (!userCountry) {
    return { ok: false, error: "Complete your profile (country) before boosting" };
  }
  if (country !== userCountry) {
    return { ok: false, error: "Audience country must match your account country" };
  }

  const neighborhood = typeof a.neighborhood === "string" ? a.neighborhood.trim() || null : null;
  const radiusKm =
    typeof a.radiusKm === "number" && Number.isFinite(a.radiusKm)
      ? Math.round(a.radiusKm)
      : null;

  // Structured worldwide places (optional) — preferred over free-text cities.
  let places: GeoPlace[] | null = null;
  if (Array.isArray(a.places)) {
    const cleaned: GeoPlace[] = [];
    const seen = new Set<string>();
    for (const raw of a.places) {
      const place = normalizePlaceInput(raw);
      if (!place) continue;
      if (place.country !== country) {
        return { ok: false, error: "All targeted locations must be in your advertising market country" };
      }
      if (seen.has(place.id)) continue;
      seen.add(place.id);
      cleaned.push(place);
      if (cleaned.length >= MAX_GEO_PLACES) break;
    }
    if (cleaned.length > 0) places = dedupeOverlappingPlaces(cleaned);
  }

  // Multi-department / state selection (preferred) + legacy single `state`.
  let states: string[] | null = null;
  if (Array.isArray(a.states)) {
    const cleaned = (a.states as unknown[])
      .map((s) => (typeof s === "string" ? s.trim() : ""))
      .filter((s) => s.length > 0)
      .slice(0, MAX_GEO_PLACES);
    if (cleaned.length > 0) states = Array.from(new Set(cleaned));
  } else if (typeof a.state === "string" && a.state.trim()) {
    // Support comma-encoded multi from clients that still send `state`.
    const decoded = decodeAudienceStates(a.state);
    if (decoded.length > 0) states = decoded;
  }

  // Support both legacy single city and new multi-city array.
  let cities: string[] | null = null;
  if (Array.isArray(a.cities)) {
    const cleaned = (a.cities as unknown[])
      .map(c => (typeof c === "string" ? c.trim() : ""))
      .filter(c => c.length > 0)
      .slice(0, MAX_GEO_PLACES);
    if (cleaned.length > 0) cities = Array.from(new Set(cleaned));
  } else if (typeof a.city === "string" && a.city.trim()) {
    cities = [a.city.trim()];
  }

  // New Facebook-like fields (all optional)
  const audienceType = VALID_AUDIENCE_TYPES.includes(a.audienceType as AudienceType) ? (a.audienceType as AudienceType) : "advantage_plus";

  // Merge structured places into legacy columns for delivery SQL.
  if (places && places.length > 0) {
    const legacy = placesToLegacyAudience(places);
    states = Array.from(new Set([...(states ?? []), ...legacy.states]));
    cities = Array.from(new Set([...(cities ?? []), ...legacy.cities]));
    if (states.length === 0) states = null;
    if (cities.length === 0) cities = null;
  } else if (country === "Haiti" && audienceType === "custom" && (cities?.length || states?.length)) {
    // Legacy text-only Custom campaigns: resolve exact/alias names to a single
    // catalog place. Ambiguous names are dropped (never expand to whole country).
    const resolved: GeoPlace[] = [];
    const seen = new Set<string>();
    for (const s of states ?? []) {
      const r = resolveHaitiPlaceIdsByName(s, null);
      if (r.place?.kind === "department" && !seen.has(r.place.id)) {
        seen.add(r.place.id);
        resolved.push(r.place);
      }
    }
    for (const c of cities ?? []) {
      const r = resolveHaitiPlaceIdsByName(c, (states ?? [])[0] ?? null);
      if (r.place && !seen.has(r.place.id)) {
        seen.add(r.place.id);
        resolved.push(r.place);
      }
    }
    if (resolved.length > 0) places = dedupeOverlappingPlaces(resolved);
  }

  const state = states && states.length > 0 ? states[0] : null;
  // Legacy single-city field (kept for backward compat).
  const city = cities && cities.length > 0 ? cities[0] : null;

  if (country === "Haiti" && audienceType === "custom") {
    const hasPlaces = (places?.length ?? 0) > 0;
    if ((!states || states.length === 0) && !hasPlaces && !(cities && cities.length > 0)) {
      return { ok: false, error: "Please select at least one department or location to continue." };
    }
    for (const s of states ?? []) {
      if (!HAITI_DEPARTMENTS.includes(s as typeof HAITI_DEPARTMENTS[number])) {
        return { ok: false, error: "Invalid Haitian department" };
      }
    }
  }

  const interests = serializeGeoPlaces(places);

  if (radiusKm !== null && !isValidRadiusKm(radiusKm)) {
    return { ok: false, error: `Radius must be between ${MIN_RADIUS_KM} and ${MAX_RADIUS_KM} km` };
  }

  const ageMinRaw = typeof a.ageMin === "number" ? a.ageMin : parseInt(String(a.ageMin ?? "18"), 10);
  const ageMaxRaw = typeof a.ageMax === "number" ? a.ageMax : parseInt(String(a.ageMax ?? "65"), 10);
  const ageMin = Number.isFinite(ageMinRaw) ? Math.max(18, Math.min(65, ageMinRaw)) : 18;
  const ageMax = Number.isFinite(ageMaxRaw) ? Math.max(ageMin, Math.min(99, ageMaxRaw)) : 65;
  const gender = VALID_GENDERS.includes(a.gender as Gender) ? (a.gender as Gender) : "all";
  const objective = VALID_OBJECTIVES.includes(a.objective as Objective) ? (a.objective as Objective) : "auto";
  const audienceName = typeof a.audienceName === "string" ? a.audienceName.trim().slice(0, 100) || null : null;

  return {
    ok: true,
    audience: {
      country,
      state: encodeAudienceStates(states, state),
      states,
      city,
      cities,
      neighborhood,
      radiusKm,
      places,
      interests,
      audienceType,
      ageMin,
      ageMax,
      gender,
      objective,
      audienceName,
    },
  };
}

/**
 * @deprecated Prefer countEligibleAudienceUsers — never invent reach from budget.
 * Kept as a sync fallback only when DB is unavailable (returns 0, not a fabrication).
 */
export function estimateReach(_budget: number, _plan: Plan, _audience: Audience): number {
  return 0;
}

export type EligibleAudienceCountResult = {
  /** Real eligible Flexa Market users matching geo targeting. */
  eligibleUsers: number;
  /** Source of the number — always "users" when counted from Postgres. */
  source: "users";
};

/**
 * Count real eligible users in DigitalOcean Postgres for audience targeting.
 * Uses country + structured places (state/city/radius/polygon). Never fabricates.
 */
export async function countEligibleAudienceUsers(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  usersTable: any,
  audience: Audience,
  activity?: { days: number; sellerId: number },
): Promise<EligibleAudienceCountResult> {
  const { sql, and, eq, or } = await import("drizzle-orm");
  const country = audience.country;
  const effectivePlaces = audience.places?.length
    ? dedupeOverlappingPlaces(audience.places)
    : [];
  const nationwide =
    audience.audienceType !== "custom" ||
    effectivePlaces.some((p) => p.kind === "country") ||
    (effectivePlaces.length === 0 &&
      !(audience.states?.length) &&
      !(audience.cities?.length) &&
      !audience.city &&
      !audience.state);

  const baseConds = [
    eq(usersTable.country, country),
    eq(usersTable.isBanned, false),
  ];

  if (activity) {
    // Look back over a window equal to the selected campaign duration.
    baseConds.push(
      sql`${usersTable.id} <> ${activity.sellerId}`,
      sql`${usersTable.lastSeenAt} BETWEEN now() - ${activity.days}::int * interval '24 hours' AND now()`,
    );
  }

  if (nationwide) {
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(usersTable)
      .where(and(...baseConds));
    return { eligibleUsers: Number(row?.n ?? 0), source: "users" };
  }

  // Pull a bounded candidate set and match in JS (radius + polygon + overlapping dedupe).
  const states = new Set(
    (audience.states?.length
      ? audience.states
      : audience.state
        ? decodeAudienceStates(audience.state)
        : []
    ).map((s) => s.toLowerCase()),
  );
  for (const p of effectivePlaces) {
    if (p.state) states.add(p.state.toLowerCase());
    if (p.kind === "department" || p.kind === "state" || p.kind === "region") {
      states.add((p.state || p.name).toLowerCase());
    }
  }
  const cities = new Set(
    (audience.cities?.length
      ? audience.cities
      : audience.city
        ? [audience.city]
        : []
    ).map((c) => c.toLowerCase()),
  );
  for (const p of effectivePlaces) {
    if (p.kind === "city" || p.kind === "commune" || p.kind === "district") {
      cities.add((p.city || p.name).toLowerCase());
    }
  }

  const stateList = Array.from(states);
  const cityList = Array.from(cities);
  const geoOr: ReturnType<typeof sql>[] = [];
  if (stateList.length) {
    geoOr.push(
      sql`lower(coalesce(${usersTable.state}, '')) in (${sql.join(
        stateList.map((s) => sql`${s}`),
        sql`, `,
      )})`,
    );
  }
  if (cityList.length) {
    geoOr.push(
      sql`lower(coalesce(${usersTable.location}, '')) in (${sql.join(
        cityList.map((c) => sql`${c}`),
        sql`, `,
      )})`,
    );
  }
  // Users with coordinates near any place centroid (radius filter applied in JS).
  const hasRadiusTargets = effectivePlaces.some(
    (p) => (p.radiusKm ?? audience.radiusKm) && p.lat != null && p.lng != null,
  ) || effectivePlaces.some((p) => p.polygon && p.polygon.length >= 3);
  if (hasRadiusTargets) {
    geoOr.push(sql`(${usersTable.latitude} IS NOT NULL AND ${usersTable.longitude} IS NOT NULL)`);
  }

  if (geoOr.length === 0) {
    if (activity) return { eligibleUsers: 0, source: "users" };
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(usersTable)
      .where(and(...baseConds));
    return { eligibleUsers: Number(row?.n ?? 0), source: "users" };
  }

  const candidates = await db
    .select({
      id: usersTable.id,
      state: usersTable.state,
      location: usersTable.location,
      latitude: usersTable.latitude,
      longitude: usersTable.longitude,
    })
    .from(usersTable)
    .where(and(...baseConds, or(...geoOr)))
    .limit(activity ? 50_001 : 50_000);
  // Never show a truncated regional sample as the complete audience.
  if (activity && candidates.length > 50_000) return { eligibleUsers: 0, source: "users" };

  const { viewerMatchesGeoPlaces } = await import("./geoPlaces");
  let matched = 0;
  for (const u of candidates) {
    const viewer = {
      country,
      state: u.state,
      city: u.location,
      lat: u.latitude,
      lng: u.longitude,
    };
    if (effectivePlaces.length > 0) {
      if (viewerMatchesGeoPlaces(effectivePlaces, viewer, audience.radiusKm ?? null)) matched += 1;
    } else {
      const st = (u.state || "").toLowerCase();
      const city = (u.location || "").toLowerCase();
      if ((stateList.length === 0 || stateList.includes(st)) &&
          (cityList.length === 0 || cityList.includes(city))) {
        matched += 1;
      } else if (stateList.includes(st) || cityList.includes(city)) {
        matched += 1;
      }
    }
  }
  return { eligibleUsers: matched, source: "users" };
}

/** Minimum total campaign budget in USD (flexible custom budgets start here). */
export const MIN_BOOST_BUDGET = 2;
/**
 * Soft fraud / ops threshold — budgets at or above this are accepted but flagged
 * for elevated monitoring. Not shown as a UI maximum.
 */
export const LARGE_BOOST_BUDGET_USD = 500;
/**
 * Hard ceiling for payment-provider safety and abuse prevention.
 * There is no fixed maximum in the seller UI; this is server-only.
 */
export const ABSOLUTE_MAX_BOOST_BUDGET_USD = 25_000;

export function roundUsdCents(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function planDays(plan: Plan): number {
  return PLAN_META[plan].days;
}

/** Even daily allocation used for delivery pacing (never exceeds total budget). */
export function dailyBudgetFromTotal(totalBudget: number, plan: Plan): number {
  const days = Math.max(1, planDays(plan));
  return roundUsdCents(totalBudget / days);
}

export function validateBudget(
  raw: unknown,
  _plan: Plan,
): { ok: true; budget: number; largeBudget: boolean } | { ok: false; error: string } {
  const n = typeof raw === "number" ? raw : parseFloat(String(raw ?? ""));
  if (!Number.isFinite(n)) return { ok: false, error: "Invalid budget" };
  // Reject sub-cent noise and negative values before rounding.
  if (n < MIN_BOOST_BUDGET - 1e-9) {
    return { ok: false, error: `Budget must be at least $${MIN_BOOST_BUDGET.toFixed(2)}` };
  }
  if (n > ABSOLUTE_MAX_BOOST_BUDGET_USD + 1e-9) {
    return {
      ok: false,
      error: `Budget exceeds the payment-provider safety limit of $${ABSOLUTE_MAX_BOOST_BUDGET_USD.toLocaleString("en-US")}`,
    };
  }
  const budget = roundUsdCents(n);
  if (budget < MIN_BOOST_BUDGET) {
    return { ok: false, error: `Budget must be at least $${MIN_BOOST_BUDGET.toFixed(2)}` };
  }
  return { ok: true, budget, largeBudget: budget >= LARGE_BOOST_BUDGET_USD };
}
