import { describe, expect, it } from "vitest";
import {
  allowedAutopartsCurrencies,
  canPublishListing,
  currencyForAutopartsCountry,
} from "../lib/autopartsPublishGate";

describe("autoparts publish gate", () => {
  const base = {
    storeStatus: "approved",
    title: "Brake pads",
    priceMinor: 2500,
    quantity: 3,
    photos: ["https://cdn.example/part.jpg"],
    categoryId: 4,
    condition: "new",
    currentStatus: "draft",
  };

  it("allows a complete listing to publish", () => {
    expect(canPublishListing(base).ok).toBe(true);
  });

  it.each(["draft", "submitted", "under_review", "rejected", "suspended"])("rejects publication when store is %s", (storeStatus) => {
    expect(canPublishListing({ ...base, storeStatus }).ok).toBe(false);
  });

  it("requires at least one photo", () => {
    const gate = canPublishListing({ ...base, photos: [] });
    expect(gate.ok).toBe(false);
    expect(gate.reason).toMatch(/image/i);
  });

  it("requires category and condition", () => {
    expect(canPublishListing({ ...base, categoryId: null }).ok).toBe(false);
    expect(canPublishListing({ ...base, condition: "weird" }).ok).toBe(false);
  });

  it("requires positive price", () => {
    expect(canPublishListing({ ...base, priceMinor: 0 }).ok).toBe(false);
  });

  it("maps store country to authorized currencies", () => {
    expect(currencyForAutopartsCountry("Haiti")).toBe("HTG");
    expect(allowedAutopartsCurrencies("Haiti")).toEqual(["HTG", "USD"]);
    expect(currencyForAutopartsCountry("United States")).toBe("USD");
  });
});
