import { useMemo } from "react";
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { formLabel, formOptionLabel, translateOr } from "@/lib/i18nLabel";
import {
  getServicesFormSchema,
  type ServicesFormField,
  type ServicesFormPurpose,
} from "@/lib/servicesFormSchemas";

type Props = {
  hiddenKeys?: string[];
  categorySlug: string;
  purpose: ServicesFormPurpose;
  values: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
};

function isVisible(field: ServicesFormField, values: Record<string, unknown>): boolean {
  if (!field.when) return true;
  const raw = values[field.when.field];
  const equals = field.when.equals;
  if (Array.isArray(equals)) return equals.includes(String(raw));
  return raw === equals || String(raw) === String(equals);
}

export function ServicesDynamicForm({ hiddenKeys, categorySlug, purpose, values, onChange }: Props) {
  const { t: lookup } = useLanguage();
  const t = (key: string) => {
    const text = lookup(key);
    return text === key ? "" : text;
  };
  const schema = useMemo(
    () => (categorySlug ? getServicesFormSchema(categorySlug, purpose) : null),
    [categorySlug, purpose],
  );

  if (!schema) {
    return (
      <Text style={styles.hint}>
        {translateOr(t, "services_selectCategoryForForm", "Select an official category to load the form.")}
      </Text>
    );
  }

  function setField(key: string, value: unknown) {
    onChange({ ...values, [key]: value });
  }

  return (
    <View style={styles.wrap} testID={`services-dynamic-form-${purpose}`}>
      <Text style={styles.title}>
        {translateOr(t, schema.titleKey.replace(/\./g, "_"), `${purpose} · ${categorySlug}`)}
      </Text>
      {schema.fields.filter((f) => !hiddenKeys?.includes(f.key) && isVisible(f, values)).map((field) => (
        <FieldControl
          key={field.key}
          field={field}
          value={values[field.key]}
          onChange={(v) => setField(field.key, v)}
        />
      ))}
    </View>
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
  const { t } = useLanguage();
  const label = formLabel(t, field.labelKey, field.key);
  const required = !!field.required;

  if (field.type === "boolean") {
    return (
      <View style={styles.row}>
        <Text style={styles.label}>
          {label}
          {required ? " *" : ""}
        </Text>
        <Switch
          value={value === true || value === "true"}
          onValueChange={onChange}
        />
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

  if (field.type === "select" || field.type === "pricing_model") {
    const options =
      field.type === "pricing_model"
        ? ["fixed", "hourly", "starting", "quote", "per_project", "per_unit", "packages"]
        : (field.options || []).map((o) => o.value);
    return (
      <View style={styles.block}>
        <Text style={styles.label}>
          {label}
          {required ? " *" : ""}
        </Text>
        <View style={styles.chips}>
          {options.map((opt) => {
            const active = String(value || "") === opt;
            return (
              <Pressable
                key={opt}
                onPress={() => onChange(opt)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {formOptionLabel(t, `services_form_opt_${opt}`, opt)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  const multiline = field.type === "textarea";
  const keyboardType =
    field.type === "number" || field.type === "currency_amount" ? "numeric" : "default";

  return (
    <View style={styles.block}>
      <Text style={styles.label}>
        {label}
        {required ? " *" : ""}
      </Text>
      <TextInput
        style={[styles.input, multiline && styles.textarea]}
        value={value != null ? String(value) : ""}
        multiline={multiline}
        keyboardType={keyboardType as any}
        onChangeText={(txt) => {
          if (field.type === "number" || field.type === "currency_amount") {
            onChange(txt === "" ? "" : Number(txt));
          } else {
            onChange(txt);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, marginTop: 8 },
  title: { fontSize: 14, fontWeight: "700", color: "#1B5E3B" },
  hint: { fontSize: 13, color: "#64748B" },
  block: { gap: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontSize: 13, fontWeight: "600", color: "#0F172A" },
  input: {
    borderWidth: 1,
    borderColor: "#D1E7DB",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: "#fff",
  },
  textarea: { minHeight: 88, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#D1E7DB",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#fff",
  },
  chipActive: { backgroundColor: "#2F8F5B", borderColor: "#2F8F5B" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#0F172A" },
  chipTextActive: { color: "#fff" },
});
