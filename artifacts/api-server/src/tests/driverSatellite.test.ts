import { describe, expect, it, beforeEach } from "vitest";
import { formatSatelliteAddress, satellitePreview } from "../lib/driverSatellite";

const job = {
  pickupAddress: "Place Saint-Pierre",
  pickupCity: "Pétion-Ville",
  deliveryAddress: "Delmas 75",
  deliveryCity: "Delmas",
  country: "Haiti",
};

beforeEach(() => {
  process.env.GOOGLE_MAPS_API_KEY = "test-only";
});

describe("driverSatellite", () => {
  it("formatSatelliteAddress avoids duplicating city/country", () => {
    expect(formatSatelliteAddress("12 Rue Capois, Port-au-Prince, Ouest", "Port-au-Prince")).toBe(
      "12 Rue Capois, Port-au-Prince, Ouest, Haiti",
    );
    expect(formatSatelliteAddress("Delmas 75, Delmas, Haiti", "Delmas")).toBe(
      "Delmas 75, Delmas, Haiti",
    );
    expect(formatSatelliteAddress("Place Saint-Pierre", "Pétion-Ville")).toBe(
      "Place Saint-Pierre, Pétion-Ville, Haiti",
    );
  });

  it("route uses both addresses and renders a hybrid map without exposing the key", async () => {
    const calls: Array<[string | URL | Request, RequestInit | undefined]> = [];
    const preview = await satellitePreview(job, (async (url, init) => {
      calls.push([url as any, init]);
      if (calls.length === 1) {
        return Response.json({
          routes: [
            {
              duration: "601s",
              distanceMeters: 4210,
              polyline: { encodedPolyline: "a+b&c" },
              legs: [
                {
                  startLocation: { latLng: { latitude: 18.51, longitude: -72.28 } },
                  endLocation: { latLng: { latitude: 18.55, longitude: -72.3 } },
                },
              ],
            },
          ],
        });
      }
      return new Response("image", { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch);

    const body = JSON.parse(String(calls[0][1]?.body));
    expect(body.origin.address).toBe("Place Saint-Pierre, Pétion-Ville, Haiti");
    expect(body.destination.address).toBe("Delmas 75, Delmas, Haiti");
    const params = new URL(String(calls[1][0])).searchParams;
    expect(params.get("maptype")).toBe("hybrid");
    expect(params.get("path")?.endsWith("enc:a+b&c")).toBe(true);
    const markers = params.getAll("markers");
    expect(markers.some((m) => m.includes("18.51"))).toBe(true);
    expect(markers.some((m) => m.includes("18.55"))).toBe(true);
    expect(preview).toEqual({
      uri: "data:image/jpeg;base64,aW1hZ2U=",
      km: 4.2,
      minutes: 11,
    });
  });

  it("partial geocode still returns a hybrid map", async () => {
    const preview = await satellitePreview(job, (async (url) => {
      if (String(url).includes("computeRoutes")) {
        return Response.json({
          geocodingResults: { origin: { partialMatch: true }, destination: { partialMatch: true } },
          routes: [
            {
              duration: "600s",
              distanceMeters: 4010,
              polyline: { encodedPolyline: "abc" },
              legs: [
                {
                  startLocation: { latLng: { latitude: 18.54, longitude: -72.33 } },
                  endLocation: { latLng: { latitude: 18.55, longitude: -72.34 } },
                },
              ],
            },
          ],
        });
      }
      return new Response("image", { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch);
    expect(preview?.uri?.startsWith("data:image/jpeg;base64,")).toBe(true);
    expect(preview?.km).toBe(4);
    expect(preview?.minutes).toBe(10);
  });

  it("routes failure falls back to address markers map", async () => {
    const calls: string[] = [];
    const preview = await satellitePreview(job, (async (url) => {
      calls.push(String(url));
      if (String(url).includes("computeRoutes")) {
        return new Response(null, { status: 403 });
      }
      return new Response("image", { headers: { "content-type": "image/jpeg" } });
    }) as typeof fetch);
    expect(preview?.uri).toBeTruthy();
    expect(preview?.km).toBeNull();
    expect(preview?.minutes).toBeNull();
    const staticUrl = calls.find((u) => u.includes("staticmap"));
    expect(staticUrl).toBeTruthy();
    const params = new URL(staticUrl!).searchParams;
    const markers = params.getAll("markers");
    expect(markers).toHaveLength(2);
    expect(markers.some((m) => m.includes("Place Saint-Pierre"))).toBe(true);
    expect(markers.some((m) => m.includes("Delmas 75"))).toBe(true);
  });

  it("missing address or wrong country makes no provider request", async () => {
    let calls = 0;
    for (const patch of [{ pickupAddress: "" }, { deliveryAddress: null }, { country: "US" }]) {
      expect(await satellitePreview({ ...job, ...patch }, (() => ++calls) as any)).toBeNull();
    }
    expect(calls).toBe(0);
  });

  it("provider offline / missing credentials yield no invented route", async () => {
    expect(
      await satellitePreview(job, (async () => {
        throw Error("offline");
      }) as typeof fetch),
    ).toBeNull();
    delete process.env.GOOGLE_MAPS_API_KEY;
    expect(
      await satellitePreview(job, (() => {
        throw Error("unexpected");
      }) as any),
    ).toBeNull();
  });
});
