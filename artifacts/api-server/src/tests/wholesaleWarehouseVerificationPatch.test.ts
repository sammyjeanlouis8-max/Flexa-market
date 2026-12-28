import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canDisplayWholesaleProduct,
  currenciesForWarehouseCountry,
  decideWarehouseCreateStatus,
  emptyEvidence,
  evaluateWarehouse,
  isCurrencyAllowedForCountry,
  isWarehouseVerifiedForPublish,
  normalizeWarehouseStatus,
  parseAddressVisibility,
  parseWarehouseType,
  serializePublicWarehouse,
  validateWholesalePublicationGate,
} from "../lib/wholesaleWarehouseVerification";

const root = resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

describe("wholesale warehouse hybrid verification engine", () => {
  it("07 eligible warehouse can auto-verify when automation available", () => {
    const r = evaluateWarehouse(
      emptyEvidence({
        identityVerified: true,
        addressValidated: true,
        warehouseEvidenceVerified: true,
        ownershipOrUsageVerified: true,
        stockEvidenceVerified: true,
        automatedChecksAvailable: true,
      }),
    );
    expect(r).toEqual({ status: "verified", method: "automatic", reason: "ALL_CHECKS_PASSED" });
  });

  it("08 suspicious warehouse enters manual review", () => {
    const fraud = evaluateWarehouse(emptyEvidence({ identityVerified: true, fraudDetected: true }));
    expect(fraud.status).toBe("manual_review");
    expect(fraud.reason).toBe("RISK_DETECTED");
    const dup = evaluateWarehouse(emptyEvidence({ identityVerified: true, duplicateConflict: true }));
    expect(dup.status).toBe("manual_review");
  });

  it("09 missing identity blocks approval with needs_information", () => {
    const r = evaluateWarehouse(emptyEvidence({ identityVerified: false, automatedChecksAvailable: true }));
    expect(r.status).toBe("needs_information");
    expect(r.reason).toBe("IDENTITY_REQUIRED");
  });

  it("28 automation unavailable forces manual review (no simulated success)", () => {
    const r = evaluateWarehouse(
      emptyEvidence({
        identityVerified: true,
        addressValidated: true,
        warehouseEvidenceVerified: true,
        ownershipOrUsageVerified: true,
        stockEvidenceVerified: true,
        automatedChecksAvailable: false,
      }),
    );
    expect(r.status).toBe("manual_review");
    expect(r.reason).toBe("AUTOMATION_UNAVAILABLE");
  });

  it("13/14 private vs public commercial address serialization", () => {
    const base = {
      id: 1,
      sellerId: 9,
      name: "Depot",
      country: "Haiti",
      region: "Ouest",
      city: "PAP",
      address: "Secret Street 1",
      postalCode: "HT1",
      latitude: 18.5,
      longitude: -72.3,
      photos: ["https://cdn.example/a.jpg"],
      logoUrl: null,
      warehouseType: "commercial",
      addressVisibility: "public",
      acceptsCustomers: true,
      documents: ["https://cdn.example/doc.jpg"],
      verificationStatus: "verified",
      verificationMethod: "manual",
      verificationReason: "ADMIN_APPROVED",
      verificationEvidence: {},
      verifiedAt: new Date(),
      verifiedBy: 1,
      rejectionReason: null,
      reviewSubmittedAt: null,
      autoApproveAt: null,
      rejectedAt: null,
      rejectedBy: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    } as any;

    const pub = serializePublicWarehouse(base);
    expect(pub?.address).toBe("Secret Street 1");
    expect(pub?.latitude).toBeNull();
    expect(pub?.documents).toEqual([]);
    expect(pub?.email).toBeNull();
    expect(pub?.phone).toBeNull();

    const priv = serializePublicWarehouse({ ...base, addressVisibility: "private" });
    expect(priv?.address).toBeNull();
    expect(priv?.postalCode).toBeNull();

    const unverified = serializePublicWarehouse({ ...base, verificationStatus: "manual_review" });
    expect(unverified).toBeNull();
  });

  it("16/20 publication gate enforces verified + MOQ>=2", () => {
    expect(() =>
      validateWholesalePublicationGate({
        authenticatedSellerId: 1,
        warehouseOwnerId: 1,
        warehouseActive: true,
        warehouseStatus: "manual_review",
        inventoryWarehouseId: 5,
        warehouseId: 5,
        minimumOrderQuantity: 2,
        stockQuantity: 10,
        unitPriceMinorOrMajor: 100,
      }),
    ).toThrow(/WAREHOUSE_NOT_VERIFIED/);

    expect(() =>
      validateWholesalePublicationGate({
        authenticatedSellerId: 1,
        warehouseOwnerId: 1,
        warehouseActive: true,
        warehouseStatus: "verified",
        inventoryWarehouseId: 5,
        warehouseId: 5,
        minimumOrderQuantity: 1,
        stockQuantity: 10,
        unitPriceMinorOrMajor: 100,
      }),
    ).toThrow(/INVALID_MINIMUM_QUANTITY/);

    const ok = validateWholesalePublicationGate({
      authenticatedSellerId: 1,
      warehouseOwnerId: 1,
      warehouseActive: true,
      warehouseStatus: "verified",
      inventoryWarehouseId: 5,
      warehouseId: 5,
      minimumOrderQuantity: 2,
      stockQuantity: 10,
      unitPriceMinorOrMajor: 100,
    });
    expect(ok.warehouseId).toBe(5);
  });

  it("17 unauthorized seller cannot pass publish ownership gate", () => {
    expect(() =>
      validateWholesalePublicationGate({
        authenticatedSellerId: 2,
        warehouseOwnerId: 1,
        warehouseActive: true,
        warehouseStatus: "verified",
        inventoryWarehouseId: 5,
        warehouseId: 5,
        minimumOrderQuantity: 2,
        stockQuantity: 10,
        unitPriceMinorOrMajor: 100,
      }),
    ).toThrow(/ACCESS_DENIED/);
  });

  it("18 country isolation for buyer display", () => {
    expect(
      canDisplayWholesaleProduct({
        buyerMarketCountry: "Haiti",
        warehouseCountry: "Haiti",
        warehouseActive: true,
        warehouseStatus: "verified",
        inventoryWarehouseId: 1,
        warehouseId: 1,
        minimumOrderQuantity: 2,
        stockQuantity: 5,
      }),
    ).toBe(true);
    expect(
      canDisplayWholesaleProduct({
        buyerMarketCountry: "United States",
        warehouseCountry: "Haiti",
        warehouseActive: true,
        warehouseStatus: "verified",
        inventoryWarehouseId: 1,
        warehouseId: 1,
        minimumOrderQuantity: 2,
        stockQuantity: 5,
      }),
    ).toBe(false);
  });

  it("21 currency matrix includes USD + local", () => {
    expect(currenciesForWarehouseCountry("Haiti")).toEqual(["USD", "HTG"]);
    expect(currenciesForWarehouseCountry("Dominican Republic")).toEqual(["USD", "DOP"]);
    expect(currenciesForWarehouseCountry("United States")).toEqual(["USD"]);
    expect(isCurrencyAllowedForCountry("Haiti", "HTG")).toBe(true);
    expect(isCurrencyAllowedForCountry("Haiti", "DOP")).toBe(false);
  });

  it("normalizes legacy under_review and type/visibility parsers", () => {
    expect(normalizeWarehouseStatus("under_review")).toBe("manual_review");
    expect(isWarehouseVerifiedForPublish("verified", true)).toBe(true);
    expect(isWarehouseVerifiedForPublish("suspended", true)).toBe(false);
    expect(parseWarehouseType("COMMERCIAL")).toBe("commercial");
    expect(parseAddressVisibility("PUBLIC")).toBe("public");
    expect(parseAddressVisibility(undefined)).toBe("private");
  });
});

describe("wholesale warehouse patch wiring contracts", () => {
  const routes = read("src/routes/wholesale.ts");
  const schema = readFileSync(resolve(__dirname, "../../../../lib/db/src/schema/wholesale.ts"), "utf8");
  const migrations = read("src/lib/migrations.ts");
  const mobileSeller = readFileSync(
    resolve(__dirname, "../../../mobile/app/wholesale/seller/warehouse.tsx"),
    "utf8",
  );
  const mobileAdmin = readFileSync(
    resolve(__dirname, "../../../mobile/app/wholesale/admin/warehouses.tsx"),
    "utf8",
  );
  const editProfile = readFileSync(resolve(__dirname, "../../../mobile/app/edit-profile.tsx"), "utf8");
  const webSeller = readFileSync(
    resolve(__dirname, "../../../marketplace/src/pages/wholesale/WholesaleSellerWarehouse.tsx"),
    "utf8",
  );

  it("01/02 residential address remains editable and marked confidential", () => {
    expect(editProfile).toContain("Residential address");
    expect(editProfile).toContain("Confidential");
    expect(editProfile).toContain("never used to decide where you can sell");
  });

  it("03-05 multi-country warehouse form fields exist (native + web)", () => {
    for (const src of [mobileSeller, webSeller]) {
      expect(src).toMatch(/warehouseType|Warehouse type/i);
      expect(src).toMatch(/addressVisibility|Address visibility/i);
      expect(src).toMatch(/acceptsCustomers|pickup/i);
      expect(src).toMatch(/postalCode|Postal/i);
    }
    expect(mobileSeller).toContain("never forced");
  });

  it("06/10-12/22/25/26 admin + server verification wiring", () => {
    expect(routes).toContain("decideWarehouseCreateStatus");
    expect(routes).toContain("isWarehouseCompleteForAutoApprove");
    expect(routes).toContain("loadSellerIdentityVerified");
    expect(routes).toContain("Sellers cannot change verification status");
    expect(routes).toContain("logAdminAction");
    expect(routes).toContain("needs_information");
    expect(routes).toContain("suspended");
    expect(routes).toContain("pauseWarehouseListings");
    expect(mobileAdmin).toContain("Approve");
    expect(mobileAdmin).toContain("Suspend");
    expect(mobileAdmin).toContain("Need info");
  });

  it("complete depots enter review instead of instant verify", () => {
    const helper = read("src/lib/wholesaleWarehouseVerification.ts");
    expect(helper).toContain("decideWarehouseCreateStatus");
    expect(helper).toContain("COMPLETE_PENDING_SWEEP");
    expect(decideWarehouseCreateStatus({ complete: true, identityVerified: true })).toEqual({
      status: "auto_review",
      method: "automatic",
      reason: "COMPLETE_PENDING_SWEEP",
    });
    expect(decideWarehouseCreateStatus({ complete: true }).status).toBe("manual_review");
    expect(
      decideWarehouseCreateStatus({ complete: true, duplicateConflict: true }).status,
    ).toBe("manual_review");
    expect(decideWarehouseCreateStatus({ complete: false }).status).toBe("manual_review");
  });

  it("schema + migration add international columns without new tables", () => {
    expect(schema).toContain("postalCode");
    expect(schema).toContain("warehouseType");
    expect(schema).toContain("addressVisibility");
    expect(schema).toContain("acceptsCustomers");
    expect(schema).toContain("verificationEvidence");
    expect(migrations).toContain("wholesale warehouse international verification columns");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS postal_code");
    expect(migrations).not.toMatch(/CREATE TABLE IF NOT EXISTS wholesale_warehouses_v2/);
  });

  it("15 residential never in warehouse public serializer", () => {
    const helper = read("src/lib/wholesaleWarehouseVerification.ts");
    expect(helper).toContain("serializePublicWarehouse");
    expect(helper).toContain("Never public");
    expect(helper).not.toMatch(/residential/i);
  });

  it("currency validation is hard-fail on product publish", () => {
    expect(routes).toContain("isCurrencyAllowedForCountry");
    expect(routes).toContain("INVALID_CURRENCY");
    expect(routes).toMatch(/\["USD", "HTG", "EUR", "DOP", "CAD"\]/);
  });
});
