import { describe, expect, it } from "vitest";
import {
  MAX_GPS_ACCURACY_M,
  MAX_GPS_AGE_MS,
  buildBoostGpsFix,
  eligibleForLocalBoost,
  isInterstitialEligibleForGeoPlaces,
} from "../lib/boostDelivery";
import {
  campaignTargetPlaceIds,
  resolveCatalogAreaFromCoords,
  resolveCatalogAreaFromProfile,
  resolveHaitiPlaceIdsByName,
  serializeGeoPlaces,
  type GeoPlace,
} from "../lib/geoPlaces";

const JEREMIE = resolveHaitiPlaceIdsByName("Jérémie").place!;
const OKAP = resolveHaitiPlaceIdsByName("Okap").place!;
const DELMAS = resolveHaitiPlaceIdsByName("Delmas").place!;
const PETION = resolveHaitiPlaceIdsByName("Pétion-Ville").place!;
const TABARRE = resolveHaitiPlaceIdsByName("Tabarre").place!;

const JEREMIE_ID = JEREMIE.id;
const NOW = 1_700_000_000_000;

function gpsAt(
  place: GeoPlace,
  opts?: { ageMs?: number; accuracyM?: number; allowed?: boolean; unresolved?: boolean },
) {
  const ageMs = opts?.ageMs ?? 30_000;
  const accuracyM = opts?.accuracyM ?? 40;
  if (opts?.allowed === false) {
    return buildBoostGpsFix({ allowed: false });
  }
  if (opts?.unresolved) {
    return {
      allowed: true,
      capturedAt: NOW - ageMs,
      accuracyM,
      area: null,
    };
  }
  return buildBoostGpsFix({
    allowed: true,
    lat: place.lat!,
    lng: place.lng!,
    accuracyM,
    capturedAt: NOW - ageMs,
    countryHint: "Haiti",
  });
}

describe("eligibleForLocalBoost — Jérémie campaign", () => {
  const targets = [JEREMIE_ID];
  const base = {
    market: "HT",
    campaignCountry: "HT",
    targets,
    now: NOW,
  };

  it("profile Okap + fresh precise GPS in Jérémie → qualifies", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Okap",
          state: "Nord",
        }),
        gps: gpsAt(JEREMIE),
      }),
    ).toBe(true);
  });

  it("profile Jérémie + fresh precise GPS in Okap → does not qualify", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Jérémie",
          state: "Grand'Anse",
        }),
        gps: gpsAt(OKAP),
      }),
    ).toBe(false);
  });

  it("profile Jérémie + expired GPS → qualifies on profile", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Jeremi",
        }),
        gps: gpsAt(OKAP, { ageMs: MAX_GPS_AGE_MS + 1 }),
      }),
    ).toBe(true);
  });

  it("profile Jérémie + permission denied → qualifies on profile", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Jérémie",
        }),
        gps: gpsAt(OKAP, { allowed: false }),
      }),
    ).toBe(true);
  });

  it("profile Okap + expired / denied GPS → does not qualify", () => {
    const profile = resolveCatalogAreaFromProfile({
      country: "Haiti",
      city: "Cap-Haïtien",
    });
    expect(
      eligibleForLocalBoost({
        ...base,
        profile,
        gps: gpsAt(JEREMIE, { ageMs: MAX_GPS_AGE_MS + 5_000 }),
      }),
    ).toBe(false);
    expect(
      eligibleForLocalBoost({
        ...base,
        profile,
        gps: gpsAt(JEREMIE, { allowed: false }),
      }),
    ).toBe(false);
  });

  it("profile Jérémie + valid GPS but unresolved commune → does not qualify", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Jérémie",
        }),
        gps: gpsAt(JEREMIE, { unresolved: true, accuracyM: 50 }),
      }),
    ).toBe(false);
  });

  it("country-only HT profile → does not qualify for a commune campaign", () => {
    expect(
      eligibleForLocalBoost({
        ...base,
        profile: resolveCatalogAreaFromProfile({ country: "Haiti" }),
        gps: null,
      }),
    ).toBe(false);
  });

  it("does not confuse two similarly named places with different ids", () => {
    const a = resolveHaitiPlaceIdsByName("Delmas");
    const b = resolveHaitiPlaceIdsByName("Pétion-Ville");
    expect(a.place?.id).not.toBe(b.place?.id);
    expect(
      eligibleForLocalBoost({
        market: "HT",
        campaignCountry: "HT",
        targets: [a.place!.id],
        profile: resolveCatalogAreaFromProfile({
          country: "Haiti",
          city: "Pétion-Ville",
        }),
        gps: null,
        now: NOW,
      }),
    ).toBe(false);
  });

  it("multi-zone Delmas + Pétionville + Tabarre — any one matches", () => {
    const targetsMulti = campaignTargetPlaceIds([DELMAS, PETION, TABARRE]);
    expect(targetsMulti.length).toBe(3);
    for (const city of ["Delmas", "Pétion-Ville", "Tabarre"] as const) {
      expect(
        eligibleForLocalBoost({
          market: "HT",
          campaignCountry: "HT",
          targets: targetsMulti,
          profile: resolveCatalogAreaFromProfile({ country: "Haiti", city }),
          gps: null,
          now: NOW,
        }),
      ).toBe(true);
    }
    expect(
      eligibleForLocalBoost({
        market: "HT",
        campaignCountry: "HT",
        targets: targetsMulti,
        profile: resolveCatalogAreaFromProfile({ country: "Haiti", city: "Okap" }),
        gps: null,
        now: NOW,
      }),
    ).toBe(false);
  });
});

describe("catalog search aliases", () => {
  it("Jeremi / Jérémie resolve to the same commune", () => {
    const a = resolveHaitiPlaceIdsByName("Jeremi");
    const b = resolveHaitiPlaceIdsByName("Jérémie");
    expect(a.place?.id).toBe(b.place?.id);
    expect(a.place?.id).toContain("jeremie");
  });

  it("Okap resolves uniquely to Cap-Haïtien", () => {
    const r = resolveHaitiPlaceIdsByName("Okap");
    expect(r.place?.id).toBe(OKAP.id);
    expect(r.ids).toContain(OKAP.id);
  });
});

describe("GPS resolve + radius/polygon profile lockout", () => {
  it("resolves Jérémie coords to commune catalog area", () => {
    const area = resolveCatalogAreaFromCoords({
      lat: JEREMIE.lat!,
      lng: JEREMIE.lng!,
      accuracyM: 40,
      countryHint: "Haiti",
    });
    expect(area?.country).toBe("HT");
    expect(area?.placeIds).toContain(JEREMIE_ID);
  });

  it("fresh GPS outside radius does not pass via Jérémie profile", () => {
    const pin: GeoPlace = {
      ...DELMAS,
      radiusKm: 5,
    };
    const interests = serializeGeoPlaces([pin]);
    // Viewer profile Jérémie but GPS near Okap (far from Delmas).
    expect(
      isInterstitialEligibleForGeoPlaces({
        audienceType: "custom",
        boostAudienceCountry: "Haiti",
        boostAudienceInterests: interests,
        boostAudienceRadiusKm: 5,
        viewer: {
          country: "Haiti",
          state: "Grand'Anse",
          city: "Jérémie",
          lat: OKAP.lat,
          lng: OKAP.lng,
        },
        gps: gpsAt(OKAP, { accuracyM: 30 }),
        now: NOW,
      }),
    ).toBe(false);
  });

  it("imprecise GPS still allows profile Jérémie for Jérémie campaign", () => {
    const interests = serializeGeoPlaces([JEREMIE]);
    expect(
      isInterstitialEligibleForGeoPlaces({
        audienceType: "custom",
        boostAudienceCountry: "Haiti",
        boostAudienceInterests: interests,
        viewer: {
          country: "Haiti",
          city: "Jérémie",
          state: "Grand'Anse",
          lat: OKAP.lat,
          lng: OKAP.lng,
        },
        gps: gpsAt(OKAP, { accuracyM: MAX_GPS_ACCURACY_M + 50 }),
        now: NOW,
      }),
    ).toBe(true);
  });
});

describe("paid delivery vs organic open", () => {
  it("Okap viewer is not eligible for Jérémie paid placement", () => {
    const interests = serializeGeoPlaces([JEREMIE]);
    expect(
      isInterstitialEligibleForGeoPlaces({
        audienceType: "custom",
        boostAudienceCountry: "Haiti",
        boostAudienceInterests: interests,
        viewer: { country: "Haiti", city: "Okap", state: "Nord" },
        gps: null,
        now: NOW,
      }),
    ).toBe(false);
  });

  it("source: listing detail does not auto-call random-video (organic share open)", async () => {
    const { readFileSync } = await import("node:fs");
    const { dirname, join } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const here = dirname(fileURLToPath(import.meta.url));
    const listingDetail = readFileSync(
      join(here, "../../../marketplace/src/pages/ListingDetail.tsx"),
      "utf8",
    );
    expect(listingDetail).not.toMatch(/\/api\/boost\/random-video/);
  });
});
