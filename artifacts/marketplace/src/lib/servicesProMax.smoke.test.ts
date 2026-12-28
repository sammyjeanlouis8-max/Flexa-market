import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Client wiring smoke for Services Pro Max (pay / quotes / GPS / licenses). */
describe("services pro max client smoke", () => {
  const root = resolve(__dirname, "../../..");
  const marketApi = readFileSync(resolve(__dirname, "./servicesApi.ts"), "utf8");
  const marketSafety = readFileSync(resolve(__dirname, "./servicesSafetyApi.ts"), "utf8");
  const book = readFileSync(resolve(__dirname, "../pages/services/Book.tsx"), "utf8");
  const confirmation = readFileSync(
    resolve(__dirname, "../pages/services/BookingConfirmation.tsx"),
    "utf8",
  );
  const app = readFileSync(resolve(__dirname, "../App.tsx"), "utf8");
  const settings = readFileSync(
    resolve(__dirname, "../pages/services/center/Settings.tsx"),
    "utf8",
  );
  const pins = readFileSync(resolve(__dirname, "../pages/services/BookingPins.tsx"), "utf8");
  const discover = readFileSync(resolve(__dirname, "../pages/services/Discover.tsx"), "utf8");
  const mobileApi = readFileSync(resolve(root, "mobile/lib/servicesApi.ts"), "utf8");
  const mobileBook = readFileSync(resolve(root, "mobile/app/services/book.tsx"), "utf8");
  const mobileQuote = readFileSync(resolve(root, "mobile/app/services/quote.tsx"), "utf8");
  const stripePay = readFileSync(
    resolve(__dirname, "../components/services/ServicesStripePay.tsx"),
    "utf8",
  );

  it("wires Stripe pay helpers and UI on web + mobile", () => {
    expect(marketApi).toContain("export async function payServicesBooking");
    expect(mobileApi).toContain("export async function payServicesBooking");
    expect(book).toContain("ServicesStripePay");
    expect(book).toContain("payServicesBooking");
    expect(confirmation).toContain("?pay=1");
    expect(confirmation).toContain("ServicesStripePay");
    expect(stripePay).toContain("confirmPayment");
    expect(mobileBook).toContain("presentServicesPayment");
    expect(mobileBook).toContain("payServicesBooking");
  });

  it("exposes quote APIs and customer/center routes", () => {
    expect(marketApi).toContain("export async function createServicesQuote");
    expect(marketApi).toContain("export async function fetchMyServicesQuotes");
    expect(marketApi).toContain("export async function respondServicesQuote");
    expect(mobileApi).toContain("export async function createServicesQuote");
    expect(app).toContain('path="/services/my-quotes"');
    expect(app).toContain('path="/services/center/:businessId/quotes"');
    expect(mobileQuote).toContain("description.trim()");
    expect(mobileQuote).toContain("description: notes");
    expect(mobileQuote).not.toContain("message: message.trim()");
  });

  it("shares live GPS + license/payout surfaces", () => {
    expect(marketSafety).toContain("upsertServicesLiveLocation");
    expect(marketSafety).toContain("endServicesLiveLocation");
    expect(pins).toContain("services-live-gps-toggle");
    expect(settings).toContain("createServicesLicense");
    expect(settings).toContain("StripeConnectPanel");
    expect(discover).toContain('qs.get("view") === "map"');
  });
});
