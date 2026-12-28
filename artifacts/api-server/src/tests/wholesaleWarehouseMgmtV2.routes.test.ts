import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const wholesaleRoute = fs.readFileSync(
  path.join(__dirname, "../routes/wholesale.ts"),
  "utf8",
);
const sweep = fs.readFileSync(
  path.join(__dirname, "../lib/modulePublicationReviewSweep.ts"),
  "utf8",
);
const migrations = fs.readFileSync(
  path.join(__dirname, "../lib/migrations.ts"),
  "utf8",
);

describe("wholesale warehouse management V2 routes", () => {
  it("removes obsolete mine∧country seller filter", () => {
    expect(wholesaleRoute.includes("if (mine && country)")).toBe(false);
  });

  it("forces public verified warehouses (no verified=0 bypass)", () => {
    expect(wholesaleRoute).toContain('eq(wholesaleWarehousesTable.verificationStatus, "verified")');
    expect(wholesaleRoute).toContain("COUNTRY_REQUIRED");
    // Public branch no longer keys off verifiedOnly query.
    expect(wholesaleRoute.includes("verifiedOnly")).toBe(false);
  });

  it("POST validates with validateWarehouse and returns 422 fields", () => {
    expect(wholesaleRoute).toContain("validateWarehouse");
    expect(wholesaleRoute).toContain('error: "VALIDATION_ERROR"');
    expect(wholesaleRoute).toContain("fields: validation.errors");
  });

  it("PATCH rejects sellerId and seller verificationStatus changes", () => {
    expect(wholesaleRoute).toContain("sellerId changes are not allowed");
    expect(wholesaleRoute).toContain("Only admins can change verification status");
  });

  it("seller stats count pending warehouses in total", () => {
    expect(wholesaleRoute).toContain("verificationStatus} = 'verified'");
    expect(wholesaleRoute).toContain("pending:");
    // Outer where is seller-only (no isActive gate on total).
    expect(wholesaleRoute).toContain(
      ".where(eq(wholesaleWarehousesTable.sellerId, userId));",
    );
  });

  it("auto-approve worker requires complete contact details", () => {
    expect(sweep).toContain("coalesce(${wholesaleWarehousesTable.email}");
    expect(sweep).toContain("coalesce(${wholesaleWarehousesTable.phone}");
  });

  it("migration adds email/phone/logo/cover/description", () => {
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS email TEXT");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS phone TEXT");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS logo_url TEXT");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS cover_image_url TEXT");
    expect(migrations).toContain("ADD COLUMN IF NOT EXISTS description TEXT");
  });
});
