import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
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
  const [photos, setPhotos] = useState<string[]>([]);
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
          photos,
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
      <NativePhotoField
        token={token}
        value={photos}
        onChange={setPhotos}
        max={4}
        multiple
        label={t("autoparts_productPhotos") || "Add photos"}
        addLabel={t("nativePhoto_addMany") || "Add Photos"}
        helpText={`${photos.length}/4`}
        testID="autoparts-request-photos"
      />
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
