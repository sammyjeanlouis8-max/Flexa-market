import { describe, expect, it } from "vitest";
import {
  evaluateCustomerAccess,
  isHomeServiceLocation,
  normalizeServiceLocation,
} from "../lib/customerHomeServiceAccess";

describe("evaluateCustomerAccess", () => {
  it("01 unverified customer at provider location — allowed", () => {
    const r = evaluateCustomerAccess("provider_location", false);
    expect(r.allowed).toBe(true);
    expect(r.requiresVerification).toBe(false);
    expect(r.code).toBe("ACCESS_GRANTED");
  });

  it("02 unverified customer at home — blocked", () => {
    const r = evaluateCustomerAccess("customer_location", false);
    expect(r.allowed).toBe(false);
    expect(r.requiresVerification).toBe(true);
    expect(r.code).toBe("CUSTOMER_IDENTITY_REQUIRED");
  });

  it("03 verified customer at home — allowed", () => {
    const r = evaluateCustomerAccess("customer_location", true);
    expect(r.allowed).toBe(true);
    expect(r.code).toBe("ACCESS_GRANTED");
  });

  it("04 verified customer plumbing (home) — allowed", () => {
    const r = evaluateCustomerAccess("customer_location", true);
    expect(r.allowed).toBe(true);
  });

  it("05 identity from another module (approved flag) — allowed without duplicate", () => {
    const r = evaluateCustomerAccess("customer_location", true);
    expect(r.allowed).toBe(true);
    expect(r.identityApproved).toBe(true);
  });

  it("06 pending verification (not approved) — blocked", () => {
    const r = evaluateCustomerAccess("customer_location", false);
    expect(r.allowed).toBe(false);
  });

  it("10 digital service — no customer IDV required", () => {
    const r = evaluateCustomerAccess("digital", false);
    expect(r.allowed).toBe(true);
    expect(r.requiresVerification).toBe(false);
  });
});

describe("normalizeServiceLocation", () => {
  it("maps at_business to provider_location", () => {
    expect(normalizeServiceLocation("at_business")).toBe("provider_location");
  });

  it("maps at_customer / on_site to customer_location", () => {
    expect(normalizeServiceLocation("at_customer")).toBe("customer_location");
    expect(normalizeServiceLocation("on_site")).toBe("customer_location");
    expect(isHomeServiceLocation("at_customer")).toBe(true);
  });

  it("maps remote to digital", () => {
    expect(normalizeServiceLocation("remote")).toBe("digital");
  });

  it("both without selection defaults to provider_location", () => {
    expect(normalizeServiceLocation("both")).toBe("provider_location");
  });

  it("both + selected at_customer becomes customer_location", () => {
    expect(normalizeServiceLocation("both", "at_customer")).toBe("customer_location");
  });
});
