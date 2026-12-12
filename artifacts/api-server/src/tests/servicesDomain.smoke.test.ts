import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  normalizeServicesDomain,
  servicesRequiresCity,
  servicesRequiresPhysicalPresence,
  domainFromCategoryKinds,
} from "../lib/servicesDomain";
import { validateDateOfBirth, yearsOld } from "../lib/sellerVerificationDocs";
import { toCanonicalIdentityStatus, toDbIdentityStatus } from "../lib/identityStatus";

const root = join(import.meta.dirname, "../../..");

describe("services provider domain", () => {
  it("normalizes local | digital | both", () => {
    expect(normalizeServicesDomain("DIGITAL")).toBe("digital");
    expect(normalizeServicesDomain("both")).toBe("both");
    expect(normalizeServicesDomain("hybrid")).toBe("both");
    expect(normalizeServicesDomain("")).toBe("local");
  });

  it("requires city/GPS only for local and both", () => {
    expect(servicesRequiresCity("digital")).toBe(false);
    expect(servicesRequiresPhysicalPresence("digital")).toBe(false);
    expect(servicesRequiresCity("local")).toBe(true);
    expect(servicesRequiresPhysicalPresence("both")).toBe(true);
  });

  it("derives domain from category kinds", () => {
    expect(domainFromCategoryKinds(["digital"])).toBe("digital");
    expect(domainFromCategoryKinds(["local", "digital"])).toBe("both");
    expect(domainFromCategoryKinds(["local"])).toBe("local");
  });
});

describe("DOB validation", () => {
  it("rejects future dates and underage", () => {
    expect(yearsOld("2099-01-01")).toBe(-1);
    expect(validateDateOfBirth("2099-01-01")).toBe("future");
    expect(validateDateOfBirth("not-a-date")).toBe("invalid");
    const under = `${new Date().getUTCFullYear() - 16}-05-01`;
    expect(validateDateOfBirth(under)).toBe("underage");
    const adult = `${new Date().getUTCFullYear() - 25}-05-01`;
    expect(validateDateOfBirth(adult)).toBe("ok");
  });
});

describe("canonical identity status mapping", () => {
  it("maps legacy pending_review → UNDER_REVIEW", () => {
    expect(toCanonicalIdentityStatus("pending_review")).toBe("UNDER_REVIEW");
    expect(toCanonicalIdentityStatus("verified")).toBe("VERIFIED");
    expect(toDbIdentityStatus("UNDER_REVIEW")).toBe("pending_review");
    expect(toDbIdentityStatus("ADDITIONAL_INFORMATION_REQUIRED")).toBe(
      "additional_information_required",
    );
  });
});

describe("services digital onboarding contracts", () => {
  it("API create accepts both and skips city for digital", () => {
    const route = readFileSync(join(root, "api-server/src/routes/services.ts"), "utf8");
    expect(route).toMatch(/normalizeServicesDomain/);
    expect(route).toMatch(/CITY_REQUIRED_FOR_LOCAL/);
    expect(route).toMatch(/IN \('digital', 'both'\)/);
  });

  it("my-businesses reuses prior identity and digital submit skips city", () => {
    const route = readFileSync(join(root, "api-server/src/routes/services.ts"), "utf8");
    expect(route).toMatch(/userHasVerifiedIdentity/);
    expect(route).toMatch(/identityStatus: "verified"/);
    expect(route).toMatch(/servicesRequiresCity\(domain\)/);
    expect(route).toMatch(/needsCity && !row\.city/);
  });

  it("seller verification skips GPS for digital services", () => {
    const route = readFileSync(join(root, "api-server/src/routes/sellerVerification.ts"), "utf8");
    expect(route).toMatch(/requirePhysicalPresence/);
    expect(route).toMatch(/servicesBusinessesTable/);
    expect(route).toMatch(/dateOfBirthFuture/);
  });

  it("web + mobile surfaces digital exemptions and services verification route", () => {
    const app = readFileSync(join(root, "marketplace/src/App.tsx"), "utf8");
    const webOnboard = readFileSync(join(root, "marketplace/src/pages/services/Onboarding.tsx"), "utf8");
    const webVerify = readFileSync(join(root, "marketplace/src/pages/services/Verification.tsx"), "utf8");
    const mobileOnboard = readFileSync(join(root, "mobile/app/services/onboarding.tsx"), "utf8");
    const native = readFileSync(join(root, "mobile/components/seller/SellerNativeVerification.tsx"), "utf8");

    expect(app).toMatch(/\/services\/verification/);
    expect(webVerify).toMatch(/module="services"/);
    expect(webOnboard).toMatch(/domainFromCategorySlugs/);
    expect(webOnboard).toMatch(/digitalNoPhysicalAddress/);
    expect(webOnboard).toMatch(/\/services\/center\/\$\{cont\.id\}/);
    expect(mobileOnboard).toMatch(/services_digitalNoPhysicalAddress|digitalNoPhysicalAddress/);
    expect(mobileOnboard).toMatch(/fetchMyServicesBusinesses/);
    expect(mobileOnboard).toMatch(/\/services\/center\?businessId=/);
    expect(native).toMatch(/requirePhysicalPresence/);
    expect(native).toMatch(/seller-verification-digital-no-gps/);
  });
});
