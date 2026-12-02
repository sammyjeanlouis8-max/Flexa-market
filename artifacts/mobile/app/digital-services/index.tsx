/**
 * Digital Services browse hub — catalog only; checkout gated.
 */
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchDigitalServiceCategories,
  fetchDigitalServiceListings,
  fetchDigitalServicesLaunch,
  type DigitalServiceCategory,
  type DigitalServiceListing,
  type DigitalServicesLaunch,
} from "@/lib/digitalServicesApi";
import { isDigitalServicesCheckoutEnabled } from "@/lib/digitalServicesAccess";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function DigitalServicesBrowseScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { token } = useAuth();
  const { t } = useLanguage();

  const [q, setQ] = useState("");
  const [categorySlug, setCategorySlug] = useState<string | null>(null);
  const [categories, setCategories] = useState<DigitalServiceCategory[]>([]);
  const [listings, setListings] = useState<DigitalServiceListing[]>([]);
  const [launch, setLaunch] = useState<DigitalServicesLaunch | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [launchInfo, cats, page] = await Promise.all([
        fetchDigitalServicesLaunch({ token }),
        fetchDigitalServiceCategories({ token }).catch(() => []),
        fetchDigitalServiceListings(
          {
            q: q.trim() || undefined,
            categorySlug: categorySlug || undefined,
            limit: 40,
          },
          { token },
        ),
      ]);
      setLaunch(launchInfo);
      setCategories(cats);
      setListings(page.listings);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("digital_loadError"));
      setListings([]);
    }
  }, [categorySlug, q, t, token]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const checkoutOff =
    launch != null ? !launch.checkoutEnabled : !isDigitalServicesCheckoutEnabled();

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.push("/services" as never)}
          style={styles.backBtn}
          hitSlop={8}
        >
          <Feather name="arrow-left" size={18} color={T.white} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>{t("digital_sectionDigital")}</Text>
          <Text style={styles.title}>{t("digital_browseTitle")}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 28, gap: 12 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
      >
        {checkoutOff ? (
          <View style={styles.gateBanner} testID="digital-checkout-disabled">
            <Feather name="lock" size={16} color="#9A3412" />
            <Text style={styles.gateText}>
              {launch?.note || t("digital_checkoutDisabled")}
            </Text>
          </View>
        ) : null}

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("digital_searchPlaceholder")}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() => void load()}
          />
          <Pressable style={styles.searchBtn} onPress={() => void load()}>
            <Text style={styles.searchBtnText}>{t("digital_search")}</Text>
          </Pressable>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Pressable
            style={[styles.chip, !categorySlug && styles.chipOn]}
            onPress={() => setCategorySlug(null)}
          >
            <Text style={[styles.chipText, !categorySlug && styles.chipTextOn]}>
              {t("digital_allCategories")}
            </Text>
          </Pressable>
          {categories.map((c) => {
            const on = categorySlug === c.slug;
            return (
              <Pressable
                key={c.id}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => setCategorySlug(c.slug)}
              >
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <View>
            <Text style={styles.err}>{error}</Text>
            <Pressable onPress={() => void load()}>
              <Text style={styles.retry}>{t("common_retry")}</Text>
            </Pressable>
          </View>
        ) : listings.length === 0 ? (
          <Text style={styles.empty}>{t("digital_empty")}</Text>
        ) : (
          listings.map((row) => (
            <Pressable
              key={row.id}
              style={styles.card}
              onPress={() => router.push(`/digital-services/${row.id}` as never)}
            >
              {row.coverImageUrl ? (
                <Image source={{ uri: row.coverImageUrl }} style={styles.cover} contentFit="cover" />
              ) : (
                <View style={[styles.cover, styles.coverEmpty]}>
                  <Feather name="monitor" size={22} color={T.green} />
                </View>
              )}
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {row.title}
                </Text>
                <Text style={styles.cardMeta} numberOfLines={1}>
                  {row.freelancer?.displayName || t("digital_freelancer")}
                  {row.avgRating ? ` · ★ ${Number(row.avgRating).toFixed(1)}` : ""}
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color={T.muted} />
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F8FAFC" },
  header: {
    backgroundColor: T.green,
    paddingHorizontal: 14,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "700" },
  title: { color: T.white, fontSize: 18, fontWeight: "900" },
  gateBanner: {
    flexDirection: "row",
    gap: 8,
    alignItems: "flex-start",
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  gateText: { flex: 1, color: "#9A3412", fontSize: 12, lineHeight: 17, fontWeight: "600" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchInput: { flex: 1, paddingVertical: 8, color: T.ink, fontSize: 14 },
  searchBtn: {
    backgroundColor: T.green,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  chips: { gap: 8, paddingVertical: 2 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipOn: { backgroundColor: T.green, borderColor: T.green },
  chipText: { fontSize: 12, fontWeight: "700", color: T.muted },
  chipTextOn: { color: T.white },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  cover: { width: 64, height: 64, borderRadius: 12 },
  coverEmpty: {
    backgroundColor: "rgba(15,92,58,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  cardMeta: { color: T.muted, fontSize: 12 },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#b91c1c", marginTop: 12 },
  retry: { color: T.accent, fontWeight: "800", marginTop: 8 },
});
