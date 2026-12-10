import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { validateWarehouse } from "@/lib/wholesaleWarehouseValidation";

export type WarehouseFormData = {
  name: string;
  country: string;
  city: string;
  address: string;
  email: string;
  phone: string;
  logoUrl: string;
  coverImageUrl: string;
  description: string;
  photos: string[];
  region?: string;
  latitude?: string;
  longitude?: string;
};

type Props = {
  initial: WarehouseFormData;
  orange: string;
  t: (key: string) => string;
  onSave: (data: WarehouseFormData) => Promise<void>;
  onPick: (type: "logo" | "cover" | "gallery") => Promise<string[]>;
  onCancel: () => void;
  /** Optional country selector replaces the country TextInput. */
  countryField?: (value: string, setCountry: (value: string) => void) => React.ReactNode;
};

export function WarehouseForm({
  initial,
  orange,
  t,
  onSave,
  onPick,
  onCancel,
  countryField,
}: Props) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const fields = ["name", "country", "city", "address", "email", "phone"] as const;

  async function selectMedia(type: "logo" | "cover" | "gallery") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const urls = await onPick(type);
      if (!urls.length) return;
      setForm((previous) => {
        if (type === "gallery") {
          return {
            ...previous,
            photos: [...previous.photos, ...urls].slice(0, 12),
          };
        }
        return {
          ...previous,
          [type === "logo" ? "logoUrl" : "coverImageUrl"]: urls[0],
        };
      });
    } catch {
      setError(t("wholesale_uploadFailed") || t("wholesale.uploadFailed") || "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (busy) return;
    const validation = validateWarehouse(form as unknown as Record<string, unknown>);
    if (!validation.valid) {
      const code = Object.values(validation.errors)[0];
      setError(
        t(`wholesale_${code}`) ||
          t(`wholesale.${code}`) ||
          t(`wholesale_${String(code).toLowerCase()}`) ||
          String(code),
      );
      return;
    }

    setBusy(true);
    setError("");
    try {
      await onSave({
        ...form,
        ...validation.data,
      });
    } catch {
      setError(t("wholesale_saveFailed") || t("wholesale.saveFailed") || "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      testID="wholesale-warehouse-form"
    >
      <View style={styles.card}>
        <Pressable
          disabled={busy}
          onPress={() => selectMedia("cover")}
          style={styles.cover}
          testID="wholesale-warehouse-cover"
        >
          {form.coverImageUrl ? (
            <Image source={{ uri: form.coverImageUrl }} style={styles.fullImage} />
          ) : (
            <Text style={styles.placeholder}>{t("wholesale_addCover") || "Add cover"}</Text>
          )}
        </Pressable>

        <Pressable
          disabled={busy}
          onPress={() => selectMedia("logo")}
          style={styles.logo}
          testID="wholesale-warehouse-logo"
        >
          {form.logoUrl ? (
            <Image source={{ uri: form.logoUrl }} style={styles.fullImage} />
          ) : (
            <Text style={styles.placeholderSmall}>{t("wholesale_addLogo") || "Logo"}</Text>
          )}
        </Pressable>

        {fields.map((field) => {
          if (field === "country" && countryField) {
            return (
              <View key={field} style={styles.field}>
                <Text style={styles.label}>{t("wholesale_country") || "Country"} *</Text>
                {countryField(form.country, (value) =>
                  setForm((previous) => ({ ...previous, country: value })),
                )}
              </View>
            );
          }
          return (
            <View key={field} style={styles.field}>
              <Text style={styles.label}>
                {t(`wholesale_${field}`) || field} *
              </Text>
              <TextInput
                editable={!busy}
                style={styles.input}
                value={form[field]}
                autoCapitalize={field === "email" ? "none" : "sentences"}
                keyboardType={
                  field === "email" ? "email-address" : field === "phone" ? "phone-pad" : "default"
                }
                onChangeText={(value) =>
                  setForm((previous) => ({
                    ...previous,
                    [field]: value,
                  }))
                }
                testID={`wholesale-warehouse-${field}`}
              />
            </View>
          );
        })}

        <TextInput
          editable={!busy}
          multiline
          style={[styles.input, { minHeight: 80 }]}
          placeholder={t("wholesale_description") || "Description"}
          value={form.description}
          onChangeText={(description) =>
            setForm((previous) => ({
              ...previous,
              description,
            }))
          }
          testID="wholesale-warehouse-description"
        />

        <View style={styles.gallery}>
          {form.photos.map((url, index) => (
            <Pressable
              key={`${url}-${index}`}
              disabled={busy}
              onLongPress={() =>
                setForm((previous) => ({
                  ...previous,
                  photos: previous.photos.filter((_, i) => i !== index),
                }))
              }
            >
              <Image source={{ uri: url }} style={styles.thumbnail} />
            </Pressable>
          ))}
          <Pressable
            disabled={busy}
            onPress={() => selectMedia("gallery")}
            style={styles.thumbnail}
            testID="wholesale-warehouse-gallery-add"
          >
            <Text>+</Text>
          </Pressable>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actions}>
          <Pressable disabled={busy} onPress={onCancel} style={styles.touchTarget} testID="wholesale-warehouse-cancel">
            <Text>{t("common_cancel") || t("common.cancel") || "Cancel"}</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={save} style={styles.touchTarget} testID="wholesale-save-warehouse">
            <View style={[styles.button, { backgroundColor: orange }]}>
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>{t("common_save") || t("common.save") || "Save"}</Text>
              )}
            </View>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  content: {
    paddingBottom: 40,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    padding: 12,
  },
  cover: {
    height: 140,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#EEEEEE",
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    backgroundColor: "#EEEEEE",
    overflow: "hidden",
    marginTop: -24,
    marginLeft: 12,
    marginBottom: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  fullImage: {
    width: "100%",
    height: "100%",
  },
  placeholder: { color: "#666666", fontSize: 13, fontWeight: "600" },
  placeholderSmall: { color: "#666666", fontSize: 11, fontWeight: "600" },
  field: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 5,
    color: "#333333",
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#DDDDDD",
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: "#222222",
  },
  gallery: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginVertical: 12,
  },
  thumbnail: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: "#EEEEEE",
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 12,
  },
  touchTarget: {
    minHeight: 48,
    justifyContent: "center",
  },
  button: {
    height: 38,
    minWidth: 110,
    borderRadius: 9,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  error: {
    color: "#B91C1C",
    fontSize: 12,
    marginVertical: 8,
  },
});
