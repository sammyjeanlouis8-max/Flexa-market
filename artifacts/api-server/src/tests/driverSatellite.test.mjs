import test from "node:test";
import assert from "node:assert/strict";
import { satellitePreview } from "../lib/driverSatellite.ts";

const job = {
  pickupAddress: "Place Saint-Pierre",
  pickupCity: "Pétion-Ville",
  deliveryAddress: "Delmas 75",
  deliveryCity: "Delmas",
  country: "Haiti",
};
process.env.GOOGLE_MAPS_API_KEY = "test-only";

test("route uses both addresses and renders a hybrid map without exposing the key", async () => {
  const calls = [];
  const preview = await satellitePreview(job, async (url, init) => {
    calls.push([url, init]);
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
  });
  const body = JSON.parse(calls[0][1].body);
  assert.equal(body.origin.address, "Place Saint-Pierre, Pétion-Ville, Haiti");
  assert.equal(body.destination.address, "Delmas 75, Delmas, Haiti");
  const params = new URL(calls[1][0]).searchParams;
  assert.equal(params.get("maptype"), "hybrid");
  assert.ok(params.get("path").endsWith("enc:a+b&c"));
  const markers = params.getAll("markers");
  assert.ok(markers.some((m) => m.includes("18.51")));
  assert.ok(markers.some((m) => m.includes("18.55")));
  assert.deepEqual(preview, {
    uri: "data:image/jpeg;base64,aW1hZ2U=",
    km: 4.2,
    minutes: 11,
  });
});

test("missing address or wrong country makes no provider request", async () => {
  let calls = 0;
  for (const patch of [{ pickupAddress: "" }, { deliveryAddress: null }, { country: "US" }]) {
    assert.equal(await satellitePreview({ ...job, ...patch }, () => ++calls), null);
  }
  assert.equal(calls, 0);
});

test("provider errors, uncertain matches and missing credentials yield no invented route", async () => {
  assert.equal(
    await satellitePreview(job, async () => new Response(null, { status: 403 })),
    null,
  );
  assert.equal(
    await satellitePreview(job, async () => {
      throw Error("offline");
    }),
    null,
  );
  assert.equal(
    await satellitePreview(job, async () =>
      Response.json({
        geocodingResults: { origin: { partialMatch: true } },
        routes: [
          {
            duration: "600s",
            distanceMeters: 4010,
            polyline: { encodedPolyline: "abc" },
          },
        ],
      }),
    ),
    null,
  );
  delete process.env.GOOGLE_MAPS_API_KEY;
  assert.equal(
    await satellitePreview(job, () => {
      throw Error("unexpected");
    }),
    null,
  );
});
