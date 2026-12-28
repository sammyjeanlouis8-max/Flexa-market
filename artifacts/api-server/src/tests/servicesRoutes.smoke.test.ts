import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/** Smoke: services router is mounted and critical paths exist in source. */
describe("services routes smoke", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/services.ts"), "utf8");
  const index = readFileSync(resolve(__dirname, "../routes/index.ts"), "utf8");
  const access = readFileSync(resolve(__dirname, "../lib/servicesAccess.ts"), "utf8");
  const stripeCheckout = readFileSync(resolve(__dirname, "../routes/stripeCheckout.ts"), "utf8");

  it("mounts servicesRouter", () => {
    expect(index).toContain('import servicesRouter from "./services"');
    expect(index).toContain("router.use(servicesRouter)");
  });

  it("enables public launch while keeping auth write gates", () => {
    expect(access).toContain("export const SERVICES_PUBLIC_LAUNCH = true");
    expect(access).toContain("SERVICES_DEFAULT_RADIUS_KM = 16.1");
    expect(access).toContain("canCreateServicesCatalog");
    expect(access).toContain("isServicesBusinessPubliclyVisible");
    expect(routes).toContain("requireServicesAccess");
    expect(routes).toContain("requireServicesAuthAccess");
    expect(routes).toContain("requireOwnedBusiness");
    expect(routes).toContain("publicLaunch: SERVICES_PUBLIC_LAUNCH");
  });

  it("exposes core marketplace endpoints", () => {
    for (const path of [
      '"/services/launch"',
      '"/services/form-schemas"',
      '"/services/categories"',
      '"/services/businesses"',
      '"/services/availability"',
      '"/services/reservations"',
      '"/services/reservations/:id"',
      '"/services/my-notifications"',
      '"/services/bookings"',
      '"/services/my-bookings"',
      '"/services/my-businesses"',
      '"/services/quotes"',
      '"/services/my-quotes"',
      '"/services/center/:businessId/quotes"',
      '"/services/quotes/:id/respond"',
      '"/services/quotes/:id/accept"',
      '"/services/quotes/:id/convert-to-booking"',
      '"/services/quotes/:id/reject"',
      '"/services/my-businesses/:id/licenses"',
      '"/services/my-businesses/:id/identity"',
      '"/services/conversations"',
      '"/services/professionals/:id"',
      '"/services/services/:id"',
      '"/services/center/:businessId/overview"',
      '"/services/admin/overview"',
      '"/services/admin/businesses/:id/decide"',
      '"/services/admin/identity/:id/decide"',
      '"/services/admin/categories"',
      '"/services/admin/countries"',
    ]) {
      expect(routes).toContain(path);
    }
  });

  it("aliases client professional/service fields and inbox label for messaging", () => {
    expect(routes).toContain("SERVICES_INBOX_LABEL");
    expect(routes).toContain("SERVICES_CARD_MESSAGE_TYPE");
    expect(routes).toContain("professionals: extras?.staff");
    expect(routes).toContain("services: extras?.offerings");
    expect(routes).toContain("professionalId: row.staffId");
    expect(routes).toContain("BEAUTY_TYPE_FORBIDDEN");
    expect(routes).toContain("independent_professional");
    expect(routes).toContain("__forbidden_beauty__");
  });

  it("returns soft empty discovery when country is missing", () => {
    expect(routes).toContain('code: "COUNTRY_REQUIRED"');
    expect(routes).toContain("Select a country or city to browse nearby service businesses.");
    expect(routes).not.toContain('res.status(400).json({ error: "Country is required for services discovery" })');
  });

  it("defaults discover radius to ~10 miles and supports radiusMi/postalCode/commune", () => {
    expect(routes).toContain("SERVICES_DEFAULT_RADIUS_KM");
    expect(routes).toContain("radiusMi");
    expect(routes).toContain("postalCode");
    expect(routes).toContain("commune");
    expect(routes).toContain("catalogOnly");
    expect(routes).toContain("eq(servicesBusinessesTable.catalogOnly, false)");
  });

  it("never trusts client prices and snapshots service details", () => {
    expect(routes).toContain("priceMinorSnapshot");
    expect(routes).toContain("serviceNameSnapshot");
    expect(routes).toContain("durationMinutesSnapshot");
    expect(routes).toContain("privateResidentialAddress");
  });

  it("wires Stripe services payment intents in checkout webhooks", () => {
    expect(stripeCheckout).toContain('flexaModule === "services"');
    expect(stripeCheckout).toContain("markServicesBookingPaidFromStripe");
    expect(stripeCheckout).toContain("markServicesBookingPaymentFailed");
  });

  it("validates booking and quote status transitions server-side", () => {
    expect(routes).toContain("canTransitionServicesBooking");
    expect(routes).toContain("canTransitionServicesQuote");
    expect(access).toContain("pending_confirmation");
    expect(access).toContain("cancelled_by_customer");
    expect(access).toContain("cancelled_by_business");
    expect(access).toContain("requested");
    expect(access).toContain("quoted");
    expect(access).toContain("converted_to_booking");
  });

  it("requires a valid service image before publishing/activating", () => {
    expect(routes).toContain("isValidPublicImageUrl");
    expect(routes).toContain("A valid service image is required before publishing");
    expect(routes).toContain("A valid service image is required before activating");
    expect(routes).toContain('"/services/my-businesses/:id/portfolio"');
  });

  it("seeds and discovers local + digital services categories", () => {
    const catalog = readFileSync(
      resolve(__dirname, "../lib/servicesCategoriesCatalog.ts"),
      "utf8",
    );
    for (const slug of [
      "plumbing",
      "electrical",
      "auto-repair",
      "construction",
      "masonry",
      "carpentry",
      "painting",
      "cleaning",
      "appliance-repair",
      "air-conditioning",
      "gardening",
      "moving",
      "welding",
      "computer-repair",
      "phone-repair",
      "handyman",
      "locksmith",
      "roofing",
      "pest-control",
      "other-services",
      "graphic-design",
      "logo-design",
      "website-development",
      "mobile-app-development",
      "video-editing",
      "digital-marketing",
      "social-media-management",
      "translation",
      "voice-over",
      "music-production",
      "writing",
      "virtual-assistant",
      "seo",
      "ai-services",
      "it-support",
    ]) {
      expect(catalog).toContain(`slug: "${slug}"`);
    }
    expect(catalog).toContain('kind: "local"');
    expect(catalog).toContain('kind: "digital"');
    expect(catalog).toContain("paymentPolicyClass");
    expect(catalog).toContain("requiresLicense");
    expect(catalog).toContain("glyph");
    expect(catalog).toContain("/images/services/categories/");
    expect(routes).toContain("SERVICES_PRIMARY_CATEGORIES");
    expect(routes).toContain('domains: ["local", "digital"]');
    expect(routes).toContain("digital_goods_review_required");
    expect(routes).not.toContain("STUDIO_SERVICES");
    expect(routes).not.toContain("BARBER_SERVICES");
    expect(routes).not.toContain("images.unsplash.com");
  });

  it("registers service_domain migration for local vs digital businesses", () => {
    const migrations = readFileSync(resolve(__dirname, "../lib/migrations.ts"), "utf8");
    expect(migrations).toContain('name: "services_businesses.service_domain.v1"');
    expect(migrations).toContain("service_domain");
  });
});

describe("services startup migrations", () => {
  const migrations = readFileSync(resolve(__dirname, "../lib/migrations.ts"), "utf8");

  it("registers services tables before the apply loop", () => {
    const createPos = migrations.indexOf('name: "services_categories.create"');
    const bizPos = migrations.indexOf('name: "services_businesses.create"');
    const bookingPos = migrations.indexOf('name: "services_bookings.create"');
    const quotesPos = migrations.indexOf('name: "services_quotes.create"');
    const licensesPos = migrations.indexOf('name: "services_licenses.create"');
    const loopPos = migrations.indexOf("for (const m of migrations)");
    expect(createPos).toBeGreaterThan(-1);
    expect(bizPos).toBeGreaterThan(-1);
    expect(bookingPos).toBeGreaterThan(-1);
    expect(quotesPos).toBeGreaterThan(-1);
    expect(licensesPos).toBeGreaterThan(-1);
    expect(loopPos).toBeGreaterThan(-1);
    expect(createPos).toBeLessThan(loopPos);
    expect(bizPos).toBeLessThan(loopPos);
    expect(bookingPos).toBeLessThan(loopPos);
    expect(quotesPos).toBeLessThan(loopPos);
  });

  it("seeds HT and US country availability and services_business_id on conversations", () => {
    expect(migrations).toContain("services_country_ht_us_public_launch.v1");
    expect(migrations).toContain("('HT', TRUE, 'approved'");
    expect(migrations).toContain("('US', TRUE, 'approved'");
    expect(migrations).toContain("services_business_id");
    expect(migrations).toContain("conversations_services_business_id_idx");
  });
});

describe("services nav placement", () => {
  it("places Flexa Services below Séduire Beauty in AppDrawer", () => {
    const drawerPath = resolve(__dirname, "../../../mobile/components/shell/AppDrawer.tsx");
    expect(existsSync(drawerPath)).toBe(true);
    const drawer = readFileSync(drawerPath, "utf8");
    const beautyPos = drawer.indexOf("Séduire Beauty");
    const servicesPos = drawer.indexOf("Flexa Services");
    expect(beautyPos).toBeGreaterThan(-1);
    expect(servicesPos).toBeGreaterThan(-1);
    expect(servicesPos).toBeGreaterThan(beautyPos);
    expect(drawer).toContain('href: "/services"');
    expect(drawer).toContain("drawer-flexa-services");
  });

  it("places Flexa Services below Séduire Beauty in PremiumSideMenu", () => {
    const menuPath = resolve(__dirname, "../../../marketplace/src/components/PremiumSideMenu.tsx");
    expect(existsSync(menuPath)).toBe(true);
    const menu = readFileSync(menuPath, "utf8");
    const beautyPos = menu.indexOf("Séduire Beauty");
    const servicesLabelPos = menu.indexOf("Flexa Services");
    // Prefer the dedicated /services marketplace link (not the Flexa TV/Music section heading).
    const servicesHrefPos = menu.indexOf('href: "/services"');
    expect(beautyPos).toBeGreaterThan(-1);
    expect(servicesHrefPos).toBeGreaterThan(-1);
    expect(servicesHrefPos).toBeGreaterThan(beautyPos);
    expect(servicesLabelPos).toBeGreaterThan(-1);
    expect(menu).toContain("drawer-flexa-services");
  });

  it("places Flexa Services in Layout desktop sidebar with immersive shell", () => {
    const layoutPath = resolve(__dirname, "../../../marketplace/src/components/Layout.tsx");
    expect(existsSync(layoutPath)).toBe(true);
    const layout = readFileSync(layoutPath, "utf8");
    expect(layout).toContain("canAccessServices");
    expect(layout).toContain('href: "/services"');
    expect(layout).toContain("flexa-services");
    expect(layout).toContain("services-immersive-shell");
    const beautyKey = layout.indexOf("seduire-beauty");
    const servicesKey = layout.indexOf("flexa-services");
    const categoriesKey = layout.indexOf('key: "search"');
    expect(beautyKey).toBeGreaterThan(-1);
    expect(servicesKey).toBeGreaterThan(beautyKey);
    expect(categoriesKey).toBeGreaterThan(servicesKey);
  });
});
