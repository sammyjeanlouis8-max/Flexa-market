import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("wholesale pro max api smoke", () => {
  const root = resolve(__dirname, "..");
  const quotes = readFileSync(resolve(root, "routes/wholesaleQuotes.ts"), "utf8");
  const routes = readFileSync(resolve(root, "routes/wholesale.ts"), "utf8");
  const stripe = readFileSync(resolve(root, "lib/wholesaleStripe.ts"), "utf8");
  const fulfillment = readFileSync(resolve(root, "lib/wholesaleFulfillment.ts"), "utf8");
  const migrations = readFileSync(resolve(root, "lib/migrations.ts"), "utf8");
  const delivery = readFileSync(resolve(root, "routes/delivery.ts"), "utf8");
  const schema = readFileSync(resolve(__dirname, "../../../../lib/db/src/schema/wholesale.ts"), "utf8");
  const drivers = readFileSync(resolve(__dirname, "../../../../lib/db/src/schema/drivers.ts"), "utf8");

  it("declares Pro Max order fields, reviews, reports, delivery link", () => {
    expect(schema).toContain("fulfillmentMode");
    expect(schema).toContain("trackingNumber");
    expect(schema).toContain("wholesaleReviewsTable");
    expect(schema).toContain("wholesaleReportsTable");
    expect(drivers).toContain("wholesaleOrderId");
    expect(migrations).toContain("wholesale_orders.fulfillment.v1");
    expect(migrations).toContain("wholesale_reviews.create.v1");
    expect(migrations).toContain("deliveries.wholesale_order_id.v1");
    expect(migrations).toContain("ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS wholesale_order_id");
  });

  it("exposes ship / confirm / review / earnings rewrite + Haiti Livrezon", () => {
    expect(fulfillment).toContain("isWholesaleHaitiCountry");
    expect(fulfillment).toContain("resolveWholesaleFulfillmentMode");
    expect(fulfillment).toContain("ensureWholesaleLivrezonDelivery");
    expect(stripe).toContain("afterWholesalePaymentFulfillment");
    expect(stripe).toContain("resolveWholesaleFulfillmentFromQuotation");
    expect(quotes).toContain('"/wholesale/orders/:id/ship"');
    expect(quotes).toContain('"/wholesale/orders/:id/confirm-delivered"');
    expect(quotes).toContain('"/wholesale/orders/:id/review"');
    expect(quotes).toContain('"/wholesale/seller/reviews"');
    expect(quotes).toContain("carrier and trackingNumber are required");
    expect(routes).toContain("paidAt");
    expect(routes).toContain("getWholesaleSellerSettlementStatus(userId)");
    expect(routes).toContain("payoutsClaimed: settlement.payoutsClaimed");
    expect(stripe).toContain("payoutsClaimed: connectReady");
    expect(stripe).toContain("transfer_data");
    expect(stripe).toContain("application_fee_amount");
    expect(fulfillment).toContain("snapshotModuleLivrezonFees");
    expect(routes).toContain("wholesaleDisputesTable");
    expect(delivery).toContain("wholesaleOrderId");
    expect(delivery).toContain("isNotNull(deliveriesTable.wholesaleOrderId)");
  });
});
