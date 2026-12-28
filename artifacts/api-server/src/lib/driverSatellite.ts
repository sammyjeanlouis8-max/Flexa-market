type Stop = {
  pickupAddress: string | null;
  pickupCity: string | null;
  deliveryAddress: string | null;
  deliveryCity: string | null;
  country: string | null;
  pickupLat?: number | null;
  pickupLng?: number | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
};

type RouteJson = {
  routes?: {
    distanceMeters: number;
    duration: string;
    polyline?: { encodedPolyline: string };
    legs?: {
      startLocation?: { latLng?: { latitude: number; longitude: number } };
      endLocation?: { latLng?: { latitude: number; longitude: number } };
    }[];
  }[];
  geocodingResults?: {
    origin?: { partialMatch?: boolean };
    destination?: { partialMatch?: boolean };
  };
};

export type SatellitePreview = {
  uri: string;
  km: number | null;
  minutes: number | null;
};

function isHaiti(country: string | null | undefined): boolean {
  return ["haiti", "haïti", "ht"].includes((country ?? "").toLowerCase());
}

/**
 * Build a Google-friendly Haiti address without duplicating city / country
 * already present in the free-form line (common in Capois / PAP listings).
 */
function foldAscii(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function formatSatelliteAddress(line: string, city: string | null): string {
  const cleaned = line.trim().replace(/\s+/g, " ");
  if (!cleaned) return "";
  const cityClean = (city ?? "").trim();
  const folded = foldAscii(cleaned);
  const hasHaiti = /\bhaiti\b/.test(folded);
  // City must match a comma-separated segment (avoid "Delmas 75" ≈ city "Delmas").
  const cityFold = foldAscii(cityClean);
  const segments = folded.split(",").map((s) => s.trim()).filter(Boolean);
  const hasCity =
    !!cityClean &&
    segments.some((seg) => seg === cityFold || seg.endsWith(` ${cityFold}`));

  if (hasCity && hasHaiti) return cleaned;
  if (hasCity && !hasHaiti) return `${cleaned}, Haiti`;
  return [cleaned, hasCity ? null : cityClean || null, hasHaiti ? null : "Haiti"]
    .filter(Boolean)
    .join(", ");
}

/** Soft in-process guard against runaway paid Maps/Routes calls. */
const PREVIEW_BUDGET = { windowMs: 60_000, max: 40, started: 0, count: 0 };

function withinPreviewBudget(): boolean {
  const now = Date.now();
  if (now - PREVIEW_BUDGET.started > PREVIEW_BUDGET.windowMs) {
    PREVIEW_BUDGET.started = now;
    PREVIEW_BUDGET.count = 0;
  }
  if (PREVIEW_BUDGET.count >= PREVIEW_BUDGET.max) return false;
  PREVIEW_BUDGET.count += 1;
  return true;
}

async function fetchStaticMapJpeg(
  params: URLSearchParams,
  request: typeof fetch,
  signal: AbortSignal,
): Promise<string | null> {
  if (params.toString().length > 16000) return null;
  const image = await request(
    "https://maps.googleapis.com/maps/api/staticmap?" + params.toString(),
    { signal },
  );
  if (
    !image.ok ||
    image.headers.has("x-staticmap-api-warning") ||
    !image.headers.get("content-type")?.startsWith("image/jpeg")
  ) {
    return null;
  }
  return "data:image/jpeg;base64," + Buffer.from(await image.arrayBuffer()).toString("base64");
}

/**
 * Haiti-only satellite route preview for driver offers.
 * Uses Routes API + Static Maps (hybrid). Never logs URLs that contain the API key.
 *
 * Fallbacks (in order):
 * 1. Full route polyline + markers from Routes
 * 2. Markers-only hybrid map from Routes leg coords (even on partial geocode)
 * 3. Markers-only hybrid map using address strings (no Routes)
 */
export async function satellitePreview(
  job: Stop,
  request: typeof fetch = fetch,
): Promise<SatellitePreview | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (
    !key ||
    !isHaiti(job.country) ||
    !job.pickupAddress?.trim() ||
    !job.deliveryAddress?.trim() ||
    !withinPreviewBudget()
  ) {
    return null;
  }

  const origin = formatSatelliteAddress(job.pickupAddress, job.pickupCity);
  const destination = formatSatelliteAddress(job.deliveryAddress, job.deliveryCity);
  if (!origin || !destination) return null;

  const signal = AbortSignal.timeout(8000);
  try {
    let km: number | null = null;
    let minutes: number | null = null;
    let line: string | null = null;
    let start: { latitude: number; longitude: number } | null =
      job.pickupLat != null && job.pickupLng != null
        ? { latitude: job.pickupLat, longitude: job.pickupLng }
        : null;
    let end: { latitude: number; longitude: number } | null =
      job.deliveryLat != null && job.deliveryLng != null
        ? { latitude: job.deliveryLat, longitude: job.deliveryLng }
        : null;

    try {
      const route = await request("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        signal,
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask":
            "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.startLocation,routes.legs.endLocation,geocodingResults",
        },
        body: JSON.stringify({
          origin: { address: origin },
          destination: { address: destination },
          regionCode: "HT",
          travelMode: "DRIVE",
          polylineQuality: "OVERVIEW",
        }),
      });
      if (route.ok) {
        const data = (await route.json()) as RouteJson;
        const r = data.routes?.[0];
        const seconds = Number.parseFloat(r?.duration ?? "");
        if (r && Number.isFinite(seconds) && Number.isFinite(r.distanceMeters)) {
          km = Math.round(r.distanceMeters / 100) / 10;
          minutes = Math.ceil(seconds / 60);
          line = r.polyline?.encodedPolyline ?? null;
          start =
            r.legs?.[0]?.startLocation?.latLng ??
            start;
          end = r.legs?.[0]?.endLocation?.latLng ?? end;
        }
      }
    } catch {
      // Fall through to address-marker map.
    }

    const params = new URLSearchParams({
      key,
      size: "400x520",
      scale: "2",
      maptype: "hybrid",
      format: "jpg",
    });

    if (line) {
      params.set("path", "color:0x00cb77ff|weight:5|enc:" + line);
    }

    if (start) {
      params.append(
        "markers",
        `color:0x00CB77|size:mid|${start.latitude},${start.longitude}`,
      );
    } else {
      params.append("markers", `color:0x00CB77|size:mid|${origin}`);
    }
    if (end) {
      params.append(
        "markers",
        `color:0xBA2032|size:mid|${end.latitude},${end.longitude}`,
      );
    } else {
      params.append("markers", `color:0xBA2032|size:mid|${destination}`);
    }

    const uri = await fetchStaticMapJpeg(params, request, signal);
    if (!uri) return null;

    return { uri, km, minutes };
  } catch {
    // Never log provider URLs containing keys or private addresses.
    return null;
  }
}
