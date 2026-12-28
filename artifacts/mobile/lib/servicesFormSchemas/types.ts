/**
 * Flexa Services — versioned dynamic form schema types.
 * Contract version: 1.0
 */

export const SERVICES_FORM_SCHEMA_VERSION = "1.0";

export type ServicesFormPurpose = "provider" | "publish" | "request";

export type ServicesFieldType =
  | "text"
  | "textarea"
  | "number"
  | "boolean"
  | "select"
  | "multiselect"
  | "date"
  | "time"
  | "image"
  | "document"
  | "address"
  | "location"
  | "currency_amount"
  | "pricing_model";

export type ServicesFieldOption = { value: string; labelKey: string };

export type ServicesFormField = {
  key: string;
  type: ServicesFieldType;
  labelKey: string;
  required?: boolean;
  optional?: boolean;
  placeholderKey?: string;
  helpKey?: string;
  options?: ServicesFieldOption[];
  min?: number;
  max?: number;
  /** Show when another field equals one of these values */
  when?: { field: string; equals: string | string[] | boolean };
  /** Minor-units integer for currency_amount */
  currencyField?: string;
};

export type ServicesFormSchema = {
  version: typeof SERVICES_FORM_SCHEMA_VERSION;
  categorySlug: string;
  purpose: ServicesFormPurpose;
  domain: "local" | "digital";
  titleKey: string;
  fields: ServicesFormField[];
};

export type ServicesFormValidationError = {
  field: string;
  code: string;
  message: string;
};

export type ServicesFormValidationResult = {
  ok: boolean;
  errors: ServicesFormValidationError[];
  /** Sanitized attributes ready for JSONB storage */
  attributes: Record<string, unknown>;
};
