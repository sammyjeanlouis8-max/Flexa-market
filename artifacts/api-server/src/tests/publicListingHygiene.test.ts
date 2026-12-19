import { describe, expect, it } from "vitest";
import {
  canRevealSellerPhone,
  isQaListing,
  publicSellerPhone,
  trimListingText,
} from "../lib/publicListingHygiene";

describe("public listing hygiene", () => {
  it("flags QA fixtures and leaves real products alone", () => {
    expect(isQaListing({ title: "Audit84 QA Tee", description: "QA audit listing — do not purchase." })).toBe(true);
    expect(isQaListing({ title: "Batch6 test listing — Fanfan edit", description: "Temporary listing for Android edit-listing parity capture. Safe to ignore." })).toBe(true);
    expect(isQaListing({ title: "PlayStation 4 (PS4) 500GB", description: "Konsole Gaming" })).toBe(false);
    expect(isQaListing({
      title: "Apple MacBook Air M2 — Sealed in Box",
      description: "Brand new",
      sellerName: "Apple Reviewer",
      images: ["https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=800"],
    })).toBe(true);
  });

  it("hides seller phones unless the listing is contact-only or the viewer owns it", () => {
    expect(publicSellerPhone("+50936000002", { listing: { subcategorySlug: "mens-clothing" } })).toBeNull();
    expect(publicSellerPhone("+50936000002", { listing: { subcategorySlug: "cars" } })).toBe("+50936000002");
    expect(canRevealSellerPhone({ isOwner: true, listing: { subcategorySlug: "fashion" } })).toBe(true);
  });

  it("trims repeated whitespace from public titles", () => {
    expect(trimListingText("Sandale  ")).toBe("Sandale");
    expect(trimListingText("  HP   OfficeJet ")).toBe("HP OfficeJet");
  });
});
