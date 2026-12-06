import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("autoparts fitment write API (AP-FIT-API / AP-FIT-WRITE)", () => {
  const routes = readFileSync(resolve(__dirname, "../routes/autoparts.ts"), "utf8");
  const mobileApi = readFileSync(
    resolve(__dirname, "../../../mobile/lib/autopartsApi.ts"),
    "utf8",
  );
  const addProduct = readFileSync(
    resolve(__dirname, "../../../mobile/app/autoparts/add-product.tsx"),
    "utf8",
  );

  it("exposes vehicles aggregate + seller CRUD endpoints", () => {
    expect(routes).toContain('"/autoparts/fitment/vehicles"');
    expect(routes).toContain('"/autoparts/listings/me/:id/fitment"');
    expect(routes).toContain('"/autoparts/fitment/:id"');
    expect(routes).toContain("requireListingCatalogOwnedByUser");
  });

  it("rejects AI-generated fitment as confirmed compatibility", () => {
    expect(routes).toContain("FITMENT_AI_NOT_ALLOWED");
    expect(routes).toContain("AI-generated fitment cannot be saved");
    expect(routes).toContain("seller_confirmed");
  });

  it("wires mobile create helper and add-product form fields", () => {
    expect(mobileApi).toContain("createAutopartsListingFitment");
    expect(mobileApi).toContain("/autoparts/listings/me/${listingId}/fitment");
    expect(addProduct).toContain("createAutopartsListingFitment");
    expect(addProduct).toContain("vehicleMake");
    expect(addProduct).toContain("vehicleModel");
  });
});
