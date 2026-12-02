import * as ImagePicker from "expo-image-picker";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { createAutopartsRequest } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsRequestScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketplaceCountry } = useMarketplace();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    vehicleMake: "",
    vehicleModel: "",
    vehicleYear: "",
    engine: "",
    preferredCondition: "",
    oemNumber: "",
    city: "",
    country: user?.country || marketplaceCountry || "",
  });

  async function pickPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setError(t("autoparts_photosDenied") || "Photo library permission denied.");
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
      allowsMultipleSelection: true,
      selectionLimit: 4,
    });
    if (picked.canceled || !picked.assets?.length) return;
    setPhotoNote(
      `${picked.assets.length} ${t("autoparts_photosSelected") || "photo(s) selected for this request"}`,
    );
  }

  async function submit() {
    if (!form.title.trim()) {
      setError(t("autoparts_partNeeded") || "Part name is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createAutopartsRequest(
        {
          title: form.title.trim(),
          description: form.description.trim() || null,
          vehicleMake: form.vehicleMake.trim() || null,
          vehicleModel: form.vehicleModel.trim() || null,
          vehicleYear: form.vehicleYear ? Number(form.vehicleYear) : null,
          engine: form.engine.trim() || null,
          preferredCondition: form.preferredCondition.trim() || null,
          oemNumber: form.oemNumber.trim() || null,
          city: form.city.trim() || null,
          country: form.country.trim() || null,
        },
        { token },
      );
      router.push("/autoparts/offers" as any);
    } catch (e: any) {
      setError(e?.message || "Error");
    } finally {
      setBusy(false);
    }
  }

  const fields: Array<[keyof typeof form, string]> = [
    ["title", t("autoparts_partNeeded") || "Part name"],
    ["vehicleMake", t("autoparts_make") || "Make"],
    ["vehicleModel", t("autoparts_model") || "Model"],
    ["vehicleYear", t("autoparts_year") || "Year"],
    ["engine", t("autoparts_engine") || "Engine"],
    ["preferredCondition", t("autoparts_condition") || "Preferred condition"],
    ["oemNumber", t("autoparts_oem") || "OEM"],
    ["city", t("autoparts_city") || "City"],
    ["country", t("autoparts_country") || "Country"],
  ];

  return (
    <AutopartsShell title={t("autoparts_requestPart") || "Request a Part"}>
      {fields.map(([key, placeholder]) => (
        <TextInput
          key={key}
          style={styles.input}
          value={form[key]}
          onChangeText={(v) => setForm((f) => ({ ...f, [key]: v }))}
          placeholder={placeholder}
          placeholderTextColor={T.muted}
          keyboardType={key === "vehicleYear" ? "number-pad" : "default"}
        />
      ))}
      <TextInput
        style={[styles.input, { height: 80 }]}
        value={form.description}
        onChangeText={(v) => setForm((f) => ({ ...f, description: v }))}
        placeholder={t("autoparts_description") || "Description"}
        placeholderTextColor={T.muted}
        multiline
      />
      <Pressable style={styles.secondary} onPress={() => void pickPhoto()}>
        <Text style={styles.secondaryText}>
          {photoNote || t("autoparts_productPhotos") || "Add photos"}
        </Text>
      </Pressable>
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Pressable style={styles.btn} disabled={busy} onPress={() => void submit()} testID="autoparts-request-submit">
        <Text style={styles.btnText}>{busy ? "…" : t("autoparts_submitRequest") || "Submit request"}</Text>
      </Pressable>
      <View style={{ height: 8 }} />
      <Pressable onPress={() => router.push("/autoparts/offers" as any)}>
        <Text style={styles.link}>{t("autoparts_myRequests") || "My requests"} →</Text>
      </Pressable>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 8,
    color: T.ink,
  },
  secondary: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.blushSoft,
    paddingVertical: 12,
    alignItems: "center",
    marginBottom: 8,
  },
  secondaryText: { color: T.green, fontWeight: "800", fontSize: 12 },
  btn: {
    backgroundColor: T.greenSoft,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 8,
  },
  btnText: { color: T.white, fontWeight: "800" },
  link: { color: T.greenSoft, fontWeight: "800", textAlign: "center" },
  err: { color: "#B91C1C", marginBottom: 8 },
});
