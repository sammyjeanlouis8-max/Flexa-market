import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const __dirname = dirname(fileURLToPath(import.meta.url));
const onboarding = readFileSync(resolve(__dirname, "Onboarding.tsx"), "utf8");
const discover = readFileSync(resolve(__dirname, "Discover.tsx"), "utf8");
const map = readFileSync(resolve(__dirname, "Map.tsx"), "utf8");
const bookingConfirm = readFileSync(resolve(__dirname, "BookingConfirmation.tsx"), "utf8");
const book = readFileSync(resolve(__dirname, "Book.tsx"), "utf8");
const api = readFileSync(resolve(__dirname, "../../lib/beautyApi.ts"), "utf8");

describe("Séduire Beauty web onboarding media + GPS parity", () => {
  it("wires WasabiPhotoField for logo, cover, and gallery uploads", () => {
    assert.match(onboarding, /WasabiPhotoField/);
    assert.match(onboarding, /logoUrl/);
    assert.match(onboarding, /coverUrl/);
    assert.match(onboarding, /galleryUrls/);
  });

  it("captures GPS via useCurrentLocation only (no manual lat/lng fields)", () => {
    assert.match(onboarding, /useCurrentLocation/);
    assert.match(onboarding, /navigator\.geolocation/);
    assert.match(onboarding, /latitude:/);
    assert.match(onboarding, /longitude:/);
    assert.doesNotMatch(onboarding, /orEnterCoords/);
    assert.doesNotMatch(onboarding, /label=\{t\("beauty\.latitude"/);
    assert.doesNotMatch(onboarding, /label=\{t\("beauty\.longitude"/);
    assert.doesNotMatch(onboarding, /GPS: \{draft\.latitude/);
  });

  it("separates business type from delivery mode (no mobile_* types in UI)", () => {
    assert.match(onboarding, /deliveryMode/);
    assert.match(onboarding, /at_business/);
    assert.match(onboarding, /at_customer/);
    assert.doesNotMatch(onboarding, /option value="mobile_beauty"/);
    assert.doesNotMatch(onboarding, /option value="mobile_barber"/);
    assert.doesNotMatch(onboarding, /option value="independent_barber"/);
  });

  it("keeps 6-step localStorage draft without Haiti country default", () => {
    assert.match(onboarding, /seduire_beauty_onboarding_draft/);
    assert.match(onboarding, /TOTAL_STEPS = 6/);
    assert.match(onboarding, /user\?\.country \|\| ""/);
    assert.doesNotMatch(onboarding, /user\?\.country \|\| "Haiti"/);
    assert.match(onboarding, /professionalName/);
  });

  it("validates service price without || 0 coercion and throws invalidPrice", () => {
    assert.match(onboarding, /Number\.isFinite\(price\)/);
    assert.match(onboarding, /invalidPrice/);
    assert.doesNotMatch(onboarding, /Number\(draft\.servicePrice\)\s*\|\|\s*0/);
  });
});

describe("Séduire Beauty payment confirmation contracts", () => {
  it("opens payment UI only for pay=1 and verifies via server", () => {
    assert.match(bookingConfirm, /qs\.get\("pay"\) === "1"/);
    assert.doesNotMatch(bookingConfirm, /qs\.get\("paid"\) === "1"/);
    assert.match(bookingConfirm, /verifyBeautyAppointmentPayment/);
    assert.match(bookingConfirm, /refreshStatus/);
    assert.match(bookingConfirm, /Appointment.*#\{appt\.id\}|appointmentId|#\{appt\.id\}/);
  });

  it("redirects Book onPaid without paid=1 query", () => {
    assert.match(book, /window\.location\.assign\(`\/beauty\/booking\/\$\{doneId\}`\)/);
    assert.doesNotMatch(book, /window\.location\.assign\(`\/beauty\/booking\/\$\{doneId\}\?paid=1`\)/);
  });
});

describe("Séduire Beauty discover/map GPS fallbacks removed", () => {
  it("does not hardcode Haiti or Port-au-Prince coordinates", () => {
    assert.doesNotMatch(discover, /\|\|\s*"Haiti"/);
    assert.doesNotMatch(discover, /18\.5392/);
    assert.doesNotMatch(discover, /-72\.335/);
    assert.doesNotMatch(map, /18\.5392/);
    assert.doesNotMatch(map, /-72\.335/);
    assert.match(discover, /hasMapCoords|hasMapCenter|mapNeedsLocation/);
    assert.match(map, /hasMapCoords|hasMapCenter|mapNeedsLocation/);
  });
});

describe("Séduire Beauty portfolio pagination client", () => {
  it("exposes paginated portfolio helpers", () => {
    assert.match(api, /fetchBeautyPortfolio/);
    assert.match(api, /portfolioPagination/);
    assert.match(api, /verifyBeautyAppointmentPayment/);
    assert.match(api, /hasMore/);
    assert.match(api, /nextOffset/);
  });
});
