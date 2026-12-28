/**
 * Shared Flexa marketplace dynamic form schema contract v1.0
 * Modules: wholesale | restaurant | beauty | services | autoparts
 */

export const MARKETPLACE_FORM_SCHEMA_VERSION = "1.0";

export type MarketplaceModule =
  | "wholesale"
  | "restaurant"
  | "beauty"
  | "services"
  | "autoparts";

export type MarketplaceFormPurpose =
  | "provider"
  | "publish"
  | "request"
  | "menu_item"
  | "booking";

export type MarketplaceFieldType =
  | "text"
  | "textarea"
  | "number"
  | "decimal"
  | "boolean"
  | "select"
  | "multiselect"
  | "radio"
  | "checkbox"
  | "date"
  | "time"
  | "address"
  | "image"
  | "document"
  | "measurement"
  | "currency_amount"
  | "pricing_model"
  | "barcode";

export type MarketplaceFieldOption = { value: string; labelKey: string };

export type MarketplaceFormField = {
  key: string;
  type: MarketplaceFieldType;
  labelKey: string;
  required?: boolean;
  optional?: boolean;
  placeholderKey?: string;
  helpKey?: string;
  options?: MarketplaceFieldOption[];
  min?: number;
  max?: number;
  unit?: string;
  defaultValue?: unknown;
  currencyField?: string;
  when?: { field: string; equals: string | string[] | boolean };
};

export type MarketplaceFormSchema = {
  version: typeof MARKETPLACE_FORM_SCHEMA_VERSION;
  module: MarketplaceModule;
  categorySlug: string;
  subcategorySlug?: string | null;
  purpose: MarketplaceFormPurpose;
  titleKey: string;
  fields: MarketplaceFormField[];
};

export type MarketplaceFormValidationError = {
  field: string;
  code: string;
  message: string;
};

export type MarketplaceFormValidationResult = {
  ok: boolean;
  errors: MarketplaceFormValidationError[];
  attributes: Record<string, unknown>;
  schemaVersion: string;
};
