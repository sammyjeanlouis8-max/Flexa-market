import { wholesaleFormLabel } from "../../../../../lib/wholesale/formLabels";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getMarketplaceFormSchema,
  MARKETPLACE_COMMON_FIELD_KEYS,
  type MarketplaceFormField,
  type MarketplaceFormPurpose,
  type MarketplaceModule,
} from "@/lib/marketplaceFormSchemas";
import { cn } from "@/lib/utils";

type Props = {
  module: MarketplaceModule;
  categorySlug: string;
  purpose: MarketplaceFormPurpose;
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  /** Hide fields already collected by the host form. Default true. */
  hideCommonFields?: boolean;
  className?: string;
  testId?: string;
};

function isVisible(field: MarketplaceFormField, values: Record<string, unknown>): boolean {
  if (!field.when) return true;
  const raw = values[field.when.field];
  const equals = field.when.equals;
  if (Array.isArray(equals)) return equals.includes(String(raw));
  return raw === equals || String(raw) === String(equals);
}

export function MarketplaceDynamicForm({
  module,
  categorySlug,
  purpose,
  values,
  onChange,
  hideCommonFields = true,
  className,
  testId,
}: Props) {
  const { t, i18n } = useTranslation();
  const localized = (key: string) => module === "wholesale" ? wholesaleFormLabel(i18n.language, key) : undefined;
  const schema = useMemo(
    () => (categorySlug ? getMarketplaceFormSchema({ module, categorySlug, purpose }) : null),
    [module, categorySlug, purpose],
  );

  if (!categorySlug) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("form.selectCategoryForForm", {
          defaultValue: "Select an official category to load category-specific fields.",
        })}
      </p>
    );
  }

  if (!schema) {
    return (
      <p className="text-sm text-destructive">
        {t("form.schemaMissing", { defaultValue: "No form schema for this category." })}
      </p>
    );
  }

  const fields = schema.fields.filter((f) => {
    if (hideCommonFields && MARKETPLACE_COMMON_FIELD_KEYS.has(f.key)) return false;
    return isVisible(f, values);
  });

  function setField(key: string, value: unknown) {
    onChange({ ...values, [key]: value });
  }

  return (
    <div
      className={cn("space-y-3", className)}
      data-testid={testId || `marketplace-dynamic-form-${module}-${purpose}`}
    >
      <p className="text-sm font-semibold text-[hsl(152,45%,28%)]">
        {localized(schema.titleKey) ?? t(schema.titleKey, { defaultValue: `${module} · ${categorySlug}` })}
      </p>
      {fields.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("form.noExtraFields", { defaultValue: "No extra category fields for this selection." })}
        </p>
      ) : (
        fields.map((field) => (
          <FieldControl
            localized={localized}
            key={field.key}
            field={field}
            value={values[field.key]}
            onChange={(v) => setField(field.key, v)}
          />
        ))
      )}
    </div>
  );
}

function FieldControl({
  localized,
  field,
  value,
  onChange,
}: {
  localized: (key: string) => string | undefined;
  field: MarketplaceFormField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const { t } = useTranslation();
  const label = localized(field.labelKey) ?? t(field.labelKey, { defaultValue: field.key });
  const required = !!field.required;
  const base =
    "w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,42%)]";

  if (field.type === "boolean" || field.type === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value === true || value === "true"}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4"
        />
        <span className="font-semibold">
          {label}
          {required ? " *" : ""}
        </span>
      </label>
    );
  }

  if (field.type === "select" || field.type === "radio" || field.type === "pricing_model") {
    const options =
      field.type === "pricing_model"
        ? ["fixed", "hourly", "starting", "quote", "per_project", "per_unit", "packages"].map((v) => ({
            value: v,
            labelKey: `form.opt.${v}`,
          }))
        : field.options || [];
    return (
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          {label}
          {required ? " *" : ""}
        </span>
        <select
          className={base}
          value={value != null ? String(value) : ""}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">—</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {localized(o.labelKey) ?? t(o.labelKey, { defaultValue: o.value })}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === "multiselect") {
    const selected = Array.isArray(value)
      ? value.map(String)
      : typeof value === "string" && value
        ? value.split(",").map((x) => x.trim())
        : [];
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">
          {label}
          {required ? " *" : ""}
        </legend>
        <div className="flex flex-wrap gap-2">
          {(field.options || []).map((o) => {
            const active = selected.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => {
                  const next = active
                    ? selected.filter((x) => x !== o.value)
                    : [...selected, o.value];
                  onChange(next);
                }}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-bold",
                  active
                    ? "border-[hsl(152,45%,38%)] bg-[hsl(152,45%,38%)] text-white"
                    : "border-[hsl(152,20%,88%)] bg-white",
                )}
              >
                {localized(o.labelKey) ?? t(o.labelKey, { defaultValue: o.value })}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  if (field.type === "textarea") {
    return (
      <label className="block space-y-1 text-sm">
        <span className="font-semibold">
          {label}
          {required ? " *" : ""}
        </span>
        <textarea
          className={cn(base, "min-h-[88px]")}
          value={value != null ? String(value) : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  const inputType =
    field.type === "number" || field.type === "decimal" || field.type === "currency_amount" || field.type === "measurement"
      ? "number"
      : field.type === "date"
        ? "date"
        : field.type === "time"
          ? "time"
          : "text";

  return (
    <label className="block space-y-1 text-sm">
      <span className="font-semibold">
        {label}
        {required ? " *" : ""}
        {field.unit ? ` (${field.unit})` : ""}
      </span>
      <input
        type={inputType}
        className={base}
        value={value != null ? String(value) : ""}
        min={field.min}
        max={field.max}
        step={field.type === "decimal" || field.type === "measurement" ? "any" : undefined}
        inputMode={
          field.type === "number" || field.type === "decimal" || field.type === "currency_amount"
            ? "numeric"
            : undefined
        }
        onChange={(e) => {
          if (field.type === "number" || field.type === "decimal" || field.type === "currency_amount" || field.type === "measurement") {
            const n = e.target.value === "" ? "" : Number(e.target.value);
            onChange(n);
          } else {
            onChange(e.target.value);
          }
        }}
      />
    </label>
  );
}

export function MarketplaceCategorySearchSelect({
  value,
  onChange,
  categories,
  placeholder,
  testId,
}: {
  value: string;
  onChange: (slug: string) => void;
  categories: Array<{ slug: string; labelKey?: string; label?: string }>;
  placeholder?: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const filtered = categories.filter((c) => {
    const label = (c.label || t(c.labelKey || c.slug, { defaultValue: c.slug })).toLowerCase();
    return !q || label.includes(q.toLowerCase()) || c.slug.includes(q.toLowerCase());
  });
  return (
    <div className="space-y-2">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder || t("form.searchCategory", { defaultValue: "Search category…" })}
        className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
        data-testid={testId || "marketplace-category-search"}
      />
      <div className="max-h-48 overflow-auto rounded-xl border border-[hsl(152,20%,88%)] bg-white">
        {filtered.map((c) => (
          <button
            key={c.slug}
            type="button"
            onClick={() => onChange(c.slug)}
            className={cn(
              "block w-full px-3 py-2 text-left text-sm hover:bg-[hsl(152,30%,96%)]",
              value === c.slug && "bg-[hsl(152,35%,92%)] font-semibold",
            )}
          >
            {c.label || t(c.labelKey || c.slug, { defaultValue: c.slug })}
          </button>
        ))}
      </div>
    </div>
  );
}
