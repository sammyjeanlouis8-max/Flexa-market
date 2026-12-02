import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ServicesCategoryTile } from "@/components/services/ServicesCategoryTile";
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { SERVICES_HOME_CATEGORIES, SERVICES_PRIMARY_CATEGORIES } from "@/lib/servicesCategoriesCatalog";
import { fetchServicesBusinesses, fetchServicesLaunch, type ServicesBusiness } from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const country = user?.country || "HT";

  const load = useCallback(async () => {
    setError(null);
    try {
      await fetchServicesLaunch({ token }).catch(() => null);
      setRows(
        await fetchServicesBusinesses(
          { country, sortBy: "rating", limit: 12 },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
      setRows([]);
    }
  }, [token, country, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  function goDiscover() {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    router.push(`/services/discover${qs}` as any);
  }

  function callBiz(phone?: string | null) {
    if (!phone) return;
    void Linking.openURL(`tel:${phone}`);
  }

  return (
    <ServicesShell compactHeader scroll={false}>
      <ScrollView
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
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("services_searchPlaceholder") || "Search plumbing, electrical, cleaning…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={goDiscover}
          />
          <Pressable style={styles.discoverBtn} onPress={goDiscover}>
            <Text style={styles.discoverBtnText}>{t("services_tabDiscover") || "Search"}</Text>
          </Pressable>
        </View>

        <View style={styles.splitRow} testID="services-local-digital-split">
          <Pressable
            style={[styles.splitCard, styles.splitLocal]}
            onPress={goDiscover}
            testID="services-section-local"
          >
            <Feather name="map-pin" size={18} color={T.green} />
            <Text style={styles.splitTitle}>{t("services_sectionLocal") || "Local"}</Text>
            <Text style={styles.splitBody}>
              {t("services_sectionLocalHint") || "Pros & trades near you"}
            </Text>
          </Pressable>
          <Pressable
            style={[styles.splitCard, styles.splitDigital]}
            onPress={() => router.push("/digital-services" as any)}
            testID="services-section-digital"
          >
            <Feather name="monitor" size={18} color="#1D4ED8" />
            <Text style={[styles.splitTitle, { color: "#1E3A8A" }]}>
              {t("services_sectionDigital") || "Digital"}
            </Text>
            <Text style={styles.splitBody}>
              {t("services_sectionDigitalHint") || "Remote freelancers & gigs"}
            </Text>
          </Pressable>
        </View>

        <Pressable
          style={styles.safetyBanner}
          onPress={() => router.push("/services/safety" as any)}
          testID="services-hub-safety"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.safetyTitle}>{t("services_safetyCenter") || "Safety Center"}</Text>
            <Text style={styles.safetyBody}>
              {t("services_safetyHubHint") || "PINs, trusted contacts, incidents & emergency help"}
            </Text>
          </View>
          <View style={styles.safetyPill}>
            <Text style={styles.safetyPillText}>{t("services_tabSafety") || "Safety"}</Text>
          </View>
        </Pressable>

        <Pressable
          style={styles.hero}
          onPress={() => router.push("/services/discover" as any)}
          testID="services-hero-book"
        >
          <View style={styles.heroGlow} />
          <Text style={styles.heroEyebrow}>{t("services_hubTitle") || "Flexa Services"}</Text>
          <Text style={styles.heroTitle}>{t("services_bookAService") || "Book a Service"}</Text>
          <Text style={styles.heroBody}>
            {t("services_hubSubtitle") || "Local pros & trades near you — book or call in minutes."}
          </Text>
          <View style={styles.heroCta}>
            <Text style={styles.heroCtaText}>{t("services_bookNow") || "Book now"}</Text>
            <Feather name="arrow-right" size={16} color={T.white} />
          </View>
        </Pressable>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {t("services_localCategoriesTitle") ||
              t("services_categoriesTitle") ||
              "Local categories"}
          </Text>
          <Pressable onPress={() => router.push("/services/categories" as any)}>
            <Text style={styles.seeAll}>
              {(t("services_seeAll") || "See all") + ` (${SERVICES_PRIMARY_CATEGORIES.length})`}
            </Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          {SERVICES_HOME_CATEGORIES.map((c) => (
            <ServicesCategoryTile
              key={c.slug}
              href={c.href}
              labelKey={c.labelKey}
              glyph={c.glyph}
              color={c.color}
              testID={`services-cat-${c.slug}`}
            />
          ))}
        </View>

        <Pressable
          style={styles.viewAll}
          onPress={() => router.push("/services/categories" as any)}
          testID="services-view-all-categories"
        >
          <Text style={styles.viewAllText}>
            {t("services_viewAllCategories") || "View All Categories"}
          </Text>
          <Feather name="arrow-right" size={16} color={T.green} />
        </Pressable>

        <View style={[styles.sectionHead, { marginTop: 18 }]}>
          <Text style={styles.sectionTitle}>{t("services_topRated") || "Top rated"}</Text>
          <Pressable onPress={() => router.push("/services/discover" as any)}>
            <Text style={styles.seeAll}>{t("services_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <View>
            <Text style={styles.err}>{error}</Text>
            <Pressable onPress={() => void load()} style={styles.retry}>
              <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("services_emptyNearbyTitle") || t("services_emptyTitle")}</Text>
            <Text style={styles.emptyBody}>
              {t("services_emptyNearbyBody") || t("services_emptyBody") || "Nothing nearby yet."}
            </Text>
          </View>
        ) : (
          rows.slice(0, 6).map((r) => (
            <View key={r.id} style={styles.card}>
              <Pressable
                style={styles.cardRow}
                onPress={() => router.push(`/services/${r.id}` as any)}
              >
                <View style={styles.thumb}>
                  {r.coverUrl || r.logoUrl ? (
                    <Image
                      source={{ uri: (r.coverUrl || r.logoUrl) as string }}
                      style={styles.thumbImg}
                    />
                  ) : (
                    <Feather name="tool" size={22} color={T.green} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                    {r.openNow ? t("services_openNow") : t("services_closed")}
                    {` · ${r.city}, ${r.country}`}
                  </Text>
                </View>
              </Pressable>
              <View style={styles.cardActions}>
                <Pressable
                  style={[styles.actionBtn, styles.callBtn]}
                  onPress={() => callBiz(r.phone)}
                  disabled={!r.phone}
                >
                  <Feather name="phone" size={14} color={T.green} />
                  <Text style={styles.callText}>{t("services_call") || "Call"}</Text>
                </Pressable>
                <Pressable
                  style={[styles.actionBtn, styles.bookBtn]}
                  onPress={() => router.push(`/services/book?businessId=${r.id}` as any)}
                >
                  <Feather name="calendar" size={14} color={T.white} />
                  <Text style={styles.bookText}>{t("services_book") || "Book"}</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 14,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    fontSize: 13,
    color: T.ink,
  },
  discoverBtn: {
    backgroundColor: T.green,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 6,
  },
  discoverBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  splitRow: { flexDirection: "row", gap: 10, marginBottom: 12 },
  splitCard: {
    flex: 1,
    borderRadius: 14,
    padding: 14,
    gap: 4,
    borderWidth: 1,
  },
  splitLocal: {
    backgroundColor: "#F3FAF6",
    borderColor: "rgba(15,92,58,0.2)",
  },
  splitDigital: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
  },
  splitTitle: { fontSize: 14, fontWeight: "900", color: T.green, marginTop: 4 },
  splitBody: { fontSize: 11, color: T.muted, lineHeight: 15 },
  safetyBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFF7ED",
    borderColor: "#FDBA74",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  safetyTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  safetyBody: { fontSize: 12, color: T.muted, marginTop: 2, lineHeight: 16 },
  safetyPill: {
    backgroundColor: T.orange,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  safetyPillText: { color: T.white, fontWeight: "800", fontSize: 11 },
  hero: {
    borderRadius: 18,
    padding: 18,
    marginBottom: 18,
    backgroundColor: T.green,
    overflow: "hidden",
  },
  heroGlow: {
    position: "absolute",
    right: -40,
    top: -40,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: T.orange,
    opacity: 0.28,
  },
  heroEyebrow: { color: "rgba(255,255,255,0.75)", fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  heroTitle: { color: T.white, fontSize: 24, fontWeight: "900", marginTop: 4 },
  heroBody: { color: "rgba(255,255,255,0.85)", fontSize: 13, marginTop: 6, lineHeight: 18, maxWidth: "90%" },
  heroCta: {
    marginTop: 14,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.orange,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  heroCtaText: { color: T.white, fontWeight: "800", fontSize: 13 },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: "900", color: T.ink },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.accent },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  viewAll: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 2,
    borderColor: T.green,
    borderRadius: 999,
    paddingVertical: 12,
    backgroundColor: T.white,
  },
  viewAllText: { fontSize: 13, fontWeight: "800", color: T.green },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    marginTop: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  cardRow: { flexDirection: "row", gap: 12, alignItems: "center" },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: "rgba(15,92,58,0.08)",
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  cardActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingVertical: 10,
  },
  callBtn: {
    backgroundColor: "rgba(15,92,58,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  callText: { color: T.green, fontWeight: "800", fontSize: 13 },
  bookBtn: { backgroundColor: T.orange },
  bookText: { color: T.white, fontWeight: "800", fontSize: 13 },
  empty: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  emptyTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  emptyBody: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  err: { color: "#b91c1c", marginTop: 12 },
  retry: { marginTop: 8, alignSelf: "flex-start", paddingVertical: 8, paddingHorizontal: 12 },
  retryText: { color: T.accent, fontWeight: "800" },
});
