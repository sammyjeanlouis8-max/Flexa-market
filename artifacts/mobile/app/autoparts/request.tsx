import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput } from "react-native";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { createAutopartsRequest } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsRequestScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const [photos, setPhotos] = useState<string[]>([]);
  const [photosBlocked, setPhotosBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    make: "",
    model: "",
    year: "",
    oem: "",
    description: "",
  });

  async function submit() {
    if (photosBlocked || busy) return;
    if (!form.title.trim()) {
      setError(t("autoparts_requestTitleRequired") || "Title is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // API expects make/model/year/oem (not vehicleMake*).
      await createAutopartsRequest(
        {
          title: form.title.trim(),
          photos,
          make: form.make.trim() || undefined,
          model: form.model.trim() || undefined,
          year: form.year ? Number(form.year) : undefined,
          oem: form.oem.trim() || undefined,
          description: form.description.trim() || undefined,
          country: user?.country || marketCountry || undefined,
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

  return (
    <AutopartsShell title={t("autoparts_requestPart") || "Request a part"}>
      <TextInput
        style={styles.input}
        value={form.title}
        onChangeText={(v) => setForm((f) => ({ ...f, title: v }))}
        placeholder={t("autoparts_productTitle") || "Title"}
        placeholderTextColor={T.muted}
        testID="autoparts-request-title"
      />
      <TextInput
        style={styles.input}
        value={form.make}
        onChangeText={(v) => setForm((f) => ({ ...f, make: v }))}
        placeholder={t("autoparts_make") || "Make"}
        placeholderTextColor={T.muted}
      />
      <TextInput
        style={styles.input}
        value={form.model}
        onChangeText={(v) => setForm((f) => ({ ...f, model: v }))}
        placeholder={t("autoparts_model") || "Model"}
        placeholderTextColor={T.muted}
      />
      <TextInput
        style={styles.input}
        value={form.year}
        onChangeText={(v) => setForm((f) => ({ ...f, year: v }))}
        placeholder={t("autoparts_year") || "Year"}
        placeholderTextColor={T.muted}
        keyboardType="number-pad"
      />
      <TextInput
        style={styles.input}
        value={form.oem}
        onChangeText={(v) => setForm((f) => ({ ...f, oem: v }))}
        placeholder={t("autoparts_oem") || "OEM"}
        placeholderTextColor={T.muted}
      />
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
        onUploadBlockedChange={setPhotosBlocked}
        galleryOnly
        multiple
        max={10}
        label={t("autoparts_productPhotos") || "Photos"}
        testID="autoparts-request-photos"
      />
      {error ? <Text style={styles.err}>{error}</Text> : null}
      <Pressable
        testID="auto-request-f11e4a5b"
        style={styles.btn}
        disabled={busy || photosBlocked}
        onPress={() => void submit()}
      >
        <Text style={styles.btnText}>
          {busy ? "…" : t("autoparts_submitRequest") || "Submit request"}
        </Text>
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
  err: { color: "#B91C1C", marginBottom: 8 },
});
