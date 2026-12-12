import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("cross-module identity eligibility", () => {
  const helper = readFileSync(resolve(__dirname, "../lib/userIdentityEligibility.ts"), "utf8");
  const seller = readFileSync(resolve(__dirname, "../routes/sellerVerification.ts"), "utf8");
  const restaurants = readFileSync(resolve(__dirname, "../routes/restaurants.ts"), "utf8");
  const beauty = readFileSync(resolve(__dirname, "../routes/beauty.ts"), "utf8");
  const services = readFileSync(resolve(__dirname, "../routes/services.ts"), "utf8");
  const servicesSafety = readFileSync(resolve(__dirname, "../lib/servicesSafety.ts"), "utf8");
  const jobs = readFileSync(resolve(__dirname, "../routes/jobs.ts"), "utf8");
  const kyc = readFileSync(resolve(__dirname, "../routes/kyc.ts"), "utf8");

  it("helper checks Market KYC + seller + restaurant + beauty + services", () => {
    expect(helper).toContain("userHasVerifiedIdentity");
    expect(helper).toContain("market_kyc");
    expect(helper).toContain("seller_profile");
    expect(helper).toContain("restaurantsTable");
    expect(helper).toContain("restaurantIdentityVerificationsTable");
    expect(helper).toContain("beautyBusinessesTable");
    expect(helper).toContain("servicesBusinessesTable");
  });

  it("module routes import and use shared eligibility", () => {
    for (const src of [seller, restaurants, beauty, services, servicesSafety, jobs, kyc]) {
      expect(src).toContain("userHasVerifiedIdentity");
    }
  });

  it("beauty allows prior-identity reuse instead of hard-blocking Market KYC", () => {
    expect(beauty).not.toContain("not available for Séduire Beauty");
    expect(beauty).toMatch(/reuseMarketKyc[\s\S]*userHasVerifiedIdentity/);
    expect(beauty).toMatch(/identityStatus:\s*"verified"/);
  });

  it("seller + restaurant reuse prior verified identity across modules", () => {
    expect(seller).toContain("priorIdentity");
    expect(restaurants).toContain("userHasVerifiedIdentity");
    expect(services).toContain("canReusePriorIdentity");
  });
});
