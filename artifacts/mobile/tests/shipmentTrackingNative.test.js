/**
 * Contract tests for professional public shipment tracking (native).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("native professional shipment tracking", () => {
  it("ships shared model + hook + NativeShipmentTracking", () => {
    assert.equal(existsSync(join(root, "lib/shipmentTrackingModel.ts")), true);
    assert.equal(existsSync(join(root, "lib/useShipmentTracking.ts")), true);
    assert.equal(existsSync(join(root, "components/tracking/NativeShipmentTracking.tsx")), true);
  });

  it("track screens use the professional component and public API", () => {
    const track = read("app/track.tsx");
    const detail = read("app/track/[trackingNumber].tsx");
    assert.match(track, /NativeShipmentTracking/);
    assert.match(track, /\/track\/\$\{encodeURIComponent/);
    assert.match(detail, /NativeShipmentTracking/);
    assert.match(detail, /initialNumber/);
    assert.doesNotMatch(track, /SafeWebView|WebView/);
  });

  it("delivery-tracking empty id shows AppHeader empty state", () => {
    const src = read("app/delivery-tracking.tsx");
    assert.match(src, /parseDeliveryId/);
    assert.match(src, /AppHeader/);
    assert.match(src, /Live GPS tracking is not available yet/);
    assert.match(src, /delivery-tracking-open-track/);
    assert.match(src, /params\.id \?\? params\.deliveryId/);
  });

  it("orders navigate with delivery id or FM tracking number", () => {
    const src = read("app/orders/[id].tsx");
    assert.match(src, /pathname: "\/delivery-tracking"/);
    assert.match(src, /params: \{ id: deliveryId \}/);
    assert.match(src, /pathname: "\/track\/\[trackingNumber\]"/);
  });

  it("shared model exports validation and adapter helpers", () => {
    const src = read("lib/shipmentTrackingModel.ts");
    assert.match(src, /export type TrackingStatus/);
    assert.match(src, /export function validTrackingNumber/);
    assert.match(src, /export function adaptPublicDeliveryToShipment/);
    assert.match(src, /export function parseDeliveryId/);
    assert.match(src, /TRACKING_STEPS/);
  });
});
