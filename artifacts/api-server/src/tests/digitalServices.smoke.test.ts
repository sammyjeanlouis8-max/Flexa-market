import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import {
  DIGITAL_SERVICES_CHECKOUT_ENABLED,
  DIGITAL_ORDER_TRANSITIONS,
  canTransitionDigitalOrder,
  canActorTransitionDigitalOrder,
  assertDigitalCheckoutEnabled,
  DIGITAL_SERVICE_CATEGORY_SEEDS,
} from "../lib/digitalServicesAccess";

const root = resolve(__dirname, "..");

describe("digital services state machine", () => {
  it("keeps checkout disabled for Phase 10 compliance", () => {
    expect(DIGITAL_SERVICES_CHECKOUT_ENABLED).toBe(false);
    const gate = assertDigitalCheckoutEnabled();
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.code).toBe("DIGITAL_CHECKOUT_DISABLED");
    }
  });

  it("allows the happy-path order lifecycle", () => {
    const path = [
      ["awaiting_payment", "awaiting_requirements"],
      ["awaiting_requirements", "confirmed"],
      ["confirmed", "in_progress"],
      ["in_progress", "delivered"],
      ["delivered", "completed"],
    ] as const;

    for (const [from, to] of path) {
      expect(canTransitionDigitalOrder(from, to)).toBe(true);
    }
  });

  it("supports revision loop and dispute outcomes", () => {
    expect(canTransitionDigitalOrder("delivered", "revision_requested")).toBe(true);
    expect(canTransitionDigitalOrder("revision_requested", "in_progress")).toBe(true);
    expect(canTransitionDigitalOrder("in_progress", "delivered")).toBe(true);
    expect(canTransitionDigitalOrder("disputed", "refunded")).toBe(true);
    expect(canTransitionDigitalOrder("disputed", "completed")).toBe(true);
  });

  it("rejects illegal transitions", () => {
    expect(canTransitionDigitalOrder("awaiting_payment", "completed")).toBe(false);
    expect(canTransitionDigitalOrder("completed", "in_progress")).toBe(false);
    expect(canTransitionDigitalOrder("cancelled", "confirmed")).toBe(false);
    expect(canTransitionDigitalOrder("refunded", "awaiting_payment")).toBe(false);
    expect(canTransitionDigitalOrder("delivered", "awaiting_payment")).toBe(false);
  });

  it("enforces actor roles on transitions", () => {
    expect(canActorTransitionDigitalOrder("delivered", "completed", "buyer")).toBe(true);
    expect(canActorTransitionDigitalOrder("delivered", "completed", "seller")).toBe(false);
    expect(canActorTransitionDigitalOrder("in_progress", "delivered", "seller")).toBe(true);
    expect(canActorTransitionDigitalOrder("in_progress", "delivered", "buyer")).toBe(false);
    expect(canActorTransitionDigitalOrder("awaiting_payment", "awaiting_requirements", "buyer")).toBe(false);
    expect(canActorTransitionDigitalOrder("awaiting_payment", "awaiting_requirements", "system")).toBe(true);
    expect(canActorTransitionDigitalOrder("disputed", "refunded", "admin")).toBe(true);
  });

  it("covers every status key in the transition map", () => {
    const statuses = [
      "awaiting_payment",
      "awaiting_requirements",
      "confirmed",
      "in_progress",
      "delivered",
      "revision_requested",
      "completed",
      "cancelled",
      "disputed",
      "refunded",
    ];
    for (const status of statuses) {
      expect(DIGITAL_ORDER_TRANSITIONS).toHaveProperty(status);
    }
  });

  it("seeds the twelve digital categories", () => {
    const slugs = DIGITAL_SERVICE_CATEGORY_SEEDS.map((c) => c.slug);
    for (const slug of [
      "graphics-design",
      "programming-tech",
      "digital-marketing",
      "video-animation",
      "music-audio",
      "writing-translation",
      "ai-services",
      "business-services",
      "virtual-assistance",
      "website-development",
      "mobile-app-development",
      "social-media-management",
    ]) {
      expect(slugs).toContain(slug);
    }
    expect(DIGITAL_SERVICE_CATEGORY_SEEDS).toHaveLength(12);
  });
});

describe("digital services foundation wiring", () => {
  const routes = readFileSync(resolve(root, "routes/digital-services.ts"), "utf8");
  const index = readFileSync(resolve(root, "routes/index.ts"), "utf8");
  const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
  const schema = resolve(__dirname, "../../../../lib/db/src/schema/digitalServices.ts");
  const schemaIndex = readFileSync(
    resolve(__dirname, "../../../../lib/db/src/schema/index.ts"),
    "utf8",
  );
  const marketplaceAccess = resolve(
    __dirname,
    "../../../marketplace/src/lib/digitalServicesAccess.ts",
  );
  const mobileAccess = resolve(__dirname, "../../../mobile/lib/digitalServicesAccess.ts");

  it("exports schema and mounts the router", () => {
    expect(existsSync(schema)).toBe(true);
    expect(schemaIndex).toContain('export * from "./digitalServices"');
    expect(index).toContain('import digitalServicesRouter from "./digital-services"');
    expect(index).toContain("router.use(digitalServicesRouter)");
  });

  it("keeps checkout flags off across api / marketplace / mobile", () => {
    expect(existsSync(marketplaceAccess)).toBe(true);
    expect(existsSync(mobileAccess)).toBe(true);
    expect(readFileSync(marketplaceAccess, "utf8")).toContain(
      "DIGITAL_SERVICES_CHECKOUT_ENABLED = false",
    );
    expect(readFileSync(mobileAccess, "utf8")).toContain(
      "DIGITAL_SERVICES_CHECKOUT_ENABLED = false",
    );
    expect(routes).toContain("DIGITAL_CHECKOUT_DISABLED");
    expect(routes).toContain("assertDigitalCheckoutEnabled");
    expect(routes).toContain("shippingAddressRequired: false");
  });

  it("exposes core digital endpoints", () => {
    for (const path of [
      '"/digital-services/launch"',
      '"/digital-services/categories"',
      '"/digital-services/listings"',
      '"/digital-services/listings/:id"',
      '"/digital-services/freelancer/register"',
      '"/digital-services/freelancer/me"',
      '"/digital-services/listings"',
      '"/digital-services/listings/:id/packages"',
      '"/digital-services/orders"',
      '"/digital-services/orders/:id/transition"',
      '"/digital-services/orders/mine"',
      '"/digital-services/admin/overview"',
    ]) {
      expect(routes).toContain(path);
    }
    expect(routes).toContain("canTransitionDigitalOrder");
    expect(routes).toContain("canActorTransitionDigitalOrder");
    expect(routes).toContain("requireOwnedListing");
    expect(routes).toContain("idempotencyKey");
  });

  it("admin overview aggregates orders, identity, refunds, and AI costs", () => {
    expect(routes).toContain('"/digital-services/admin/overview"');
    expect(routes).toContain("requireAdmin");
    expect(routes).toContain("pendingDeliveries");
    expect(routes).toContain("pendingReview");
    expect(routes).toContain("estimatedCostUsd");
    expect(routes).toContain("aiScanEventsTable");
    expect(routes).toContain("commissions");
    expect(routes).toContain("logAdminAction");
    expect(routes).toContain("digital_order_");
  });

  it("registers non-destructive CREATE TABLE migrations before the apply loop", () => {
    const names = [
      "digital_service_categories.create",
      "digital_freelancer_profiles.create",
      "digital_service_listings.create",
      "digital_service_packages.create",
      "digital_orders.create",
      "digital_order_events.create",
      "digital_order_reviews.create",
      "digital_disputes.create",
      "digital_service_categories.seed.v1",
    ];
    const loopPos = migrations.indexOf("for (const m of migrations)");
    expect(loopPos).toBeGreaterThan(-1);
    for (const name of names) {
      const pos = migrations.indexOf(`name: "${name}"`);
      expect(pos).toBeGreaterThan(-1);
      expect(pos).toBeLessThan(loopPos);
    }
    expect(migrations).toContain("CREATE TABLE IF NOT EXISTS digital_orders");
    expect(migrations).toContain("graphics-design");
    expect(migrations).toContain("social-media-management");
  });
});
