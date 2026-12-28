/**
 * Shared boost interstitial delivery helpers.
 *
 * Advantage+ (automatic) targeting is country-wide: never pin a campaign to the
 * advertiser's home department/city. Custom targeting keeps explicit geo.
 */

import {
  campaignTargetPlaceIds,
  parseGeoPlacesFromInterests,
  pointInPolygon,
  resolveCatalogAreaFromCoords,
  resolveCatalogAreaFromProfile,
  toMarketIso,
  viewerMatchesGeoPlaces,
  type CatalogArea,
  haversineKm,
} from "./geoPlaces";

export type { CatalogArea };

export interface BoostGpsFix {
  allowed: boolean;
  capturedAt: number; // When the fix was taken, ms epoch.
  accuracyM: number;
  area: CatalogArea | null;
}

export interface LocalBoostInput {
  market: string;
  campaignCountry: string;
  targets: readonly string[];
  profile: CatalogArea | null;
  gps: BoostGpsFix | null;
  now: number; // Server time, ms epoch.
}

/** Device-test defaults for fresh / precise GPS. */
export const MAX_GPS_AGE_MS = 5 * 60 * 1000;
export const MAX_GPS_ACCURACY_M = 250;

/**
 * Single server decision for local (Custom zone) boost placement.
 * Chooses GPS area once when the fix is fresh + precise — including area:null
 * (do not fall back to an older profile city while traveling).
 */
export function eligibleForLocalBoost({
  market,
  campaignCountry,
  targets,
  profile,
  gps,
  now,
}: LocalBoostInput): boolean {
  const marketIso = toMarketIso(market);
  const campaignIso = toMarketIso(campaignCountry);
  if (!marketIso || campaignIso !== marketIso || targets.length === 0) {
    return false;
  }

  let area = profile;

  if (gps?.allowed) {
    const ageMs = now - gps.capturedAt;
    const isFresh = ageMs >= 0 && ageMs <= MAX_GPS_AGE_MS;
    const isPrecise =
      Number.isFinite(gps.accuracyM) &&
      gps.accuracyM > 0 &&
      gps.accuracyM <= MAX_GPS_ACCURACY_M;

    if (isFresh && isPrecise) {
      // Even when gps.area is null, do not fall back to a stale city.
      area = gps.area;
    }
  }

  if (!area || toMarketIso(area.country) !== marketIso) {
    return false;
  }

  const confirmedIds = new Set(area.placeIds);
  return targets.some((targetId) => confirmedIds.has(targetId));
}

/** Build a BoostGpsFix from raw client telemetry. Never trusts client place ids. */
export function buildBoostGpsFix(input: {
  allowed?: boolean | null;
  lat?: number | null;
  lng?: number | null;
  accuracyM?: number | null;
  capturedAt?: number | null;
  countryHint?: string | null;
}): BoostGpsFix | null {
  if (!input.allowed) {
    return input.allowed === false
      ? { allowed: false, capturedAt: 0, accuracyM: 0, area: null }
      : null;
  }
  const lat = input.lat;
  const lng = input.lng;
  if (
    lat == null ||
    lng == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    return { allowed: true, capturedAt: Number(input.capturedAt) || 0, accuracyM: Number(input.accuracyM) || 0, area: null };
  }
  const accuracyM = Number(input.accuracyM);
  const capturedAt = Number(input.capturedAt);
  const area = resolveCatalogAreaFromCoords({
    lat,
    lng,
    accuracyM: Number.isFinite(accuracyM) ? accuracyM : null,
    countryHint: input.countryHint,
  });
  return {
    allowed: true,
    capturedAt: Number.isFinite(capturedAt) ? capturedAt : 0,
    accuracyM: Number.isFinite(accuracyM) && accuracyM > 0 ? accuracyM : 9999,
    area,
  };
}

export type BoostAudienceType = "advantage_plus" | "custom" | string | null | undefined;

/** True when regional (department/city) filters should apply for this campaign. */
export function usesRegionalBoostGeo(audienceType: BoostAudienceType): boolean {
  const t = (audienceType ?? "advantage_plus").toString().trim().toLowerCase();
  return t === "custom";
}

/**
 * Resolve state/city written at boost initiate.
 * Advantage+ → always null (country-wide). Custom → honor wizard selections.
 */
export function resolveBoostInitiateGeo(opts: {
  audienceType: BoostAudienceType;
  bodyState?: string | null;
  bodyStates?: string[];
  bodyCity?: string | null;
  bodyCities?: string[];
  /** Only used for custom admin fallbacks — never for Advantage+. */
  fallbackState?: string | null;
  fallbackCity?: string | null;
}): { state: string | null; city: string | null; cities: string[] | null } {
  const audienceType =
    opts.audienceType === "custom" ? "custom" : "advantage_plus";

  if (audienceType !== "custom") {
    return { state: null, city: null, cities: null };
  }

  const bodyState = (opts.bodyState ?? "").trim();
  const bodyStates = (opts.bodyStates ?? [])
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim());
  const bodyCity = (opts.bodyCity ?? "").trim();
  const bodyCities = (opts.bodyCities ?? [])
    .filter((c): c is string => typeof c === "string" && c.trim().length > 0)
    .map((c) => c.trim());

  const state =
    bodyState || bodyStates[0] || (opts.fallbackState ?? null) || null;
  const city = bodyCity || bodyCities[0] || (opts.fallbackCity ?? null) || null;
  const cities = bodyCities.length > 0 ? bodyCities : null;
  return { state, city, cities };
}

/**
 * Audience fields to stamp on a listing when activating a boost.
 * Clears stale regional geo for Advantage+ so older campaigns re-enter rotation.
 */
export function listingAudienceFieldsForActivation(boost: {
  audienceType?: string | null;
  audienceCountry?: string | null;
  audienceState?: string | null;
  audienceCity?: string | null;
  audienceCities?: string[] | null;
  audienceNeighborhood?: string | null;
  audienceRadiusKm?: number | null;
}): {
  boostAudienceCountry: string | null;
  boostAudienceState: string | null;
  boostAudienceCity: string | null;
  boostAudienceCities: string[] | null;
  boostAudienceNeighborhood: string | null;
  boostAudienceRadiusKm: number | null;
  boostAudienceType: string;
} {
  const audienceType =
    boost.audienceType === "custom" ? "custom" : "advantage_plus";
  const regional = usesRegionalBoostGeo(audienceType);
  return {
    boostAudienceCountry: boost.audienceCountry ?? null,
    boostAudienceState: regional ? (boost.audienceState ?? null) : null,
    boostAudienceCity: regional ? (boost.audienceCity ?? null) : null,
    boostAudienceCities: regional ? (boost.audienceCities ?? null) : null,
    boostAudienceNeighborhood: regional
      ? (boost.audienceNeighborhood ?? null)
      : null,
    boostAudienceRadiusKm: regional ? (boost.audienceRadiusKm ?? null) : null,
    boostAudienceType: audienceType,
  };
}

/** Pure check: does viewer city match listing audience city columns? */
export function audienceCityMatchesViewer(
  viewerCity: string | null | undefined,
  boostAudienceCity: string | null | undefined,
  boostAudienceCities: string[] | null | undefined,
): boolean {
  if (!viewerCity) return true;
  const v = viewerCity.trim().toLowerCase();
  if (!v) return true;
  const single = (boostAudienceCity ?? "").trim().toLowerCase();
  if (single && single === v) return true;
  const many = (boostAudienceCities ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  if (many.includes(v)) return true;
  // Empty targeting = country-wide within country gate.
  if (!single && many.length === 0) return true;
  return false;
}

const CF_COUNTRY: Record<string, string> = {
  HT: "Haiti", DO: "Dominican Republic", US: "USA", FR: "France", CA: "Canada",
  MX: "Mexico", BR: "Brazil", CL: "Chile", GB: "United Kingdom", DE: "Germany",
  ES: "Spain", IT: "Italy", MQ: "Martinique", GP: "Guadeloupe",
  GF: "French Guiana", CU: "Cuba", JM: "Jamaica", PR: "Puerto Rico",
  TT: "Trinidad and Tobago",
};

function normalizeCountryName(raw: string | null | undefined): string | null {
  const c = (raw ?? "").trim().toLowerCase();
  return c || null;
}

/** Split campaign target countries (`Haiti,Dominican Republic` / pipe). */
export function splitBoostAudienceCountries(
  boostAudienceCountry: string | null | undefined,
): string[] {
  const raw = (boostAudienceCountry ?? "").trim();
  if (!raw) return [];
  return raw
    .split(/[,|]/)
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Whether an interstitial campaign may enter automatic rotation for the
 * viewer's current browsing country.
 *
 * Rules (aligned with Flexa Market country selection):
 * - Audience null / empty / ALL → listing marketplace country must match
 *   (ALL never unlocks a foreign listing country).
 * - Explicit single or multi-country audience → eligible in each listed
 *   country (a Haiti+DR campaign can rotate in both markets).
 * - Creator role is irrelevant here — Sellers/Admins/Super Admins share this rule.
 */
export function isInterstitialEligibleForBrowsingCountry(opts: {
  listingCountry?: string | null;
  boostAudienceCountry?: string | null;
  browsingCountry: string | null | undefined;
}): boolean {
  const viewer = normalizeCountryName(opts.browsingCountry);
  if (!viewer) return false;
  const listing = normalizeCountryName(opts.listingCountry);
  const audienceRaw = (opts.boostAudienceCountry ?? "").trim();
  const audience = audienceRaw.toLowerCase();
  const parts = splitBoostAudienceCountries(audienceRaw);

  if (!audienceRaw || audience === "all" || parts.includes("all")) {
    return !!listing && listing === viewer;
  }
  if (parts.includes(viewer)) return true;
  return audience === viewer;
}

/**
 * Custom campaigns may restrict to department / commune. Advantage+ is
 * country-wide. Empty regional targeting = whole country within the country gate.
 */
export function isInterstitialEligibleForRegionalGeo(opts: {
  audienceType?: string | null;
  boostAudienceState?: string | null;
  boostAudienceCity?: string | null;
  boostAudienceCities?: string[] | null;
  viewerState?: string | null;
  viewerCity?: string | null;
}): boolean {
  if (!usesRegionalBoostGeo(opts.audienceType)) return true;

  const viewerState = (opts.viewerState ?? "").trim().toLowerCase();
  if (viewerState) {
    const rawState = (opts.boostAudienceState ?? "").trim();
    if (rawState) {
      const states = rawState.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (!states.includes(viewerState)) return false;
    }
  }

  return audienceCityMatchesViewer(
    opts.viewerCity,
    opts.boostAudienceCity,
    opts.boostAudienceCities,
  );
}

/**
 * Structured places / radius / polygon gate for Custom campaigns.
 * One server decision for all local placements (web + iOS + Android).
 *
 * - Advantage+ → always true (country-wide; caller owns country gate).
 * - Places / legacy zones → exact catalog place ids via eligibleForLocalBoost.
 * - Fresh precise GPS outside a radius/polygon never passes via profile address.
 */
export function isInterstitialEligibleForGeoPlaces(opts: {
  audienceType?: string | null;
  boostAudienceCountry?: string | null;
  boostAudienceInterests?: string[] | null;
  boostAudienceRadiusKm?: number | null;
  boostAudienceState?: string | null;
  boostAudienceCity?: string | null;
  boostAudienceCities?: string[] | null;
  viewer: {
    country?: string | null;
    state?: string | null;
    city?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  gps?: BoostGpsFix | null;
  now?: number;
}): boolean {
  if (!usesRegionalBoostGeo(opts.audienceType)) return true;

  const now = opts.now ?? Date.now();
  const places = parseGeoPlacesFromInterests(opts.boostAudienceInterests ?? null);
  const market =
    toMarketIso(opts.viewer.country) ||
    toMarketIso(opts.boostAudienceCountry) ||
    "";
  const campaignCountry =
    toMarketIso(places[0]?.countryCode || places[0]?.country) ||
    toMarketIso(opts.boostAudienceCountry) ||
    market;

  const profile = resolveCatalogAreaFromProfile({
    country: opts.viewer.country,
    state: opts.viewer.state,
    city: opts.viewer.city,
  });

  const gps =
    opts.gps ??
    (opts.viewer.lat != null && opts.viewer.lng != null
      ? buildBoostGpsFix({
          allowed: true,
          lat: opts.viewer.lat,
          lng: opts.viewer.lng,
          accuracyM: MAX_GPS_ACCURACY_M,
          capturedAt: now,
          countryHint: opts.viewer.country,
        })
      : null);

  const defaultRadius = opts.boostAudienceRadiusKm ?? null;
  const shapePlaces = places.filter((p) => {
    const radius = p.radiusKm ?? defaultRadius;
    return (p.polygon && p.polygon.length >= 3) || (radius != null && radius > 0 && p.lat != null && p.lng != null);
  });

  const gpsFreshPrecise =
    !!gps?.allowed &&
    now - gps.capturedAt >= 0 &&
    now - gps.capturedAt <= MAX_GPS_AGE_MS &&
    Number.isFinite(gps.accuracyM) &&
    gps.accuracyM > 0 &&
    gps.accuracyM <= MAX_GPS_ACCURACY_M;

  if (gpsFreshPrecise && shapePlaces.length > 0 && gps.area !== undefined) {
    const lat = opts.viewer.lat;
    const lng = opts.viewer.lng;
    // Prefer coordinates from the resolved GPS path (viewer lat/lng from request).
    if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
      const insideShape = shapePlaces.some((p) => {
        if (p.polygon && p.polygon.length >= 3 && pointInPolygon(lat, lng, p.polygon)) {
          return true;
        }
        const radius = p.radiusKm ?? defaultRadius;
        if (
          radius != null &&
          radius > 0 &&
          p.lat != null &&
          p.lng != null &&
          haversineKm(lat, lng, p.lat, p.lng) <= radius
        ) {
          return true;
        }
        return false;
      });
      if (insideShape) return true;
      // Valid GPS outside every radius/polygon → never let profile address pass.
      const idOnly = places.filter((p) => !shapePlaces.includes(p));
      if (idOnly.length === 0) return false;
      const targets = campaignTargetPlaceIds(idOnly);
      return eligibleForLocalBoost({
        market,
        campaignCountry,
        targets,
        profile,
        gps,
        now,
      });
    }
  }

  const states = (opts.boostAudienceState ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const cities = [
    ...(opts.boostAudienceCities ?? []),
    ...(opts.boostAudienceCity ? [opts.boostAudienceCity] : []),
  ]
    .map((c) => c.trim())
    .filter(Boolean);

  const targets = campaignTargetPlaceIds(places.length > 0 ? places : null, {
    country: opts.boostAudienceCountry || opts.viewer.country,
    cities,
    states,
  });

  if (targets.length > 0) {
    return eligibleForLocalBoost({
      market,
      campaignCountry,
      targets,
      profile,
      gps,
      now,
    });
  }

  // No resolvable place ids (ambiguous legacy text) → do not expand to whole country.
  if (places.length === 0 && (cities.length > 0 || states.length > 0)) {
    return false;
  }

  // Empty local targeting within Custom = whole country (within country gate).
  if (places.length === 0) {
    return isInterstitialEligibleForRegionalGeo({
      audienceType: opts.audienceType,
      boostAudienceState: opts.boostAudienceState,
      boostAudienceCity: opts.boostAudienceCity,
      boostAudienceCities: opts.boostAudienceCities,
      viewerState: opts.viewer.state,
      viewerCity: opts.viewer.city,
    });
  }

  // Fallback for structured places without id resolution quirks.
  return viewerMatchesGeoPlaces(places, opts.viewer, defaultRadius);
}

export type InterstitialViewerScope = {
  visibleCountries: string[];
  globalCountryAccess: boolean;
  isAdminViewer: boolean;
  state: string | null;
  city: string | null;
};

/**
 * Country/admin scope for /api/boost/random-video.
 * Mirrors promo-feed resolveViewerScope without importing the videos router (avoids DB mock coupling).
 */
export function resolveInterstitialViewerScope(input: {
  requestedCountry?: string;
  forceAllCountries?: boolean;
  cfIpCountry?: string | null;
  user?: {
    country?: string | null;
    state?: string | null;
    location?: string | null;
    isSuperAdmin?: boolean | null;
    isAdmin?: boolean | null;
    role?: string | null;
    adminScopeCountries?: string[] | string | null;
    adminCountries?: string[] | string | null;
  } | null;
  assignedAdminCountries?: string[];
  isGlobalCountryAdmin?: boolean;
}): InterstitialViewerScope {
  const requestedCountry = (input.requestedCountry ?? "").trim();
  const role = (input.user?.role ?? "").toString().toLowerCase();
  const isSuperAdmin = !!input.user?.isSuperAdmin || role === "superadmin";
  const isAdmin = (!!input.user?.isAdmin || role === "admin") && !isSuperAdmin;
  const isGlobalCountryAdmin = !!input.isGlobalCountryAdmin;
  const fallbackCountry =
    CF_COUNTRY[String(input.cfIpCountry ?? "").trim().toUpperCase()] ?? "Haiti";
  const assigned = (input.assignedAdminCountries ?? [])
    .map((c) => c.trim())
    .filter(Boolean);

  let visibleCountries: string[];
  let globalCountryAccess = false;

  if (isSuperAdmin || isGlobalCountryAdmin) {
    if (input.forceAllCountries || !requestedCountry) {
      visibleCountries = [];
      globalCountryAccess = true;
    } else {
      visibleCountries = [requestedCountry];
    }
  } else if (isAdmin) {
    if (requestedCountry) {
      const match = assigned.find((c) => c.toLowerCase() === requestedCountry.toLowerCase());
      visibleCountries = match ? [match] : ["__denied__"];
    } else {
      visibleCountries = assigned.length > 0 ? assigned : ["__denied__"];
    }
  } else if (input.user) {
    // Regular customers: account country only (ignore spoofed ?country=).
    visibleCountries = [input.user.country?.trim() || fallbackCountry];
  } else {
    // Guests: browsing ?country= or CF / Haiti — never empty (sql false).
    visibleCountries = [requestedCountry || fallbackCountry];
  }

  return {
    visibleCountries,
    globalCountryAccess,
    isAdminViewer: isSuperAdmin || isAdmin || isGlobalCountryAdmin,
    state: input.user?.state ?? null,
    city: input.user?.location ?? null,
  };
}
