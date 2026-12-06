import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("autoparts pro max api smoke", () => {
  const root = resolve(__dirname, "..");
  const routes = readFileSync(resolve(root, "routes/autoparts.ts"), "utf8");
  const stripe = readFileSync(resolve(root, "lib/autopartsStripe.ts"), "utf8");
  const webhook = readFileSync(resolve(root, "routes/stripeCheckout.ts"), "utf8");
  const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
  const schema = readFileSync(resolve(__dirname, "../../../../lib/db/src/schema/autoparts.ts"), "utf8");
  const drivers = readFileSync(resolve(__dirname, "../../../../lib/db/src/schema/drivers.ts"), "utf8");

  it("declares Pro Max tables and delivery link", () => {
    expect(schema).toContain("autopartsOrdersTable");
    expect(schema).toContain("autopartsFavoritesTable");
    expect(schema).toContain("autopartsReviewsTable");
    expect(schema).toContain("autopartsReportsTable");
    expect(drivers).toContain("autopartsOrderId");
    expect(migrations).toContain("autoparts_orders.create.v1");
    expect(migrations).toContain("deliveries.autoparts_order_id.v1");
    expect(migrations).toContain("ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS autoparts_order_id");
  });

  it("exposes order/pay/review/admin routes and stripe webhook", () => {
    expect(routes).toContain('"/autoparts/orders"');
    expect(routes).toContain('"/autoparts/orders/:id/pay"');
    expect(routes).toContain('"/autoparts/orders/:id/verify-payment"');
    expect(routes).toContain('"/autoparts/orders/:id/ship"');
    expect(routes).toContain('"/autoparts/part-offers/:id/accept"');
    expect(routes).toContain('"/autoparts/favorites"');
    expect(routes).toContain('"/autoparts/admin/reports"');
    expect(routes).toContain('"/autoparts/admin/audit"');
    expect(stripe).toContain('flexaModule: "autoparts"');
    expect(stripe).toContain("ensureAutopartsLivrezonDelivery");
    expect(stripe).toContain("snapshotModuleLivrezonFees");
    expect(webhook).toContain('flexaModule === "autoparts"');
    expect(webhook).toContain("markAutopartsOrderPaidFromStripe");
    expect(webhook).toContain("markAutopartsOrderPaymentFailed");
  });

  it("exposes NHTSA VIN decode route and garage vin column", () => {
    expect(routes).toContain('"/autoparts/vehicles/vin/:vin"');
    expect(routes).toContain('"/autoparts/vehicles/decode-vin"');
    expect(routes).toContain("decodeVin");
    expect(schema).toContain("vin: text(\"vin\")");
    expect(migrations).toContain("autoparts_garage_vehicles.vin.v1");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS vin TEXT");
  });
});
