import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createDigitalPortfolioProject,
  deleteDigitalPortfolioProject,
  fetchDigitalProviderPortfolio,
  updateDigitalPortfolioProject,
  type DigitalPortfolioProject,
} from "@/lib/digitalServicesApi";
import { useScreenText } from "@/hooks/useScreenText";

const C = {
  green: "#00583B",
  ink: "#101020",
  muted: "#545866",
  border: "#DFE5E3",
  white: "#FFFFFF",
  soft: "#E1F5EB",
};

export default function ProviderPortfolioManageScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [projects, setProjects] = useState<DigitalPortfolioProject[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!token || !user?.id) return;
    const list = await fetchDigitalProviderPortfolio(Number(user.id), { token });
    setProjects(list);
  }, [token, user?.id]);

  useEffect(() => {
    setLoading(true);
    void load()
      .catch(() => setProjects([]))
      .finally(() => setLoading(false));
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setImages([]);
  }

  function startEdit(p: DigitalPortfolioProject) {
    setEditingId(p.id);
    setTitle(p.title || "");
    setDescription(p.description || "");
    setImages(p.images || []);
  }

  async function onSave() {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    if (!title.trim() && images.length === 0) {
      Alert.alert(
        t("common_error") || "Error",
        t("services_portfolioRequired") || "Add a title or at least one photo.",
      );
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateDigitalPortfolioProject(
          editingId,
          { title: title.trim(), description: description.trim(), images },
          { token },
        );
      } else {
        await createDigitalPortfolioProject(
          { title: title.trim(), description: description.trim(), images },
          { token },
        );
      }
      resetForm();
      await load();
      Alert.alert(t("common_saved") || "Saved", t("services_portfolioSaved") || "Portfolio updated.");
    } catch (e: any) {
      Alert.alert(t("common_error") || "Error", e?.message || tr("Save failed"));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id: number) {
    if (!token) return;
    Alert.alert(
      t("common_delete") || "Delete",
      t("services_portfolioDeleteConfirm") || "Delete this project?",
      [
        { text: t("common_cancel") || "Cancel", style: "cancel" },
        {
          text: t("common_delete") || "Delete",
          style: "destructive",
          onPress: () => {
            void (async () => {
              try {
                await deleteDigitalPortfolioProject(id, { token });
                if (editingId === id) resetForm();
                await load();
              } catch (e: any) {
                Alert.alert(t("common_error") || "Error", e?.message || tr("Delete failed"));
              }
            })();
          },
        },
      ],
    );
  }

  if (!token) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <Text style={styles.gate}>{t("services_loginToManageGigs") || "Sign in"}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]} testID="provider-portfolio-screen">
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back")} onPress={() => router.back()} hitSlop={8}>
          <Feather name="arrow-left" size={20} color={C.white} />
        </Pressable>
        <Text style={styles.headerTitle}>
          {t("services_managePortfolio") || "Gérer mon portfolio"}
        </Text>
        <View style={{ width: 28 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={C.green} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 14 }}>
          <Text style={styles.section}>
            {editingId
              ? t("services_editPortfolio") || "Modifier une réalisation"
              : t("services_addPortfolioProject") || "Ajouter une réalisation"}
          </Text>

          <Text style={styles.label}>{t("services_projectTitle") || "Titre"}</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholderTextColor={C.muted}
            testID="portfolio-title"
          />

          <Text style={styles.label}>{t("services_portfolioDescription") || "Description"}</Text>
          <TextInput
            style={[styles.input, styles.area]}
            value={description}
            onChangeText={setDescription}
            multiline
            placeholderTextColor={C.muted}
            testID="portfolio-description"
          />

          <NativePhotoField
            token={token}
            label={t("services_portfolioPhotos") || "Photos"}
            value={images}
            onChange={setImages}
            max={8}
            multiple
            testID="portfolio-photos"
          />

          <Pressable
            style={styles.save}
            onPress={() => void onSave()}
            disabled={saving}
            testID="portfolio-save"
          >
            {saving ? (
              <ActivityIndicator color={C.white} />
            ) : (
              <Text style={styles.saveText}>{t("common_save") || "Enregistrer"}</Text>
            )}
          </Pressable>

          {editingId ? (
            <Pressable style={styles.cancel} onPress={resetForm}>
              <Text style={styles.cancelText}>{t("common_cancel") || "Annuler"}</Text>
            </Pressable>
          ) : null}

          <Text style={[styles.section, { marginTop: 8 }]}>
            {t("services_tabPortfolio") || "Portfolio"}
          </Text>
          {projects.length === 0 ? (
            <Text style={styles.empty}>{t("services_noPortfolio") || "Aucun portfolio pour le moment."}</Text>
          ) : (
            projects.map((p) => (
              <View key={p.id} style={styles.card} testID={`portfolio-item-${p.id}`}>
                <Text style={styles.cardTitle}>{p.title || t("services_untitledProject") || "Untitled"}</Text>
                {p.description ? <Text style={styles.cardDesc} numberOfLines={2}>{p.description}</Text> : null}
                <Text style={styles.cardMeta}>{p.images.length} {tr("photo(s)")}</Text>
                <View style={styles.cardActions}>
                  <Pressable onPress={() => startEdit(p)}>
                    <Text style={styles.link}>{t("common_edit") || "Modifier"}</Text>
                  </Pressable>
                  <Pressable onPress={() => void onDelete(p.id)}>
                    <Text style={styles.danger}>{t("common_delete") || "Supprimer"}</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.white },
  header: {
    backgroundColor: C.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  headerTitle: { color: C.white, fontSize: 17, fontWeight: "800" },
  section: { fontSize: 16, fontWeight: "900", color: C.ink },
  label: { fontSize: 13, fontWeight: "800", color: C.muted },
  input: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: C.ink,
  },
  area: { minHeight: 90, textAlignVertical: "top" },
  save: {
    backgroundColor: C.green,
    borderRadius: 12,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  saveText: { color: C.white, fontWeight: "800" },
  cancel: {
    borderRadius: 12,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.border,
  },
  cancelText: { color: C.ink, fontWeight: "700" },
  card: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 14,
    padding: 12,
    gap: 4,
    backgroundColor: C.white,
  },
  cardTitle: { fontSize: 15, fontWeight: "800", color: C.ink },
  cardDesc: { fontSize: 13, color: C.muted },
  cardMeta: { fontSize: 12, color: C.muted, marginTop: 4 },
  cardActions: { flexDirection: "row", gap: 16, marginTop: 8 },
  link: { color: C.green, fontWeight: "800" },
  danger: { color: "#b91c1c", fontWeight: "800" },
  empty: { color: C.muted, textAlign: "center", paddingVertical: 20 },
  gate: { padding: 40, textAlign: "center", color: C.muted },
});
