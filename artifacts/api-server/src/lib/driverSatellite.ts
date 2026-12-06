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

function isHaiti(country: string | null | undefined): boolean {
  return ["haiti", "haïti", "ht"].includes((country ?? "").toLowerCase());
}

function formatAddress(line: string, city: string | null): string {
  return [line.trim(), city, "Haiti"].filter(Boolean).join(", ");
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

/**
 * Haiti-only satellite route preview for driver offers.
 * Uses Routes API + Static Maps (hybrid). Never logs URLs that contain the API key.
 */
export async function satellitePreview(job: Stop, request = fetch) {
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

  const signal = AbortSignal.timeout(6500);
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
        origin: { address: formatAddress(job.pickupAddress, job.pickupCity) },
        destination: { address: formatAddress(job.deliveryAddress, job.deliveryCity) },
        regionCode: "HT",
        travelMode: "DRIVE",
        polylineQuality: "OVERVIEW",
      }),
    });
    if (!route.ok) return null;

    const data = (await route.json()) as RouteJson;
    const r = data.routes?.[0];
    const line = r?.polyline?.encodedPolyline;
    const seconds = Number.parseFloat(r?.duration ?? "");
    if (
      !r ||
      !line ||
      !Number.isFinite(seconds) ||
      !Number.isFinite(r.distanceMeters) ||
      data.geocodingResults?.origin?.partialMatch ||
      data.geocodingResults?.destination?.partialMatch
    ) {
      return null;
    }

    const start =
      r.legs?.[0]?.startLocation?.latLng ??
      (job.pickupLat != null && job.pickupLng != null
        ? { latitude: job.pickupLat, longitude: job.pickupLng }
        : null);
    const end =
      r.legs?.[0]?.endLocation?.latLng ??
      (job.deliveryLat != null && job.deliveryLng != null
        ? { latitude: job.deliveryLat, longitude: job.deliveryLng }
        : null);

    const params = new URLSearchParams({
      key,
      size: "480x600",
      scale: "2",
      maptype: "hybrid",
      format: "jpg",
      path: "color:0x00cb77ff|weight:5|enc:" + line,
    });
    if (start) {
      params.append(
        "markers",
        `color:0x00CB77|size:mid|${start.latitude},${start.longitude}`,
      );
    }
    if (end) {
      params.append(
        "markers",
        `color:0xBA2032|size:mid|${end.latitude},${end.longitude}`,
      );
    }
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

    return {
      uri: "data:image/jpeg;base64," + Buffer.from(await image.arrayBuffer()).toString("base64"),
      km: Math.round(r.distanceMeters / 100) / 10,
      minutes: Math.ceil(seconds / 60),
    };
  } catch {
    // Never log provider URLs containing keys or private addresses.
    return null;
  }
}
