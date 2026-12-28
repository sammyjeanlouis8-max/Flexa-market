import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  getServicesFormSchema,
  type ServicesFormField,
  type ServicesFormPurpose,
} from "@/lib/servicesFormSchemas";
import { cn } from "@/lib/utils";

type Props = {
  hiddenKeys?: string[];
  categorySlug: string;
  purpose: ServicesFormPurpose;
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  className?: string;
};

function isVisible(field: ServicesFormField, values: Record<string, unknown>): boolean {
  if (!field.when) return true;
  const raw = values[field.when.field];
  const equals = field.when.equals;
  if (Array.isArray(equals)) return equals.includes(String(raw));
  return raw === equals || String(raw) === String(equals);
}

export function ServicesDynamicForm({ hiddenKeys, categorySlug, purpose, values, onChange, className }: Props) {
  const { t } = useTranslation();
  const schema = useMemo(
    () => (categorySlug ? getServicesFormSchema(categorySlug, purpose) : null),
    [categorySlug, purpose],
  );

  if (!schema) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("services.selectCategoryForForm", {
          defaultValue: "Select an official category to load the form.",
        })}
      </p>
    );
  }

  function setField(key: string, value: unknown) {
    onChange({ ...values, [key]: value });
  }

  return (
    <div className={cn("space-y-3", className)} data-testid={`services-dynamic-form-${purpose}`}>
      <p className="text-sm font-semibold text-[hsl(152,45%,28%)]">
        {t(schema.titleKey, { defaultValue: `${purpose} · ${categorySlug}` })}
      </p>
      {schema.fields.filter((f) => !hiddenKeys?.includes(f.key) && isVisible(f, values)).map((field) => (
        <FieldControl
          key={field.key}
          field={field}
          value={values[field.key]}
          onChange={(v) => setField(field.key, v)}
        />
      ))}
    </div>
  );
}

function FieldControl({
  field,
  value,
  onChange,
}: {
  field: ServicesFormField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const { t } = useTranslation();
  const label = t(field.labelKey, { defaultValue: field.key });
  const required = !!field.required;
  const base =
    "w-full rounded-xl border border-[hsl(152,20%,88%)] bg-white px-3 py-2.5 text-sm outline-none focus:border-[hsl(152,45%,42%)]";

  if (field.type === "boolean") {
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

  if (field.type === "select" || field.type === "pricing_model") {
    const options =
      field.type === "pricing_model"
        ? ["fixed", "hourly", "starting", "quote", "per_project", "per_unit", "packages"].map((v) => ({
            value: v,
            labelKey: `services.form.opt.${v}`,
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
              {t(o.labelKey, { defaultValue: o.value })}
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
                {t(o.labelKey, { defaultValue: o.value })}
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
    field.type === "number" || field.type === "currency_amount"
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
      </span>
      <input
        type={inputType}
        className={base}
        value={value != null ? String(value) : ""}
        min={field.min}
        max={field.max}
        inputMode={field.type === "number" || field.type === "currency_amount" ? "numeric" : undefined}
        onChange={(e) => {
          if (field.type === "number" || field.type === "currency_amount") {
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

export function ServicesCategorySearchSelect({
  value,
  onChange,
  categories,
  placeholder,
}: {
  value: string;
  onChange: (slug: string) => void;
  categories: Array<{ slug: string; labelKey: string }>;
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const filtered = categories.filter((c) => {
    const label = t(c.labelKey, { defaultValue: c.slug }).toLowerCase();
    return !q || label.includes(q.toLowerCase()) || c.slug.includes(q.toLowerCase());
  });
  return (
    <div className="space-y-2">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder || t("services.searchCategory", { defaultValue: "Search category…" })}
        className="w-full rounded-xl border border-[hsl(152,20%,88%)] px-3 py-2.5 text-sm"
        data-testid="services-category-search"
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
            {t(c.labelKey, { defaultValue: c.slug })}
          </button>
        ))}
      </div>
    </div>
  );
}
