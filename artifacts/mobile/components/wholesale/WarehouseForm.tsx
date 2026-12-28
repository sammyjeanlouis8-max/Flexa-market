import { Feather } from "@expo/vector-icons";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  StyleSheet,
  useColorScheme,
  ActivityIndicator,
  Alert,
  Platform,
  type ScrollView,
} from "react-native";
import {
  ensureFocusedInputVisible,
  KeyboardAwareScrollViewCompat,
} from "@/components/KeyboardAwareScrollViewCompat";
import { CountryPicker } from "@/components/wholesale/CountryPicker";
import {
  WarehouseAddressInput,
  type WarehouseAddress,
} from "@/components/wholesale/WarehouseAddressInput";
import { useAuth } from "@/context/AuthContext";
import { warehouseCountryCatalog } from "@/lib/warehouseCountries";
import {
  resolveWarehouseAddress,
  searchWarehouseAddresses,
} from "@/lib/wholesaleApi";
import { validateWarehouse } from "@/lib/wholesaleWarehouseValidation";
import {
  clearWarehouseDraft,
  isOfflineSaveError,
  readWarehouseDraft,
  warehouseDraftHasContent,
  writeWarehouseDraft,
} from "@/lib/warehouseDraft";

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
  postalCode?: string;
  latitude?: string;
  longitude?: string;
  placeId?: string;
  addressSource?: "manual" | "suggestion";
  addressVisibility?: "public" | "private";
  warehouseType?: "commercial" | "private";
};

type Props = {
  initial: WarehouseFormData;
  orange: string;
  t: (key: string) => string;
  onSave: (data: WarehouseFormData) => Promise<void>;
  onPick: (type: "logo" | "cover" | "gallery") => Promise<string[]>;
  onCancel: () => void;
  /** When true, confirm before clearing an existing address after a country change. */
  confirmCountryChange?: boolean;
  /** Optional country selector replaces the country TextInput. */
  countryField?: (value: string, setCountry: (value: string) => void) => React.ReactNode;
  /** Local draft slot, for example "create" or "edit-12". */
  draftSlot?: string;
  draftUserId?: number | string;
};

function hasLocationDetails(form: WarehouseFormData): boolean {
  return Boolean(
    form.address?.trim() ||
      form.city?.trim() ||
      form.region?.trim() ||
      form.postalCode?.trim() ||
      form.latitude?.trim() ||
      form.longitude?.trim(),
  );
}

function clearedLocation(previous: WarehouseFormData, country: string): WarehouseFormData {
  return {
    ...previous,
    country,
    city: "",
    region: "",
    postalCode: "",
    address: "",
    latitude: "",
    longitude: "",
    placeId: "",
    addressSource: "manual",
  };
}

export function WarehouseForm({
  initial,
  orange,
  t,
  onSave,
  onPick,
  onCancel,
  confirmCountryChange = false,
  countryField,
  draftSlot,
  draftUserId,
}: Props) {
  const { token } = useAuth();
  const draftReady = useRef(!draftSlot);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const [draftNote, setDraftNote] = useState("");
  const scheme = useColorScheme();
  const dark = scheme === "dark";
  const placeholderColor = dark ? "#D1D5DB" : "#4B5563";
  const labelColor = dark ? "#F3F4F6" : "#333333";
  const inputStyle = [
    styles.input,
    dark ? { backgroundColor: "#1F2937", borderColor: "#4B5563", color: "#F9FAFB" } : null,
  ];
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const supportedCountries = useMemo(() => warehouseCountryCatalog(t), [t]);

  function focusField(fieldRef: React.RefObject<TextInput | null>) {
    ensureFocusedInputVisible(scrollRef, contentRef, fieldRef);
  }

  useEffect(() => {
    if (!draftSlot) return;
    let cancelled = false;
    void readWarehouseDraft(draftUserId, draftSlot).then((draft) => {
      if (cancelled) return;
      if (draft && warehouseDraftHasContent(draft)) {
        setForm({
          ...initial,
          ...draft,
          photos: Array.isArray(draft.photos) ? draft.photos : [],
        });
        setDraftNote(
          t("wholesale_warehouseDraftRestored") || "Warehouse draft restored.",
        );
      }
      draftReady.current = true;
    });
    return () => {
      cancelled = true;
    };
  }, [draftSlot, draftUserId]);

  useEffect(() => {
    if (!draftSlot || !draftReady.current) return;
    const timer = setTimeout(() => {
      void writeWarehouseDraft(draftUserId, draftSlot, form);
    }, 200);
    return () => clearTimeout(timer);
  }, [form, draftSlot, draftUserId]);

  const fields = ["name", "country", "address", "email", "phone"] as const;

  const warehouseAddress: WarehouseAddress = {
    country: form.country,
    address: form.address,
    postalCode: form.postalCode || "",
    city: form.city,
    region: form.region || "",
    latitude: form.latitude ? Number(form.latitude) : null,
    longitude: form.longitude ? Number(form.longitude) : null,
    placeId: form.placeId || null,
    addressSource: form.addressSource === "suggestion" ? "suggestion" : "manual",
  };

  function applyCountry(country: string) {
    if (country === form.country) return;
    const commit = () => setForm((previous) => clearedLocation(previous, country));
    if (confirmCountryChange && hasLocationDetails(form)) {
      const title =
        t("wholesale_confirmCountryChange") || "Change country?";
      const body =
        t("wholesale_confirmCountryChangeBody") ||
        "Changing the country clears the current city, region, and address.";
      if (Platform.OS === "web" && typeof window !== "undefined") {
        if (window.confirm(`${title}\n\n${body}`)) commit();
        return;
      }
      Alert.alert(title, body, [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        { text: t("common_confirm") || t("common_ok") || "OK", onPress: commit },
      ]);
      return;
    }
    commit();
  }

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
      if (draftSlot) await clearWarehouseDraft(draftUserId, draftSlot);
    } catch (err) {
      if (draftSlot) await writeWarehouseDraft(draftUserId, draftSlot, form);
      if (isOfflineSaveError(err)) {
        setError(
          t("wholesale_warehouseDraftKept") ||
            "Connection lost. The warehouse was kept as a draft.",
        );
        return;
      }
      const message = err instanceof Error ? err.message : "";
      const translated = message ? t(`wholesale_${message}`) : "";
      setError(
        translated && translated !== `wholesale_${message}` && translated !== message
          ? translated
          : message && !/^Could not /.test(message)
            ? message
            : t("wholesale_saveFailed") || t("wholesale.saveFailed") || "Save failed",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAwareScrollViewCompat
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={styles.content}
      bottomOffset={56}
      testID="wholesale-warehouse-form"
    >
      <View
        ref={contentRef}
        collapsable={false}
        style={[styles.card, dark ? { backgroundColor: "#111827" } : null]}
      >
        {draftNote ? (
          <Text style={[styles.label, { color: labelColor }]} testID="wholesale-warehouse-draft-restored">
            {draftNote}
          </Text>
        ) : null}
        <Text style={[styles.label, { color: labelColor }]}>
          {t("wholesale_addCover") || "Add cover"}
        </Text>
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

        <Text style={[styles.label, { color: labelColor }]}>
          {t("wholesale_addLogo") || "Logo"}
        </Text>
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
          if (field === "country") {
            if (countryField) {
              return (
                <View key={field} style={styles.field}>
                  {countryField(form.country, applyCountry)}
                </View>
              );
            }
            return (
              <CountryPicker
                key={field}
                countries={supportedCountries}
                value={form.country}
                orange={orange}
                t={t}
                disabled={busy}
                onChange={applyCountry}
              />
            );
          }
          if (field === "address") {
            return (
              <WarehouseAddressInput
                key={field}
                value={warehouseAddress}
                orange={orange}
                disabled={busy}
                t={t}
                onChange={(next) =>
                  setForm((previous) => ({
                    ...previous,
                    address: next.address,
                    postalCode: next.postalCode,
                    city: next.city,
                    region: next.region,
                    latitude: next.latitude != null ? String(next.latitude) : "",
                    longitude: next.longitude != null ? String(next.longitude) : "",
                    placeId: next.placeId || "",
                    addressSource: next.addressSource,
                  }))
                }
                searchAddresses={(query, country, signal) =>
                  searchWarehouseAddresses(query, country, { token, signal })
                }
                resolveAddress={(id, country) => resolveWarehouseAddress(id, country, { token })}
              />
            );
          }
          return (
            <View key={field} style={styles.field}>
              <Text style={[styles.label, { color: labelColor }]}>
                {t(`wholesale_${field}`) || field} *
              </Text>
              <TextInput
                ref={field === "email" ? emailRef : field === "phone" ? phoneRef : undefined}
                editable={!busy}
                style={inputStyle}
                placeholderTextColor={placeholderColor}
                value={form[field]}
                autoCapitalize={field === "email" ? "none" : "sentences"}
                keyboardType={
                  field === "email" ? "email-address" : field === "phone" ? "phone-pad" : "default"
                }
                returnKeyType={field === "phone" ? "done" : "next"}
                blurOnSubmit={field === "phone"}
                onSubmitEditing={() => {
                  if (field === "email") phoneRef.current?.focus();
                  else if (field === "phone") void save();
                }}
                onFocus={() => {
                  if (field === "email") focusField(emailRef);
                  if (field === "phone") focusField(phoneRef);
                }}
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

        <Text style={[styles.label, { color: labelColor }]}>
          {t("wholesale_description") || "Warehouse description (optional)"}
        </Text>
        <TextInput
          editable={!busy}
          multiline
          style={[inputStyle, { minHeight: 80 }]}
          placeholder={t("wholesale_description") || "Warehouse description (optional)"}
          placeholderTextColor={placeholderColor}
          value={form.description}
          onChangeText={(description) =>
            setForm((previous) => ({
              ...previous,
              description,
            }))
          }
          testID="wholesale-warehouse-description"
        />

        <Text style={[styles.label, { color: labelColor, marginTop: 12 }]}>
          {t("wholesale_warehousePhotos") || "Warehouse photos"}
        </Text>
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
            style={styles.addPhotos}
            testID="wholesale-warehouse-gallery-add"
            accessibilityRole="button"
            accessibilityLabel={t("wholesale_addPhotos") || "Add photos"}
          >
            <Feather name="image" size={16} color="#FF7900" />
            <Text style={styles.addPhotosText}>{t("wholesale_addPhotos") || "Add photos"}</Text>
          </Pressable>
        </View>

        <Pressable
          disabled={busy}
          onPress={() =>
            setForm((previous) => ({
              ...previous,
              addressVisibility: previous.addressVisibility === "public" ? "private" : "public",
            }))
          }
          style={styles.touchTarget}
          testID="wholesale-warehouse-visibility"
        >
          <Text style={styles.label}>
            {(t("wholesale_addressVisibility") || "Address visibility") +
              ": " +
              (form.addressVisibility === "public"
                ? t("wholesale_visibilityPublic") || "Public"
                : t("wholesale_visibilityPrivate") || "Private")}
          </Text>
        </Pressable>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <View style={styles.actions}>
          <Pressable disabled={busy} onPress={onCancel} style={styles.touchTarget} testID="wholesale-warehouse-cancel">
            <Text style={{ color: dark ? "#F3F4F6" : "#222222", fontWeight: "600" }}>
              {t("common_cancel") || t("common.cancel") || "Cancel"}
            </Text>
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
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#F5F5F5",
  },
  content: {
    paddingBottom: 96,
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
  addPhotos: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#FF7900",
    backgroundColor: "#FFF4EC",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  addPhotosText: {
    color: "#C2410C",
    fontSize: 13,
    fontWeight: "700",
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
