/**
 * Flexa Wholesale B2B categories — re-export shared taxonomy.
 * Prefer importing from wholesaleTaxonomy for new code.
 */
export {
  WHOLESALE_CATEGORIES,
  findWholesaleCategory,
  canonicalizeWholesaleCategory,
  wholesaleCategoryMatchKeys,
  isWholesaleQaListing,
  findWholesaleSubcategory,
  type WholesaleCategoryDef,
  type WholesaleCategorySlug,
} from "./wholesaleTaxonomy";
