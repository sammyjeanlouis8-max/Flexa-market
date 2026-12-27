import { describe, expect, it } from "vitest";
import {
  digitalCategoryFilterSlugs,
  digitalCategorySearchTerms,
  resolveDigitalCategorySlug,
} from "../lib/digitalCategoryMatch";

describe("digital category matching", () => {
  it("maps a hub slug and a stored French label to the same category", () => {
    expect(resolveDigitalCategorySlug("website-development")).toBe("website-development");
    expect(resolveDigitalCategorySlug("Développement web et mobile")).toBe("website-development");
    expect(resolveDigitalCategorySlug("Développement web")).toBe("website-development");
  });

  it("searches both the slug and the stored label", () => {
    const terms = digitalCategorySearchTerms("website-development").map((term) => term.toLowerCase());
    expect(terms).toContain("website-development");
    expect(terms.some((term) => term.includes("developpement web") || term.includes("développement web"))).toBe(true);
  });

  it("preserves canonical categories and rejects ambiguous fragments", () => {
    expect(resolveDigitalCategorySlug("mobile-app-development")).toBe("mobile-app-development");
    expect(resolveDigitalCategorySlug("logo-design")).toBe("logo-design");
    expect(resolveDigitalCategorySlug("Web & App")).toBe("website-development");
    expect(resolveDigitalCategorySlug("Développement mobile")).toBe("mobile-app-development");
    expect(resolveDigitalCategorySlug("de")).toBe(null);
    expect(resolveDigitalCategorySlug("al")).toBe(null);
  });

  it("lets the Web and App hub include website and mobile gigs", () => {
    expect(digitalCategoryFilterSlugs("website-development")).toEqual([
      "website-development",
      "mobile-app-development",
      "software-development",
    ]);
  });
});
