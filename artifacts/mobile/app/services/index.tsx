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
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  SERVICES_DIGITAL_CATEGORIES,
  SERVICES_HOME_CATEGORIES,
  SERVICES_HOME_DIGITAL_CATEGORIES,
  SERVICES_LOCAL_CATEGORIES,
  SERVICES_PRIMARY_CATEGORIES,
} from "@/lib/servicesCategoriesCatalog";
import {
  SERVICES_DIGITAL_COVER,
  SERVICES_HERO_IMAGE,
  SERVICES_LOCAL_COVER,
} from "@/lib/servicesCategoryImages";
import { fetchServicesBusinesses, fetchServicesLaunch, type ServicesBusiness } from "@/lib/servicesApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: shoppingCountry } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [digitalRows, setDigitalRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const browse = resolveStaffBrowseCountry({ user, marketCountry: shoppingCountry });
  const country = browse.country;

  const load = useCallback(async () => {
    setError(null);
    setRows([]);
    setDigitalRows([]);
    if (!country && !browse.allCountries) {
      setLoading(false);
      return;
    }
    try {
      await fetchServicesLaunch({ token }).catch(() => null);
      const [local, digital] = await Promise.all([
        fetchServicesBusinesses(
          {
            country,
            allCountries: browse.allCountries,
            domain: "local",
            sortBy: "rating",
            limit: 12,
          },
          { token },
        ),
        fetchServicesBusinesses(
          {
            country,
            allCountries: browse.allCountries,
            domain: "digital",
            sortBy: "rating",
            limit: 8,
          },
          { token },
        ),
      ]);
      setRows(local);
      setDigitalRows(digital);
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
      setRows([]);
      setDigitalRows([]);
    }
  }, [token, country, browse.allCountries, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  function goDiscover(domain?: "local" | "digital") {
    const parts: string[] = [];
    if (q.trim()) parts.push(`q=${encodeURIComponent(q.trim())}`);
    if (domain) parts.push(`domain=${domain}`);
    const qs = parts.length ? `?${parts.join("&")}` : "";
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
        <Text style={styles.notice}>
          {t("services_illustrativePhotosNotice")
            || "Category photographs are illustrative and do not depict registered providers."}
        </Text>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("services_searchPlaceholder") || "Search plumbing, electrical, cleaning…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() => goDiscover()}
          />
          <Pressable testID="auto-index-23be7340" style={styles.discoverBtn} onPress={() => goDiscover()}>
            <Text style={styles.discoverBtnText}>{t("services_tabDiscover") || "Search"}</Text>
          </Pressable>
        </View>

        <Pressable
          style={styles.sellCta}
          onPress={() => {
            if (!token) {
              router.push("/auth/login" as any);
              return;
            }
            router.push("/services/onboarding" as any);
          }}
          testID="services-sell-service"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.sellTitle}>{t("services_sellService") || "Sell a Service"}</Text>
            <Text style={styles.sellBody}>
              {t("services_sellServiceHint") ||
                "Register as a local or digital provider, publish offerings, and manage bookings."}
            </Text>
          </View>
          <Feather name="plus-circle" size={28} color={T.white} />
        </Pressable>

        <Pressable
          style={styles.digitalSell}
          onPress={() => router.push("/services/digital/sell" as any)}
          testID="services-sell-digital"
        >
          <Text style={styles.digitalSellText}>
            {t("services_sellDigital") || "Sell a Digital Service →"}
          </Text>
        </Pressable>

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
          onPress={() => goDiscover("local")}
          testID="services-hero-book"
        >
          <Image source={SERVICES_HERO_IMAGE} style={styles.heroImg} resizeMode="cover" />
          <View style={styles.heroScrim} />
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>
              {t("services_findLocalProfessionals") || "Find Local Professionals"}
            </Text>
            <Text style={styles.heroBody}>
              {t("services_heroSubtitle") || "Home · Repair · Installation · Maintenance"}
            </Text>
            <View style={styles.heroCta}>
              <Text style={styles.heroCtaText}>{t("services_bookNow") || "Book now"}</Text>
              <Feather name="arrow-right" size={16} color={T.white} />
            </View>
          </View>
        </Pressable>

        <View style={styles.domainRow}>
          <Pressable
            style={styles.domainCard}
            onPress={() => router.push("/services/categories?domain=local" as any)}
            testID="services-domain-local"
          >
            <Image source={SERVICES_LOCAL_COVER} style={styles.domainImg} />
            <View style={styles.domainMeta}>
              <View style={{ flex: 1 }}>
                <Text style={styles.domainTitle}>{t("services_localServices") || "Local Services"}</Text>
                <Text style={styles.domainSub}>
                  {t("services_localServicesSubtitle") || "Home, repair, installation, maintenance."}
                </Text>
              </View>
              <View style={styles.domainArrow}>
                <Feather name="arrow-right" size={14} color={T.white} />
              </View>
            </View>
          </Pressable>
          <Pressable
            style={styles.domainCard}
            onPress={() => router.push("/services/digital" as any)}
            testID="services-domain-digital"
          >
            <Image source={SERVICES_DIGITAL_COVER} style={styles.domainImg} />
            <View style={styles.domainMeta}>
              <View style={{ flex: 1 }}>
                <Text style={styles.domainTitle}>{t("services_digitalServices") || "Digital Services"}</Text>
                <Text style={styles.domainSub}>
                  {t("services_digitalServicesSubtitle") || "Design, programming, marketing, video."}
                </Text>
              </View>
              <View style={styles.domainArrow}>
                <Feather name="arrow-right" size={14} color={T.white} />
              </View>
            </View>
          </Pressable>
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {t("services_popularLocalServices") || "Popular Local Services"}
          </Text>
          <Pressable testID="auto-index-05211b7a" onPress={() => router.push("/services/categories?domain=local" as any)}>
            <Text style={styles.seeAll}>
              {(t("services_seeAll") || "See all") + ` (${SERVICES_LOCAL_CATEGORIES.length})`}
            </Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          {SERVICES_HOME_CATEGORIES.map((c) => (
            <ServicesCategoryTile
              key={c.slug}
              href={c.href}
              labelKey={c.labelKey}
              photoSlug={c.photoSlug}
              glyph={c.glyph}
              color={c.color}
              testID={`services-cat-${c.slug}`}
            />
          ))}
        </View>

        <View style={[styles.sectionHead, { marginTop: 8 }]}>
          <Text style={styles.sectionTitle}>
            {t("services_popularDigitalServices") || "Popular Digital Services"}
          </Text>
          <Pressable testID="auto-index-a6feaf6b" onPress={() => router.push("/services/digital" as any)}>
            <Text style={styles.seeAll}>
              {(t("services_seeAll") || "See all") + ` (${SERVICES_DIGITAL_CATEGORIES.length})`}
            </Text>
          </Pressable>
        </View>

        <View style={styles.grid}>
          {SERVICES_HOME_DIGITAL_CATEGORIES.map((c) => (
            <ServicesCategoryTile
              key={c.slug}
              href={c.href}
              labelKey={c.labelKey}
              photoSlug={c.photoSlug}
              glyph={c.glyph}
              color={c.color}
              testID={`services-digital-cat-${c.slug}`}
            />
          ))}
        </View>

        <Text style={styles.policyNote}>
          {t("services_digitalPaymentPolicyNote")
            || "Digital service checkout on iOS/Android may require in-app purchase or website checkout per store policy."}
        </Text>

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
          <Pressable testID="auto-index-32b43139" onPress={() => goDiscover("local")}>
            <Text style={styles.seeAll}>{t("services_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <View>
            <Text style={styles.err}>{error}</Text>
            <Pressable testID="auto-index-46eea1c7" onPress={() => void load()} style={styles.retry}>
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
              <Pressable testID="auto-index-3be72f32"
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
                <Pressable testID="auto-index-74cc9df2"
                  style={[styles.actionBtn, styles.callBtn]}
                  onPress={() => callBiz(r.phone)}
                  disabled={!r.phone}
                >
                  <Feather name="phone" size={14} color={T.green} />
                  <Text style={styles.callText}>{t("services_call") || "Call"}</Text>
                </Pressable>
                <Pressable testID="auto-index-66b59aa7"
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

        {digitalRows.length > 0 ? (
          <>
            <View style={[styles.sectionHead, { marginTop: 18 }]}>
              <Text style={styles.sectionTitle}>
                {t("services_remoteProfessionals") || "Remote professionals"}
              </Text>
              <Pressable testID="auto-index-488fe03a" onPress={() => goDiscover("digital")}>
                <Text style={styles.seeAll}>{t("services_seeAll") || "See all"}</Text>
              </Pressable>
            </View>
            {digitalRows.slice(0, 4).map((r) => (
              <Pressable testID="auto-index-691910cd"
                key={`d-${r.id}`}
                style={styles.card}
                onPress={() => router.push(`/services/${r.id}` as any)}
              >
                <Text style={styles.cardTitle}>{r.name}</Text>
                <Text style={styles.muted}>
                  {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                  {r.city}, {r.country}
                </Text>
              </Pressable>
            ))}
          </>
        ) : null}

        <Text style={styles.srOnly}>{SERVICES_PRIMARY_CATEGORIES.length} categories</Text>
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  notice: { fontSize: 11, color: T.muted, marginBottom: 10, lineHeight: 15 },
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
  sellCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 10,
  },
  sellTitle: { color: T.white, fontWeight: "900", fontSize: 15 },
  sellBody: { color: "rgba(255,255,255,0.9)", fontSize: 12, marginTop: 3, lineHeight: 16 },
  digitalSell: {
    alignItems: "center",
    paddingVertical: 10,
    marginBottom: 12,
  },
  digitalSellText: { color: T.accent, fontWeight: "800", fontSize: 13 },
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
    marginBottom: 14,
    overflow: "hidden",
    minHeight: 188,
    backgroundColor: T.green,
  },
  heroImg: { ...StyleSheet.absoluteFillObject, width: "100%", height: "100%" },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(10,61,40,0.55)",
  },
  heroCopy: { padding: 18, justifyContent: "flex-end", flex: 1, minHeight: 188 },
  heroTitle: { color: T.white, fontSize: 24, fontWeight: "900" },
  heroBody: { color: "rgba(255,255,255,0.9)", fontSize: 13, marginTop: 6, lineHeight: 18 },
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
  domainRow: { gap: 10, marginBottom: 16 },
  domainCard: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  domainImg: { width: "100%", height: 110 },
  domainMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  domainTitle: { fontSize: 14, fontWeight: "900", color: T.ink },
  domainSub: { fontSize: 11, color: T.muted, marginTop: 2, lineHeight: 15 },
  domainArrow: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: T.green,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: "900", color: T.ink, flex: 1, paddingRight: 8 },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.orange },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  policyNote: { fontSize: 11, color: T.muted, marginTop: 4, marginBottom: 10, lineHeight: 15 },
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
  srOnly: { height: 0, width: 0, opacity: 0 },
});
