import { wholesaleFormLabel } from "../../../../lib/wholesale/formLabels";
import { useMemo } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formLabel, formOptionLabel, translateOr } from "@/lib/i18nLabel";
import {
  getMarketplaceFormSchema,
  MARKETPLACE_COMMON_FIELD_KEYS,
  type MarketplaceFormField,
  type MarketplaceFormPurpose,
  type MarketplaceModule,
} from "@/lib/marketplaceFormSchemas";

type Props = {
  module: MarketplaceModule;
  categorySlug: string;
  purpose: MarketplaceFormPurpose;
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  hideCommonFields?: boolean;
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
}: Props) {
  const { t: lookup, lang } = useLanguage();
  const t = (key: string) => {
    if (module === "wholesale") {
      const label = wholesaleFormLabel(lang, key);
      if (label) return label;
    }
    if (module === "restaurant") {
      const scoped = "restaurant_" + key;
      const label = lookup(scoped);
      if (label && label !== scoped) return label;
    }
    const text = lookup(key);
    return text === key ? "" : text;
  };
  const schema = useMemo(
    () => (categorySlug ? getMarketplaceFormSchema({ module, categorySlug, purpose }) : null),
    [module, categorySlug, purpose],
  );

  if (!categorySlug) {
    return (
      <Text style={styles.hint}>
        {translateOr(
          t,
          "form_selectCategoryForForm",
          "Select an official category to load category-specific fields.",
        )}
      </Text>
    );
  }

  if (!schema) {
    return (
      <Text style={styles.hint}>
        {translateOr(t, "form_schemaMissing", "No form schema for this category.")}
      </Text>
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
    <View style={styles.wrap} testID={`marketplace-dynamic-form-${module}-${purpose}`}>
      <Text style={styles.title}>
        {translateOr(t, schema.titleKey.replace(/\./g, "_"), `${module} · ${categorySlug}`)}
      </Text>
      {fields.map((field) => (
        <FieldControl
          key={field.key}
          t={t}
          field={field}
          value={values[field.key]}
          onChange={(v) => setField(field.key, v)}
        />
      ))}
    </View>
  );
}

function FieldControl({
  t,
  field,
  value,
  onChange,
}: {
  t: (key: string) => string;
  field: MarketplaceFormField;
  value: unknown;
  onChange: (v: unknown) => void;
}) {
  const label = formLabel(t, field.labelKey, field.key);
  const required = !!field.required;

  if (field.type === "boolean" || field.type === "checkbox") {
    return (
      <View style={styles.row}>
        <Text style={styles.label}>
          {label}
          {required ? " *" : ""}
        </Text>
        <Switch value={value === true || value === "true"} onValueChange={onChange} />
      </View>
    );
  }

  if (field.type === "multiselect") {
    const selected = Array.isArray(value) ? value.map(String) : [];
    return (
      <View style={styles.block}>
        <Text style={styles.label}>
          {label}
          {required ? " *" : ""}
        </Text>
        <View style={styles.chips}>
          {(field.options || []).map((o) => {
            const active = selected.includes(o.value);
            return (
              <Pressable
                key={o.value}
                onPress={() => {
                  const next = active
                    ? selected.filter((x) => x !== o.value)
                    : [...selected, o.value];
                  onChange(next);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {formOptionLabel(t, o.labelKey, o.value)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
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
      <View style={styles.block}>
        <Text style={styles.label}>
          {label}
          {required ? " *" : ""}
        </Text>
        <View style={styles.chips}>
          {options.map((o) => {
            const active = String(value || "") === o.value;
            return (
              <Pressable
                key={o.value}
                onPress={() => onChange(o.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {formOptionLabel(t, o.labelKey, o.value)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  const multiline = field.type === "textarea";
  const numeric =
    field.type === "number" ||
    field.type === "decimal" ||
    field.type === "currency_amount" ||
    field.type === "measurement";

  return (
    <View style={styles.block}>
      <Text style={styles.label}>
        {label}
        {required ? " *" : ""}
        {field.unit ? ` (${field.unit})` : ""}
      </Text>
      <TextInput
        style={[styles.input, multiline && styles.textarea]}
        value={value != null ? String(value) : ""}
        multiline={multiline}
        keyboardType={numeric ? "numeric" : "default"}
        onChangeText={(text) => {
          if (numeric) {
            onChange(text === "" ? "" : Number(text));
          } else {
            onChange(text);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 8 },
  hint: { color: "#64748b", fontSize: 13 },
  title: { color: "#166534", fontSize: 14, fontWeight: "700" },
  block: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { color: "#0f172a", fontSize: 13, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#fff",
    fontSize: 14,
  },
  textarea: { minHeight: 88, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#fff",
  },
  chipActive: { borderColor: "#166534", backgroundColor: "#166534" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#0f172a" },
  chipTextActive: { color: "#fff" },
});
