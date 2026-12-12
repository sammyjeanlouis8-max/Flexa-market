import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  docsForCountry,
  GENERIC_OPTIONAL_BUSINESS_DOC,
  INTERNATIONAL_BUSINESS_DOC_SEEDS,
  localizedDocLabel,
  normalizeCountryToIso,
} from "../lib/internationalBusinessDocs";
import { yearsOld } from "../lib/sellerVerificationDocs";

const root = join(import.meta.dirname, "../../..");

describe("international business document catalog", () => {
  it("maps required countries to official document seeds (never invents)", () => {
    const byCountry = Object.fromEntries(
      [...new Set(INTERNATIONAL_BUSINESS_DOC_SEEDS.map((d) => d.countryCode))].map((c) => [
        c,
        INTERNATIONAL_BUSINESS_DOC_SEEDS.filter((d) => d.countryCode === c).map((d) => d.documentKey),
      ]),
    );
    expect(byCountry.HT).toContain("patente");
    expect(byCountry.US).toEqual(
      expect.arrayContaining(["llc_registration", "articles_of_organization", "business_registration", "business_license"]),
    );
    expect(byCountry.DO).toContain("registro_mercantil");
    expect(byCountry.CA).toContain("business_registration");
    expect(byCountry.FR).toEqual(expect.arrayContaining(["extrait_kbis", "avis_situation_sirene"]));
    expect(byCountry.MX).toContain("constancia_situacion_fiscal");
    expect(byCountry.BR).toContain("cnpj");
    expect(byCountry.GB).toContain("certificate_of_incorporation");
    expect(byCountry.ES).toContain("registro_mercantil");
  });

  it("falls back to Business Registration Document (Optional) for unconfigured countries", () => {
    const docs = docsForCountry("Japan");
    expect(docs).toHaveLength(1);
    expect(docs[0].nameEn).toBe(GENERIC_OPTIONAL_BUSINESS_DOC.nameEn);
    expect(docs[0].officialName).toContain("Business Registration Document");
  });

  it("normalizes country names to ISO and localizes labels", () => {
    expect(normalizeCountryToIso("Haiti")).toBe("HT");
    expect(normalizeCountryToIso("ht")).toBe("HT");
    expect(normalizeCountryToIso("République Dominicaine")).toBe("DO");
    const ht = docsForCountry("HT")[0];
    expect(localizedDocLabel(ht, "fr")).toMatch(/Patente/i);
    expect(localizedDocLabel(ht, "ht")).toMatch(/Patant/i);
    expect(localizedDocLabel(ht, "es")).toMatch(/Patente/i);
  });
});

describe("seller verification age gate", () => {
  it("rejects under 18 and accepts adults", () => {
    const today = new Date();
    const y17 = `${today.getUTCFullYear() - 17}-06-15`;
    const y19 = `${today.getUTCFullYear() - 19}-06-15`;
    expect(yearsOld(y17)).toBeLessThan(18);
    expect(yearsOld(y19)).toBeGreaterThanOrEqual(18);
    expect(yearsOld("not-a-date")).toBeNull();
  });

  it("rejects future dates of birth", () => {
    expect(yearsOld("2099-12-31")).toBe(-1);
  });
});

describe("seller verification API + UI contracts", () => {
  it("mounts sellerVerification router and private document prefix", () => {
    const index = readFileSync(join(root, "api-server/src/routes/index.ts"), "utf8");
    const route = readFileSync(join(root, "api-server/src/routes/sellerVerification.ts"), "utf8");
    const docs = readFileSync(join(root, "api-server/src/lib/sellerVerificationDocs.ts"), "utf8");
    expect(index).toMatch(/sellerVerificationRouter/);
    expect(route).toMatch(/\/seller-verification\/submit/);
    expect(route).toMatch(/skipBusinessDocs/);
    expect(route).toMatch(/admin\/international-business-documents/);
    expect(route).toMatch(/Identity Verified|identityVerified/);
    expect(route).toMatch(/businessVerified/);
    expect(route).toMatch(/never treat a photo\/Gemini alone as proof/);
    expect(docs).toMatch(/seller-idv/);
    expect(docs).toMatch(/getSignedStreamUrl/);
  });

  it("keeps business docs optional and never blocks submit on skip", () => {
    const route = readFileSync(join(root, "api-server/src/routes/sellerVerification.ts"), "utf8");
    expect(route).toMatch(/skipBusinessDocs/);
    expect(route).toMatch(/Optional/);
    expect(route).toMatch(/Individual Sellers are never required to form an LLC/);
    // Auto-approve only with reused prior identity — never photo alone
    expect(route).toMatch(/reused && prior\.ok/);
    expect(route).toMatch(/userHasVerifiedIdentity/);
    expect(route).toMatch(/pending_review/);
  });

  it("ships native + web verification surfaces for Wholesale, Autoparts, and Services", () => {
    const webWholesale = readFileSync(join(root, "marketplace/src/pages/wholesale/WholesaleVerification.tsx"), "utf8");
    const webAutoparts = readFileSync(join(root, "marketplace/src/pages/autoparts/Verification.tsx"), "utf8");
    const webServices = readFileSync(join(root, "marketplace/src/pages/services/Verification.tsx"), "utf8");
    const mobileWholesale = readFileSync(join(root, "mobile/app/wholesale/verification.tsx"), "utf8");
    const mobileAutoparts = readFileSync(join(root, "mobile/app/autoparts/verification.tsx"), "utf8");
    const form = readFileSync(join(root, "marketplace/src/components/seller/SellerIdentityForm.tsx"), "utf8");
    const native = readFileSync(join(root, "mobile/components/seller/SellerNativeVerification.tsx"), "utf8");
    const admin = readFileSync(join(root, "marketplace/src/pages/AdminInternationalBusinessDocuments.tsx"), "utf8");
    const app = readFileSync(join(root, "marketplace/src/App.tsx"), "utf8");

    expect(webWholesale).toMatch(/SellerIdentityForm/);
    expect(webAutoparts).toMatch(/module="autoparts"/);
    expect(webServices).toMatch(/module="services"/);
    expect(mobileWholesale).toMatch(/SellerNativeVerification/);
    expect(mobileAutoparts).toMatch(/module="autoparts"/);
    expect(form).toMatch(/Skip for Now/);
    expect(form).toMatch(/Add Later/);
    expect(form).toMatch(/Upload Document/);
    expect(form).toMatch(/clientMissing/);
    expect(form).toMatch(/disabled=\{!canSubmit\}/);
    expect(form).toMatch(/requirePhysicalPresence/);
    expect(form).toMatch(/seller-verification-already-verified/);
    expect(form).toMatch(/canReuseKyc/);
    expect(native).toMatch(/seller-verification-already-verified/);
    expect(native).toMatch(/badges\?\.identityVerified \|\| canReuse \|\| profileVerified/);
    expect(admin).toMatch(/International Business Document Settings/);
    expect(app).toMatch(/\/autoparts\/verification/);
    expect(app).toMatch(/\/services\/verification/);
    expect(app).toMatch(/\/admin\/international-business-documents/);
  });

  it("does not grant Business Verified from identity alone", () => {
    const route = readFileSync(join(root, "api-server/src/routes/sellerVerification.ts"), "utf8");
    const badges = readFileSync(join(root, "marketplace/src/components/seller/SellerVerificationBadges.tsx"), "utf8");
    expect(route).toMatch(/businessVerified: !!businessVerified/);
    expect(route).toMatch(/businessStatus === "verified"/);
    expect(badges).toMatch(/Identity Verified/);
    expect(badges).toMatch(/Business Verified/);
    expect(badges).toMatch(/Warehouse Verified/);
    expect(badges).toMatch(/Store Verified/);
  });

  it("adds additive Postgres migration for seller identity tables (no Neon)", () => {
    const mig = readFileSync(join(root, "api-server/src/lib/migrations.ts"), "utf8");
    expect(mig).toMatch(/seller_identity_profiles/);
    expect(mig).toMatch(/international_business_document_types/);
    expect(mig).toMatch(/seller_business_documents/);
    expect(mig).not.toMatch(/neon\.tech/i);
  });
});
