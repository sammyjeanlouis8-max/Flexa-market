import { describe, expect, it } from "vitest";
import {
  SERVICES_FORM_ALL_SLUGS,
  SERVICES_FORM_DIGITAL_SLUGS,
  SERVICES_FORM_LOCAL_SLUGS,
  SERVICES_FORM_SCHEMAS,
  getServicesFormSchema,
  isOfficialServicesCategorySlug,
  validateCategoryFormPayload,
} from "../lib/servicesFormSchemas";

describe("servicesFormSchemas catalog coverage", () => {
  it("covers 20 local + 17 digital official categories", () => {
    expect(SERVICES_FORM_LOCAL_SLUGS).toHaveLength(20);
    expect(SERVICES_FORM_DIGITAL_SLUGS).toHaveLength(17);
    expect(SERVICES_FORM_ALL_SLUGS).toHaveLength(37);
  });

  it("has provider/publish/request schemas for every category", () => {
    for (const slug of SERVICES_FORM_ALL_SLUGS) {
      for (const purpose of ["provider", "publish", "request"] as const) {
        const schema = getServicesFormSchema(slug, purpose);
        expect(schema, `missing ${slug}:${purpose}`).toBeTruthy();
        expect(schema!.categorySlug).toBe(slug);
        expect(schema!.purpose).toBe(purpose);
        expect(schema!.fields.length).toBeGreaterThan(0);
      }
    }
    expect(SERVICES_FORM_SCHEMAS).toHaveLength(37 * 3);
  });

  it("rejects unknown and free-text category names", () => {
    expect(isOfficialServicesCategorySlug("plumbing")).toBe(true);
    expect(isOfficialServicesCategorySlug("Plumber Custom")).toBe(false);
    const bad = validateCategoryFormPayload({
      categorySlug: "made-up-category",
      purpose: "provider",
      attributes: {},
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors[0]?.code).toBe("UNKNOWN_CATEGORY");
  });

  it("validates plumbing publish required fields and currency minor units", () => {
    const ok = validateCategoryFormPayload({
      categorySlug: "plumbing",
      purpose: "publish",
      attributes: {
        serviceType: "repair",
        propertyType: "residential",
        emergencyAvailable: true,
        title: "Leak repair",
        description: "Fix kitchen leak",
        pricingModel: "fixed",
        currency: "USD",
        priceMinor: 5000,
      },
      allowedCurrencies: ["USD", "HTG"],
    });
    expect(ok.ok).toBe(true);
    expect(ok.attributes.priceMinor).toBe(5000);

    const badCurrency = validateCategoryFormPayload({
      categorySlug: "plumbing",
      purpose: "publish",
      attributes: {
        serviceType: "repair",
        propertyType: "residential",
        emergencyAvailable: true,
        title: "Leak repair",
        description: "Fix kitchen leak",
        pricingModel: "fixed",
        currency: "XYZ",
        priceMinor: 5000,
      },
      allowedCurrencies: ["USD", "HTG"],
    });
    expect(badCurrency.ok).toBe(false);

    const missing = validateCategoryFormPayload({
      categorySlug: "plumbing",
      purpose: "publish",
      attributes: { title: "x" },
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors.some((e) => e.code === "REQUIRED")).toBe(true);
  });

  it("validates digital logo-design request without inventing music module categories", () => {
    expect(isOfficialServicesCategorySlug("flexa-music")).toBe(false);
    const ok = validateCategoryFormPayload({
      categorySlug: "logo-design",
      purpose: "request",
      attributes: {
        businessName: "Flexa Mart",
        brandNotes: "Modern Caribbean brand",
        projectBrief: "Need a vector logo",
      },
    });
    expect(ok.ok).toBe(true);
  });
});
