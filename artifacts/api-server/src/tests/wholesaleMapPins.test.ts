import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  roundMapCoord,
  serializeMapPin,
  serializePublicWarehouse,
} from "../lib/wholesaleWarehouseVerification";

const root = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

function fakeWarehouse(overrides: Record<string, unknown> = {}) {
  return {
    id: 42,
    sellerId: 7,
    name: "Central Distribution",
    country: "Haiti",
    region: null,
    city: "Delmas",
    address: "Secret Street 1",
    postalCode: null,
    placeId: null,
    addressSource: "manual",
    email: null,
    phone: null,
    coverImageUrl: null,
    description: null,
    latitude: 18.5435,
    longitude: -72.3,
    photos: [],
    logoUrl: null,
    warehouseType: "commercial",
    addressVisibility: "public",
    acceptsCustomers: true,
    documents: [],
    verificationStatus: "verified",
    verificationMethod: null,
    verificationReason: null,
    verificationEvidence: {},
    verifiedAt: new Date(),
    verifiedBy: null,
    rejectionReason: null,
    reviewSubmittedAt: null,
    autoApproveAt: null,
    rejectedAt: null,
    rejectedBy: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as any;
}

describe("wholesale map pins", () => {
  it("rounds coords and never exposes street on map pins", () => {
    expect(roundMapCoord(18.54351234, 3)).toBe(18.544);
    const pin = serializeMapPin(fakeWarehouse());
    expect(pin?.latitude).toBe(18.544);
    expect(pin?.longitude).toBe(-72.3);
    expect(pin).not.toHaveProperty("address");
    expect(pin).not.toHaveProperty("documents");
    expect(pin?.approximate).toBeFalsy();
  });

  it("uses approximate city pins for private depots", () => {
    const pin = serializeMapPin(
      fakeWarehouse({ warehouseType: "private", addressVisibility: "private", city: "Delmas" }),
    );
    expect(pin?.approximate).toBe(true);
    expect(pin?.latitude).not.toBe(18.544);
  });

  it("falls back to city centroid when GPS missing", () => {
    const pin = serializeMapPin(
      fakeWarehouse({ latitude: null, longitude: null, city: "Port-au-Prince" }),
    );
    expect(pin).not.toBeNull();
    expect(pin?.approximate).toBe(true);
    expect(typeof pin?.latitude).toBe("number");
    expect(typeof pin?.longitude).toBe("number");
  });

  it("keeps list/detail public serializer GPS-null (privacy contract)", () => {
    const pub = serializePublicWarehouse(fakeWarehouse());
    expect(pub?.latitude).toBeNull();
    expect(pub?.longitude).toBeNull();
  });

  it("exposes dedicated map-pins route before :id", () => {
    const routes = read("routes/wholesale.ts");
    expect(routes).toMatch(/\/wholesale\/warehouses\/map-pins/);
    expect(routes).toMatch(/serializeMapPin/);
    const pinsIdx = routes.indexOf("/wholesale/warehouses/map-pins");
    const idIdx = routes.indexOf('"/wholesale/warehouses/:id"');
    expect(pinsIdx).toBeGreaterThan(-1);
    expect(idIdx).toBeGreaterThan(pinsIdx);
  });

  it("native + web map screens fetch map-pins", () => {
    const mobileMap = readFileSync(
      join(__dirname, "../../../mobile/app/wholesale/map.tsx"),
      "utf8",
    );
    const webMap = readFileSync(
      join(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleMap.tsx"),
      "utf8",
    );
    expect(mobileMap).toMatch(/fetchWarehouseMapPins/);
    expect(webMap).toMatch(/fetchWarehouseMapPins/);
  });
});
