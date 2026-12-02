import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { assistDigitalListing, createDigitalListing } from "@/lib/digitalServicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const DRAFT_KEY = (userId: number) => `flexa_digital_gig_draft_native_${userId}_v1`;

export default function DigitalServiceSellScreen() {
  const { t, lang } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form chrome is browsable without auth; save still requires sign-in (matches website).

  useEffect(() => {
    if (!user?.id) return;
    AsyncStorage.getItem(DRAFT_KEY(user.id))
      .then((raw) => {
        if (!raw) return;
        const d = JSON.parse(raw) as {
          title?: string;
          category?: string;
          description?: string;
          photos?: string[];
        };
        if (d.title) setTitle(d.title);
        if (d.category) setCategory(d.category);
        if (d.description) setDescription(d.description);
        if (d.photos?.length) setPhotos(d.photos);
      })
      .catch(() => undefined);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const timer = setTimeout(() => {
      AsyncStorage.setItem(
        DRAFT_KEY(user.id),
        JSON.stringify({ title, category, description, photos }),
      ).catch(() => undefined);
    }, 450);
    return () => clearTimeout(timer);
  }, [user?.id, title, category, description, photos]);

  async function onAi() {
    if (!token || !title.trim()) return;
    setAiBusy(true);
    setError(null);
    try {
      const data = await assistDigitalListing(
        `Title: ${title}\nCategory: ${category}\nNotes: ${description}`,
        String(lang || "en").slice(0, 2),
        { token },
      );
      const s = data.suggestion || {};
      if (s.title && !title.trim()) setTitle(String(s.title));
      if (s.description && !description.trim()) setDescription(String(s.description));
      if (s.category && !category.trim()) setCategory(String(s.category));
    } catch (e: any) {
      setError(e?.message || "AI unavailable — continue manually.");
    } finally {
      setAiBusy(false);
    }
  }

  async function onSave() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (!title.trim()) {
      setError("Service title is required.");
      return;
    }
    if (!photos.length) {
      setError("Upload at least one cover or portfolio photo.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await createDigitalListing(
        {
          title: title.trim(),
          description: description.trim(),
          category: category.trim() || undefined,
          coverImage: photos[0],
          gallery: photos.slice(1),
          language: String(lang || "en").slice(0, 2),
          country: user?.country || undefined,
          status: "draft",
        },
        { token },
      );
      if (user?.id) await AsyncStorage.removeItem(DRAFT_KEY(user.id)).catch(() => undefined);
      Alert.alert(
        "Draft saved",
        `Status: ${created.status}. Digital checkout remains disabled.`,
        [{ text: "OK", onPress: () => router.replace(`/services/digital/${created.id}` as any) }],
      );
    } catch (e: any) {
      setError(e?.message || "Could not create listing");
    } finally {
      setSaving(false);
    }
  }

  return (
    <ServicesShell title={t("services_createGig") || "Create gig"} scroll={false}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            Digital checkout is disabled. Saving creates a draft for discovery review.
          </Text>
        </View>

        <NativePhotoField
          token={token}
          value={photos}
          onChange={setPhotos}
          max={6}
          multiple
          required
          label="Cover & portfolio photos *"
        />

        <Pressable style={styles.aiBtn} disabled={aiBusy || !title.trim()} onPress={() => void onAi()}>
          {aiBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.aiText}>AI assist</Text>}
        </Pressable>

        <Text style={styles.label}>Service title *</Text>
        <TextInput value={title} onChangeText={setTitle} style={styles.input} placeholder="Title" placeholderTextColor={T.muted} />
        <Text style={styles.label}>Category (optional)</Text>
        <TextInput value={category} onChangeText={setCategory} style={styles.input} placeholder="Category" placeholderTextColor={T.muted} />
        <Text style={styles.label}>Description (optional)</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          style={[styles.input, { minHeight: 100, textAlignVertical: "top" }]}
          multiline
          placeholder="Description"
          placeholderTextColor={T.muted}
        />

        {error ? <Text style={styles.err}>{error}</Text> : null}

        <Pressable style={styles.save} disabled={saving} onPress={() => void onSave()} testID="digital-save-draft">
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.saveText}>Save draft listing</Text>
          )}
        </Pressable>
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: "#FEF3C7", borderRadius: 12, padding: 12, marginBottom: 12 },
  bannerText: { color: "#92400E", fontSize: 12, fontWeight: "600" },
  aiBtn: {
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginVertical: 10,
  },
  aiText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  label: { fontSize: 12, fontWeight: "800", color: T.muted, marginTop: 8, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: T.white,
    color: T.ink,
  },
  save: {
    marginTop: 16,
    backgroundColor: T.ink,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontWeight: "900" },
  err: { color: "#B91C1C", marginTop: 10, fontWeight: "700" },
});
