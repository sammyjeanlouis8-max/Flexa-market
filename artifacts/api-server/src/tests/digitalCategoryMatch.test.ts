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

  it("lets the Web and App hub include website and mobile gigs", () => {
    expect(digitalCategoryFilterSlugs("website-development")).toEqual([
      "website-development",
      "mobile-app-development",
      "software-development",
    ]);
  });
});
