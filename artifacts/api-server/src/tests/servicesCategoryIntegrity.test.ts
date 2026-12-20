import { describe, expect, it } from "vitest";
import { SERVICES_PRIMARY_CATEGORIES } from "../lib/servicesCategoriesCatalog";
import { canonicalDigitalCategory, categoryDomain, resolveLinkedCategory } from "../lib/servicesCategoryIntegrity";
import { digitalSubcategoryOptions, isValidDigitalSubcategory } from "../lib/servicesFormSchemas/digitalSubcategories";
import { getServicesFormSchema, SERVICES_FORM_ALL_SLUGS } from "../lib/servicesFormSchemas";

const rows = SERVICES_PRIMARY_CATEGORIES.map((cat, i) => ({
  id: i + 1, slug: cat.slug, kind: cat.kind, isActive: true,
}));

describe("Flexa Services category integrity", () => {
  it("keeps the 37 official categories aligned with all 111 form schemas", () => {
    expect(rows.filter(r => r.kind === "local")).toHaveLength(20);
    expect(rows.filter(r => r.kind === "digital")).toHaveLength(17);
    expect(new Set(rows.map(r => r.slug))).toEqual(new Set(SERVICES_FORM_ALL_SLUGS));
    for (const cat of rows) {
      for (const purpose of ["provider", "publish", "request"] as const) {
        expect(getServicesFormSchema(cat.slug, purpose)?.domain).toBe(cat.kind);
      }
      expect(categoryDomain([cat.slug])).toBe(cat.kind);
      expect(resolveLinkedCategory(rows, { slug: cat.slug, id: cat.id, domain: cat.kind })?.id).toBe(cat.id);
      expect(resolveLinkedCategory(rows, { slug: cat.slug, domain: cat.kind === "local" ? "digital" : "local" })).toBeNull();
    }
  });

  it("rejects unassigned, inconsistent, inactive and ambiguous category choices", () => {
    const plumbing = rows.find(row => row.slug === "plumbing")!;
    const logo = rows.find(row => row.slug === "logo-design")!;
    expect(resolveLinkedCategory([plumbing], { slug: logo.slug })).toBeNull();
    expect(resolveLinkedCategory(rows, { slug: logo.slug, id: plumbing.id })).toBeNull();
    expect(resolveLinkedCategory([{ ...plumbing, isActive: false }], { slug: plumbing.slug })).toBeNull();
    expect(resolveLinkedCategory(rows, { domain: "local" })).toBeNull();
    expect(resolveLinkedCategory(rows, { slug: logo.slug, businessDomain: "local" })).toBeNull();
    expect(categoryDomain([plumbing.slug, logo.slug])).toBe("both");
    expect(categoryDomain(["does-not-exist"])).toBeNull();
  });

  it("normalizes exact legacy digital labels, not unrelated words or local trades", () => {
    for (const cat of SERVICES_PRIMARY_CATEGORIES) {
      expect(canonicalDigitalCategory(cat.slug)).toBe(cat.kind === "digital" ? cat.slug : null);
      if (cat.kind === "digital") {
        for (const label of [cat.nameEn, cat.nameFr, cat.nameHt, cat.nameEs]) {
          expect(canonicalDigitalCategory(label)).toBe(cat.slug);
        }
      }
    }
    expect(canonicalDigitalCategory("logo")).toBeNull();
    expect(canonicalDigitalCategory("web design and plumbing")).toBeNull();
    expect(canonicalDigitalCategory("")).toBeNull();
  });

  it("accepts only the subtype options registered for the chosen digital category", () => {
    for (const category of rows.filter(row => row.kind === "digital" && row.slug !== "other-digital-services")) {
      const options = digitalSubcategoryOptions(category.slug);
      expect(options.length).toBeGreaterThan(0);
      for (const option of options) expect(isValidDigitalSubcategory(category.slug, option.value)).toBe(true);
      expect(isValidDigitalSubcategory(category.slug, "made-up-subcategory")).toBe(false);
    }
    expect(digitalSubcategoryOptions("plumbing")).toEqual([]);
    expect(isValidDigitalSubcategory("plumbing", "repair")).toBe(false);
  });
});
