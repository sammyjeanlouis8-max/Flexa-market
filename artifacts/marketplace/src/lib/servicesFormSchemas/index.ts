export {
  SERVICES_FORM_SCHEMA_VERSION,
  type ServicesFormPurpose,
  type ServicesFieldType,
  type ServicesFieldOption,
  type ServicesFormField,
  type ServicesFormSchema,
  type ServicesFormValidationError,
  type ServicesFormValidationResult,
} from "./types";

export {
  SERVICES_FORM_SCHEMAS,
  getServicesFormSchema,
  SERVICES_FORM_LOCAL_SLUGS,
  SERVICES_FORM_DIGITAL_SLUGS,
  SERVICES_FORM_ALL_SLUGS,
} from "./categories";

export { validateServicesFormAttributes } from "./validate";

import { getServicesFormSchema } from "./categories";
import { validateServicesFormAttributes } from "./validate";
import type { ServicesFormPurpose, ServicesFormValidationResult } from "./types";
import { SERVICES_FORM_ALL_SLUGS } from "./categories";

const OFFICIAL = new Set<string>(SERVICES_FORM_ALL_SLUGS as readonly string[]);

export function isOfficialServicesCategorySlug(slug: string): boolean {
  return OFFICIAL.has(String(slug || "").trim());
}

export function validateCategoryFormPayload(args: {
  categorySlug: string;
  purpose: ServicesFormPurpose;
  attributes: Record<string, unknown> | null | undefined;
  allowedCurrencies?: string[];
}): ServicesFormValidationResult & { schemaVersion: string } {
  const slug = String(args.categorySlug || "").trim();
  if (!isOfficialServicesCategorySlug(slug)) {
    return {
      ok: false,
      errors: [{ field: "categorySlug", code: "UNKNOWN_CATEGORY", message: "Unknown or unofficial category" }],
      attributes: {},
      schemaVersion: "1.0",
    };
  }
  const schema = getServicesFormSchema(slug, args.purpose);
  if (!schema) {
    return {
      ok: false,
      errors: [{ field: "purpose", code: "NO_SCHEMA", message: "No schema for category/purpose" }],
      attributes: {},
      schemaVersion: "1.0",
    };
  }
  const result = validateServicesFormAttributes(schema, args.attributes, {
    allowedCurrencies: args.allowedCurrencies,
  });
  return { ...result, schemaVersion: schema.version };
}
