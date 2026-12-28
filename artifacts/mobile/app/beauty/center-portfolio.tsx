import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { NativePhotoField } from "@/components/media/NativePhotoField";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  createBeautyPortfolioItem,
  deleteBeautyPortfolioItem,
  fetchMyBeautyBusiness,
} from "@/lib/beautyApi";
import { isHttpsImageUrl } from "@/lib/nativePhotoPicker";
import { beautyTheme as T } from "@/lib/beautyTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type PortfolioItem = {
  id: number;
  title?: string;
  description?: string;
  mediaUrl?: string;
  mediaType?: string;
  status?: string;
};

export default function BeautyCenterPortfolioScreen() {
  const { t, tx } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const businessId = Number(params.businessId);

  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!Number.isFinite(businessId) || businessId <= 0) {
      setError(t("beauty_notFound"));
      return;
    }
    setError(null);
    const data = await fetchMyBeautyBusiness(businessId, { token });
    setItems((data.portfolio || []) as PortfolioItem[]);
  }, [businessId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load()
        .catch((e: Error) => setError(e.message || t("beauty_loadError")))
        .finally(() => setLoading(false));
    }, [load, t]),
  );

  const portfolioStats = useMemo(() => {
    const published = items.filter((i) => i.status === "published").length;
    const withMedia = items.filter((i) => i.mediaUrl).length;
    return { total: items.length, published, withMedia, draft: items.length - published };
  }, [items]);

  async function publish() {
    if (!token) return;
    const mediaUrl = photos.find(isHttpsImageUrl);
    if (!mediaUrl) {
      setPhotoError(true);
      setError(t("beauty_portfolioImageRequired") || "At least one portfolio photo is required.");
      return;
    }
    setSaving(true);
    setError(null);
    setPhotoError(false);
    try {
      await createBeautyPortfolioItem(
        businessId,
        {
          title: title.trim() || t("beauty_portfolioDefaultTitle") || "Work sample",
          description: description.trim(),
          mediaType: "photo",
          mediaUrl,
          status: "published",
        },
        { token },
      );
      setTitle("");
      setDescription("");
      setPhotos([]);
      await load();
    } catch (e: any) {
      setError(e?.message || t("beauty_saveFailed"));
    } finally {
      setSaving(false);
    }
  }

  function confirmRemoveItem(item: PortfolioItem) {
    Alert.alert(
      tx("beauty_deletePortfolioConfirm", "Delete portfolio photo?"),
      item.title || tx("beauty_portfolioDefaultTitle", "Work sample"),
      [
        { text: tx("common_cancel", "Cancel"), style: "cancel" },
        {
          text: tx("common_delete", "Delete"),
          style: "destructive",
          onPress: () => {
            void (async () => {
              if (!token) return;
              try {
                await deleteBeautyPortfolioItem(businessId, item.id, { token });
                setItems((prev) => prev.filter((x) => x.id !== item.id));
              } catch (e: any) {
                setError(e?.message || t("beauty_saveFailed"));
              }
            })();
          },
        },
      ],
    );
  }

  if (!Number.isFinite(businessId) || businessId <= 0) {
    return (
      <BeautyShell title={t("beauty_portfolio") || "Portfolio"} scroll>
        <Text style={styles.muted}>{t("beauty_notFound")}</Text>
        <Pressable testID="auto-center-portfolio-14f24f1a" style={styles.primaryBtn} onPress={() => router.push("/beauty/center" as any)}>
          <Text style={styles.primaryBtnText}>{t("beauty_tabCenter")}</Text>
        </Pressable>
      </BeautyShell>
    );
  }

  return (
    <BeautyShell
      title={t("beauty_portfolio") || "Portfolio"}
      subtitle={t("beauty_portfolioManage") || "Hairstyle & haircut models"}
      scroll={false}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
      >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load()
                .catch((e: Error) => setError(e.message))
                .finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_portfolio") || "Portfolio"}</Text>
          <Text style={styles.heroTitle}>{t("beauty_portfolio") || "Portfolio"}</Text>
          <Text style={styles.heroSub}>{t("beauty_portfolioManage") || "Hairstyle & haircut models"}</Text>
        </LinearGradient>

        {!loading ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{portfolioStats.total}</Text>
              <Text style={styles.statLabel}>{t("beauty_portfolio") || "Items"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{portfolioStats.published}</Text>
              <Text style={styles.statLabel}>{t("beauty_publish") || "Published"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{portfolioStats.withMedia}</Text>
              <Text style={styles.statLabel}>{t("beauty_portfolioPhoto") || "With photo"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{portfolioStats.draft}</Text>
              <Text style={styles.statLabel}>{t("beauty_draft") || "Other"}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.form}>
          <Text style={styles.label}>{t("beauty_addPortfolio") || "Add model / gallery photo"}</Text>
          <TextInput
            style={styles.input}
            value={title}
            onChangeText={setTitle}
            placeholder={t("beauty_portfolioTitle") || "Title (e.g. Box braids)"}
            placeholderTextColor={T.muted}
          />
          <TextInput
            style={[styles.input, { minHeight: 72 }]}
            value={description}
            onChangeText={setDescription}
            placeholder={t("beauty_portfolioDesc") || "Description"}
            placeholderTextColor={T.muted}
            multiline
          />
          <NativePhotoField
            token={token}
            value={photos}
            onChange={(urls) => {
              setPhotos(urls);
              if (urls.length) setPhotoError(false);
            }}
            max={1}
            allowsEditing
            required
            showError={photoError}
            label={t("beauty_portfolioPhoto") || "Model photo"}
            helpText={t("beauty_portfolioPhotoHelp") || "Required. Gallery or camera."}
            testID="beauty-portfolio-photo"
          />
          <Pressable testID="auto-center-portfolio-542cbcba" style={[styles.btn, saving && { opacity: 0.6 }]} disabled={saving} onPress={() => void publish()}>
            {saving ? <ActivityIndicator color={T.white} /> : <Text style={styles.btnText}>{t("beauty_publish") || "Publish"}</Text>}
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : items.length === 0 ? (
          <Text style={styles.muted}>{t("beauty_noPortfolio") || "No portfolio photos yet."}</Text>
        ) : (
          <>
            <Text style={styles.sectionLabel}>{t("beauty_portfolio") || "Gallery"}</Text>
            {items.map((item) => (
            <View key={item.id} style={styles.card}>
              {item.mediaUrl ? <Image source={{ uri: item.mediaUrl }} style={styles.media} resizeMode="cover" /> : null}
              <Text style={styles.title}>{item.title || t("beauty_portfolioDefaultTitle") || "Work sample"}</Text>
              {item.description ? <Text style={styles.muted}>{item.description}</Text> : null}
              <Pressable testID="auto-center-portfolio-10395d6f" style={styles.outlineBtn} onPress={() => confirmRemoveItem(item)}>
                <Text style={styles.outlineBtnText}>{t("nativePhoto_remove") || "Remove"}</Text>
              </Pressable>
            </View>
          ))}
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: "#FFFFFF" },
  heroSub: { fontSize: 13, color: MINT, marginTop: 6, fontWeight: "600" },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 16 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  sectionLabel: {
    marginBottom: 6,
    marginLeft: 4,
    fontWeight: "800",
    fontSize: 11,
    color: "#64748B",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  form: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  label: { fontWeight: "800", color: T.ink, fontSize: 14 },
  input: {
    backgroundColor: MINT,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: T.ink,
  },
  btn: {
    backgroundColor: FOREST,
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  primaryBtn: {
    marginTop: 8,
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: T.white, fontWeight: "800" },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 8,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  media: { width: "100%", height: 180, borderRadius: 12, backgroundColor: MINT },
  title: { fontWeight: "800", color: T.ink },
  muted: { color: T.muted, fontSize: 13 },
  err: { color: "#b91c1c", marginTop: 12 },
  outlineBtn: {
    alignSelf: "flex-start",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  outlineBtnText: { fontWeight: "800", color: T.ink, fontSize: 12 },
});
