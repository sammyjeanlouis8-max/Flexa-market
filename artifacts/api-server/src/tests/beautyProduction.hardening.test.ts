import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  parseCurrencyCode,
  parsePriceMinor,
  toMinorUnits,
} from "../lib/beautyMoney";
import { overlaps } from "../lib/beautySchedule";
import { beautyBlockingStatuses } from "../lib/beautyBookingLock";

describe("beauty money validation", () => {
  it("rejects non-finite and negative prices instead of coercing to zero", () => {
    expect(() => parsePriceMinor(Number.NaN)).toThrow(/INVALID_PRICE/);
    expect(() => parsePriceMinor(Number.POSITIVE_INFINITY)).toThrow(/INVALID_PRICE/);
    expect(() => parsePriceMinor(-1)).toThrow(/INVALID_PRICE/);
    expect(() => parsePriceMinor(undefined)).toThrow(/INVALID_PRICE/);
    expect(() => toMinorUnits(Number.NaN)).toThrow(/INVALID_PRICE/);
    expect(() => toMinorUnits(-5)).toThrow(/INVALID_PRICE/);
  });

  it("accepts zero and positive integer minor units", () => {
    expect(parsePriceMinor(0)).toBe(0);
    expect(parsePriceMinor(1500)).toBe(1500);
    expect(parsePriceMinor("2500")).toBe(2500);
    expect(toMinorUnits(12.5, "USD")).toBe(1250);
  });

  it("validates currency codes", () => {
    expect(parseCurrencyCode("usd")).toBe("USD");
    expect(parseCurrencyCode("HTG")).toBe("HTG");
    expect(() => parseCurrencyCode("XXX")).toThrow(/INVALID_CURRENCY/);
    expect(() => parseCurrencyCode("US")).toThrow(/INVALID_CURRENCY/);
  });
});

describe("beauty concurrency primitives", () => {
  it("detects overlapping appointment intervals", () => {
    const a0 = new Date("2026-06-01T15:00:00.000Z");
    const a1 = new Date("2026-06-01T16:00:00.000Z");
    const b0 = new Date("2026-06-01T15:30:00.000Z");
    const b1 = new Date("2026-06-01T16:30:00.000Z");
    const c0 = new Date("2026-06-01T16:00:00.000Z");
    const c1 = new Date("2026-06-01T17:00:00.000Z");
    expect(overlaps(a0, a1, b0, b1)).toBe(true);
    expect(overlaps(a0, a1, c0, c1)).toBe(false);
  });

  it("keeps blocking statuses that hold calendar capacity", () => {
    const blocking = beautyBlockingStatuses();
    expect(blocking).toContain("pending_confirmation");
    expect(blocking).toContain("confirmed");
    expect(blocking).toContain("in_progress");
    expect(blocking).not.toContain("expired");
    expect(blocking).not.toContain("cancelled_by_customer");
  });
});

describe("beauty production source contracts", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/beauty.ts"), "utf8");
  const migrations = readFileSync(resolve(__dirname, "../lib/migrations.ts"), "utf8");
  const stripePay = readFileSync(
    resolve(__dirname, "../../../mobile/lib/beautyStripePay.ts"),
    "utf8",
  );
  const webConfirm = readFileSync(
    resolve(__dirname, "../../../marketplace/src/pages/beauty/BookingConfirmation.tsx"),
    "utf8",
  );
  const webOnboarding = readFileSync(
    resolve(__dirname, "../../../marketplace/src/pages/beauty/Onboarding.tsx"),
    "utf8",
  );
  const nativeOnboarding = readFileSync(
    resolve(__dirname, "../../../mobile/app/beauty/onboarding.tsx"),
    "utf8",
  );
  const packageJson = readFileSync(
    resolve(__dirname, "../../../mobile/package.json"),
    "utf8",
  );
  const appJson = readFileSync(
    resolve(__dirname, "../../../mobile/app.json"),
    "utf8",
  );

  it("paginates public portfolio instead of hard-limiting to 100", () => {
    expect(routes).toContain('"/beauty/businesses/:id/portfolio"');
    expect(routes).toContain("hasMore");
    expect(routes).toContain("nextOffset");
    expect(routes).not.toMatch(
      /beautyPortfolioItemsTable\.status,\s*"published"[\s\S]{0,120}\.limit\(100\)/,
    );
  });

  it("uses advisory locks and exclusion migration for double-booking protection", () => {
    expect(routes).toContain("acquireBeautySlotLock");
    expect(routes).toContain("expireAbandonedBeautyAppointments");
    expect(routes).toContain("SLOT_TAKEN");
    expect(migrations).toContain("beauty_appointments.no_overlap_exclusion.v1");
    expect(migrations).toContain("beauty_appointments_pro_no_overlap");
    expect(migrations).toContain("btree_gist");
  });

  it("exposes authoritative payment verification and never trusts paid=1", () => {
    expect(routes).toContain('"/beauty/appointments/:id/verify-payment"');
    expect(routes).toContain("reconcileBeautyAppointmentPayment");
    expect(webConfirm).toContain("verifyBeautyAppointmentPayment");
    expect(webConfirm).toContain('qs.get("pay") === "1"');
    expect(webConfirm).not.toContain('qs.get("paid") === "1"');
  });

  it("treats hosted browser dismissal as pending verification, not paid", () => {
    expect(stripePay).toContain("pending_verification");
    expect(stripePay).toContain("Browser closed");
    expect(stripePay).not.toMatch(/result\.type === "dismiss"[\s\S]{0,80}status: "completed"/);
    expect(stripePay).toContain("?pay=1");
  });

  it("adds logo/cover/GPS to web onboarding and removes Haiti defaults from native", () => {
    expect(webOnboarding).toContain("WasabiPhotoField");
    expect(webOnboarding).toContain("useCurrentLocation");
    expect(webOnboarding).toContain("latitude");
    expect(webOnboarding).toContain("logoUrl");
    expect(webOnboarding).toContain("coverUrl");
    expect(nativeOnboarding).toContain("expo-location");
    expect(nativeOnboarding).toContain("AsyncStorage");
    expect(nativeOnboarding).not.toContain('user?.country || "Haiti"');
  });

  it("installs and configures the native Stripe PaymentSheet SDK", () => {
    expect(packageJson).toContain('"@stripe/stripe-react-native"');
    expect(appJson).toContain("@stripe/stripe-react-native");
    expect(appJson).toContain("enableGooglePay");
  });

  it("rejects invalid service prices in the API route", () => {
    expect(routes).toContain("parsePriceMinor");
    expect(routes).toContain("parseCurrencyCode");
    expect(routes).toContain("INVALID_PRICE");
    expect(routes).not.toMatch(
      /const priceMinor = Math\.max\(0, Math\.floor\(Number\(body\.priceMinor\)\)\)/,
    );
  });

  it("writes soft-holds, redacts private GPS, and locks Stripe mark-paid", () => {
    const stripeLib = readFileSync(resolve(__dirname, "../lib/beautyStripe.ts"), "utf8");
    const nativeHub = readFileSync(
      resolve(__dirname, "../../../mobile/app/beauty/index.tsx"),
      "utf8",
    );
    const nativeMy = readFileSync(
      resolve(__dirname, "../../../mobile/app/beauty/my-appointments.tsx"),
      "utf8",
    );
    const webMy = readFileSync(
      resolve(__dirname, "../../../marketplace/src/pages/beauty/MyAppointments.tsx"),
      "utf8",
    );
    expect(routes).toContain("beautyAppointmentReservationsTable");
    expect(routes).toContain("Soft-hold mirrors the appointment reservation window");
    expect(routes).toContain("latitude: allowPublicAddress ? row.latitude : null");
    expect(routes).toContain("longitude: allowPublicAddress ? row.longitude : null");
    expect(stripeLib).toContain("FOR UPDATE");
    expect(stripeLib).toContain("Conditional update lost the race");
    expect(nativeHub).not.toContain('user?.country || "HT"');
    expect(nativeMy).toContain("verifyBeautyAppointmentPayment");
    expect(nativeMy).toContain("presentBeautyPayment");
    expect(webMy).toContain("?pay=1");
  });
});
