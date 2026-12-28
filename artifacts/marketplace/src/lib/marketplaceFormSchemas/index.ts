/**
 * Client mirror of marketplace category form schemas (authoritative copy lives on API).
 * Services continue to use servicesFormSchemas; this covers wholesale/restaurant/beauty/autoparts.
 */
export {
  MARKETPLACE_FORM_SCHEMA_VERSION,
  type MarketplaceModule,
  type MarketplaceFormPurpose,
  type MarketplaceFieldType,
  type MarketplaceFieldOption,
  type MarketplaceFormField,
  type MarketplaceFormSchema,
  type MarketplaceFormValidationError,
  type MarketplaceFormValidationResult,
} from "./types";

export { validateMarketplaceFormAttributes } from "./validate";
export {
  MARKETPLACE_MODULE_SCHEMAS,
  WHOLESALE_FORM_SLUGS,
  RESTAURANT_MENU_FORM_SLUGS,
  BEAUTY_FORM_SLUGS,
  AUTOPARTS_FORM_SLUGS,
} from "./moduleSchemas";

import type { MarketplaceFormPurpose, MarketplaceFormSchema, MarketplaceModule } from "./types";
import { MARKETPLACE_FORM_SCHEMA_VERSION } from "./types";
import { MARKETPLACE_MODULE_SCHEMAS } from "./moduleSchemas";
import { validateMarketplaceFormAttributes } from "./validate";

const byKey = new Map<string, MarketplaceFormSchema>();
for (const s of MARKETPLACE_MODULE_SCHEMAS) {
  const sub = s.subcategorySlug || "";
  byKey.set(`${s.module}:${s.categorySlug}:${sub}:${s.purpose}`, s);
}

export function getMarketplaceFormSchema(args: {
  module: MarketplaceModule;
  categorySlug: string;
  purpose: MarketplaceFormPurpose;
  subcategorySlug?: string | null;
}): MarketplaceFormSchema | null {
  const sub = args.subcategorySlug || "";
  return (
    byKey.get(`${args.module}:${args.categorySlug}:${sub}:${args.purpose}`) ||
    byKey.get(`${args.module}:${args.categorySlug}::${args.purpose}`) ||
    null
  );
}

export function isOfficialMarketplaceCategory(
  module: MarketplaceModule,
  categorySlug: string,
): boolean {
  const slug = String(categorySlug || "").trim();
  if (!slug) return false;
  return MARKETPLACE_MODULE_SCHEMAS.some(
    (s) => s.module === module && s.categorySlug === slug,
  );
}

export function validateMarketplaceCategoryForm(args: {
  module: MarketplaceModule;
  categorySlug: string;
  purpose: MarketplaceFormPurpose;
  subcategorySlug?: string | null;
  attributes: Record<string, unknown> | null | undefined;
  allowedCurrencies?: string[];
}) {
  const slug = String(args.categorySlug || "").trim();
  if (!isOfficialMarketplaceCategory(args.module, slug)) {
    return {
      ok: false as const,
      errors: [{ field: "categorySlug", code: "UNKNOWN_CATEGORY", message: "Unknown or unofficial category" }],
      attributes: {},
      schemaVersion: MARKETPLACE_FORM_SCHEMA_VERSION,
    };
  }
  const schema = getMarketplaceFormSchema({
    module: args.module,
    categorySlug: slug,
    purpose: args.purpose,
    subcategorySlug: args.subcategorySlug,
  });
  if (!schema) {
    return {
      ok: false as const,
      errors: [{ field: "purpose", code: "NO_SCHEMA", message: "No schema for module/category/purpose" }],
      attributes: {},
      schemaVersion: MARKETPLACE_FORM_SCHEMA_VERSION,
    };
  }
  return validateMarketplaceFormAttributes(schema, args.attributes, {
    allowedCurrencies: args.allowedCurrencies,
  });
}

/** Fields already collected by host create UIs — hide duplicates in dynamic section. */
export const MARKETPLACE_COMMON_FIELD_KEYS = new Set([
  "title",
  "description",
  "sku",
  "stockQuantity",
  "minOrderQty",
  "wholesaleUnitType",
  "itemsPerPackage",
  "currency",
  "priceMinor",
  "name",
  "allergens",
  "prepMinutes",
  "defaultAvailable",
  "serviceName",
  "durationMinutes",
  "productName",
  "brand",
  "condition",
  "stock",
  "quantity",
  "oemReference",
  "barcode",
  "serviceLocation",
]);

export const MARKETPLACE_FORM_COVERAGE = {
  wholesale: { categories: 13, purposes: ["publish"] as const },
  restaurant: { categories: 6, purposes: ["menu_item"] as const },
  beauty: { categories: 12, purposes: ["publish"] as const },
  autoparts: { categories: 20, purposes: ["publish"] as const },
};
