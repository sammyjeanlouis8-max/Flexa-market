import type {
  MarketplaceFormField,
  MarketplaceFormSchema,
  MarketplaceFormValidationError,
  MarketplaceFormValidationResult,
} from "./types";
import { MARKETPLACE_FORM_SCHEMA_VERSION } from "./types";

function isVisible(field: MarketplaceFormField, values: Record<string, unknown>): boolean {
  if (!field.when) return true;
  const raw = values[field.when.field];
  const equals = field.when.equals;
  if (Array.isArray(equals)) return equals.includes(String(raw));
  return raw === equals || String(raw) === String(equals);
}

function asString(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

export function validateMarketplaceFormAttributes(
  schema: MarketplaceFormSchema,
  input: Record<string, unknown> | null | undefined,
  opts?: { allowedCurrencies?: string[] },
): MarketplaceFormValidationResult {
  const values = input && typeof input === "object" ? { ...input } : {};
  const errors: MarketplaceFormValidationError[] = [];
  const out: Record<string, unknown> = {};
  const allowedCurrencies = (opts?.allowedCurrencies || ["USD", "HTG", "DOP", "CAD", "EUR"]).map((c) =>
    c.toUpperCase(),
  );

  for (const field of schema.fields) {
    if (!isVisible(field, values)) continue;
    const raw = values[field.key];
    const required = !!field.required;

    switch (field.type) {
      case "boolean":
      case "checkbox": {
        if (raw === undefined || raw === null || raw === "") {
          if (required) errors.push({ field: field.key, code: "REQUIRED", message: `${field.key} is required` });
          break;
        }
        out[field.key] = raw === true || raw === "true" || raw === 1 || raw === "1";
        break;
      }
      case "number":
      case "decimal":
      case "currency_amount":
      case "measurement": {
        if (raw === undefined || raw === null || raw === "") {
          if (required) errors.push({ field: field.key, code: "REQUIRED", message: `${field.key} is required` });
          break;
        }
        const n = typeof raw === "number" ? raw : Number(raw);
        if (!Number.isFinite(n)) {
          errors.push({ field: field.key, code: "INVALID_NUMBER", message: `${field.key} must be a number` });
          break;
        }
        if (field.type === "currency_amount" || field.type === "number") {
          if (field.type === "currency_amount" && (!Number.isInteger(n) || n < 0)) {
            errors.push({
              field: field.key,
              code: "INVALID_MINOR",
              message: `${field.key} must be a non-negative integer (minor units)`,
            });
            break;
          }
          if (field.type === "number" && !Number.isInteger(n)) {
            errors.push({ field: field.key, code: "INVALID_INTEGER", message: `${field.key} must be an integer` });
            break;
          }
        }
        if (field.min != null && n < field.min) {
          errors.push({ field: field.key, code: "MIN", message: `${field.key} below minimum` });
        }
        if (field.max != null && n > field.max) {
          errors.push({ field: field.key, code: "MAX", message: `${field.key} above maximum` });
        }
        out[field.key] = n;
        if (field.unit) out[`${field.key}Unit`] = field.unit;
        break;
      }
      case "select":
      case "radio":
      case "pricing_model": {
        const s = asString(raw);
        if (!s) {
          if (required) errors.push({ field: field.key, code: "REQUIRED", message: `${field.key} is required` });
          break;
        }
        const allowed =
          field.type === "pricing_model"
            ? ["fixed", "hourly", "starting", "quote", "per_project", "per_unit", "packages", "tiered"]
            : (field.options || []).map((o) => o.value);
        if (allowed.length && !allowed.includes(s)) {
          errors.push({ field: field.key, code: "INVALID_OPTION", message: `${field.key} is not a valid option` });
          break;
        }
        out[field.key] = s;
        break;
      }
      case "multiselect": {
        const arr = Array.isArray(raw)
          ? raw.map((x) => String(x))
          : typeof raw === "string" && raw
            ? raw.split(",").map((x) => x.trim()).filter(Boolean)
            : [];
        if (!arr.length) {
          if (required) errors.push({ field: field.key, code: "REQUIRED", message: `${field.key} is required` });
          break;
        }
        const allowed = new Set((field.options || []).map((o) => o.value));
        if (allowed.size) {
          for (const v of arr) {
            if (!allowed.has(v)) {
              errors.push({ field: field.key, code: "INVALID_OPTION", message: `${field.key} has invalid option` });
              break;
            }
          }
        }
        out[field.key] = arr;
        break;
      }
      default: {
        const s = asString(raw);
        if (!s) {
          if (required) errors.push({ field: field.key, code: "REQUIRED", message: `${field.key} is required` });
          break;
        }
        if (field.key === "currency" || field.currencyField === field.key) {
          const cur = s.toUpperCase();
          if (!allowedCurrencies.includes(cur)) {
            errors.push({ field: field.key, code: "INVALID_CURRENCY", message: `Unsupported currency ${cur}` });
            break;
          }
          out[field.key] = cur;
          break;
        }
        out[field.key] = s;
      }
    }
  }

  for (const field of schema.fields) {
    if (field.type !== "currency_amount" || !isVisible(field, values)) continue;
    if (out[field.key] == null) continue;
    const curKey = field.currencyField || "currency";
    const cur = asString(out[curKey] ?? values[curKey]).toUpperCase();
    if (!cur) {
      errors.push({ field: curKey, code: "REQUIRED", message: "currency is required with amount" });
    } else if (!allowedCurrencies.includes(cur)) {
      errors.push({ field: curKey, code: "INVALID_CURRENCY", message: `Unsupported currency ${cur}` });
    } else {
      out[curKey] = cur;
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    attributes: out,
    schemaVersion: schema.version || MARKETPLACE_FORM_SCHEMA_VERSION,
  };
}
