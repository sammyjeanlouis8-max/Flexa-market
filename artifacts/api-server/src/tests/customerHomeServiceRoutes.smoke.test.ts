import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");
const services = readFileSync(resolve(root, "routes/services.ts"), "utf8");
const beauty = readFileSync(resolve(root, "routes/beauty.ts"), "utf8");
const messages = readFileSync(resolve(root, "routes/messages.ts"), "utf8");
const safety = readFileSync(resolve(root, "routes/servicesSafety.ts"), "utf8");
const access = readFileSync(resolve(root, "lib/customerHomeServiceAccess.ts"), "utf8");

describe("customer home-service identity route wiring", () => {
  it("ships evaluateCustomerAccess helper reusing shared identity", () => {
    expect(access).toContain("evaluateCustomerAccess");
    expect(access).toContain("userHasVerifiedIdentity");
    expect(access).toContain("CUSTOMER_IDENTITY_REQUIRED");
  });

  it("gates services conversations and home bookings", () => {
    expect(services).toContain("evaluateCustomerHomeServiceAccess");
    expect(services).toContain("customerIdentityRequiredPayload");
    expect(services).toContain('"/services/conversations"');
  });

  it("gates beauty conversations and home appointments", () => {
    expect(beauty).toContain("evaluateCustomerHomeServiceAccess");
    expect(beauty).toContain("customerIdentityRequiredPayload");
    expect(beauty).toContain('"/beauty/conversations"');
    expect(beauty).toContain('"/beauty/appointments"');
  });

  it("gates buyer message send on home-service threads", () => {
    expect(messages).toContain("evaluateCustomerHomeServiceAccess");
    expect(messages).toContain("customerIdentityRequiredPayload");
  });

  it("exposes homeService on safety eligibility", () => {
    expect(safety).toContain("homeService");
    expect(safety).toContain("evaluateCustomerHomeServiceAccess");
  });
});
