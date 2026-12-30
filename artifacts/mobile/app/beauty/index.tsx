import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { BeautyCategoryTile } from "@/components/beauty/BeautyCategoryTile";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { BEAUTY_PRIMARY_CATEGORIES, beautyCategoryBySlug } from "@/lib/beautyCategoriesCatalog";
import {
  fetchBeautyBusinesses,
  fetchBeautyLaunch,
  formatBeautyMoney,
  type BeautyBusiness,
} from "@/lib/beautyApi";
import { resolveBeautyBrowseCountry } from "@/lib/beautyBrowseCountry";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { useScreenText } from "@/hooks/useScreenText";

const HOME_CATEGORIES = BEAUTY_PRIMARY_CATEGORIES;

export default function BeautyHubScreen() {
  const tr = useScreenText();
  const { t, tx } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady: marketReady } = useMarketplace();
  const router = useRouter();
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [serviceLocation, setServiceLocation] = useState<"at_business" | "at_customer" | "all">("all");
  const requestVersion = useRef(0);
  const browse = resolveBeautyBrowseCountry({ user, marketCountry });
  const country = browse.country;

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setError(null);
    try {
      await fetchBeautyLaunch({ token }).catch(() => null);
      if (!country && !browse.allCountries) {
        if (version === requestVersion.current) setRows([]);
        return;
      }
      const list = await fetchBeautyBusinesses(
        {
          country,
          allCountries: browse.allCountries,
          sortBy: "rating",
          limit: 24,
          homeService: serviceLocation === "at_customer" ? true : undefined,
        },
        { token },
      );
      if (version !== requestVersion.current) return;
      const filtered = serviceLocation === "at_business"
        ? list.filter((b) => b.serviceLocationMode !== "at_customer" || b.homeServiceAvailable === false)
        : list;
      setRows(filtered);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      setError(e?.message || t("beauty_loadError"));
      setRows([]);
    }
  }, [token, country, browse.allCountries, t, serviceLocation]);

  useEffect(() => {
    if (!marketReady) return;
    setLoading(true);
    void load().finally(() => setLoading(false));
    return () => {
      requestVersion.current += 1;
    };
  }, [load, marketReady]);

  function goDiscover(extra?: string) {
    const parts = [
      q.trim() ? `q=${encodeURIComponent(q.trim())}` : "",
      serviceLocation !== "all" ? `serviceLocation=${serviceLocation}` : "",
      extra || "",
    ].filter(Boolean);
    const qs = parts.length ? `?${parts.join("&")}` : "";
    router.push(`/beauty/discover${qs}` as any);
  }

  const preview = useMemo(() => rows.slice(0, 8), [rows]);

  return (
    <BeautyShell compactHeader scroll={false}>
      <ScrollView
        style={{ flex: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.primary}
          />
        }
        contentContainerStyle={{ paddingBottom: 28 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.privacy}>
          <Text style={styles.privacyText}>
            {t("beauty_privacyNotice") || "Private residential addresses are never shown publicly."}
          </Text>
        </View>

        <View style={styles.headerRow}>
          <View>
            <Text style={styles.brand}>Séduire Beauty</Text>
            <Text style={styles.brandSub}>
              {tx("beauty_hubSubtitle", "Book salons, barbers, and beauty pros near you")}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <Pressable accessibilityLabel={tr("Save to favorites")}
              hitSlop={4}
              style={styles.iconBtn}
              onPress={() => router.push("/beauty/favorites" as any)}
              accessibilityRole="button"
              testID="beauty-home-favorites"
            >
              <Feather name="heart" size={18} color={T.primary} />
            </Pressable>
            <Pressable accessibilityLabel={tr("Browse marketplace")}
              hitSlop={4}
              style={styles.iconBtn}
              onPress={() => router.push("/" as any)}
              accessibilityRole="button"
              testID="beauty-home-market"
            >
              <Feather name="shopping-bag" size={18} color={T.primary} />
            </Pressable>
          </View>
        </View>

        <View style={styles.locRow}>
          <Pressable
            style={styles.locField}
            onPress={() => router.push("/settings" as any)}
            testID="beauty-choose-location"
            accessibilityRole="button"
          >
            <Feather name="map-pin" size={14} color={T.primary} />
            <Text style={styles.locText} numberOfLines={1}>
              {country || t("beauty_chooseLocation") || "Choose location"}
            </Text>
          </Pressable>
          <Pressable testID="auto-index-bff9dae1" style={styles.mapBtn} onPress={() => router.push("/beauty/map" as any)}>
            <Text style={styles.mapBtnText}>{t("beauty_viewMap") || "Map"}</Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={tx("beauty_searchPlaceholder", "Search salons, barbers, services...")}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={() => goDiscover()}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Search")} hitSlop={{ top: 0, bottom: 0, left: 1, right: 1 }} testID="auto-index-b55760fb" style={styles.discoverBtn} onPress={() => goDiscover()}>
            <Feather name="search" size={16} color={T.white} />
          </Pressable>
        </View>

        <View style={styles.locToggle}>
          {([
            ["all", tx("beauty_allLocations", "All locations")],
            ["at_business", tx("beauty_atBusiness", "At Business")],
            ["at_customer", tx("beauty_atCustomer", "At Customer")],
          ] as const).map(([key, label]) => {
            const active = serviceLocation === key;
            return (
              <Pressable
                key={key}
                style={[styles.locChip, active && styles.locChipActive]}
                onPress={() => setServiceLocation(key)}
                testID={`beauty-loc-${key}`}
              >
                <Text style={[styles.locChipText, active && styles.locChipTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {tx("beauty_categoriesTitle", "Beauty Categories")}
          </Text>
          <Pressable testID="auto-index-0f494e7f" onPress={() => router.push("/beauty/categories" as any)}>
            <Text style={styles.seeAll}>
              {`${tx("beauty_seeAll", "See all")} (${BEAUTY_PRIMARY_CATEGORIES.length})`}
            </Text>
          </Pressable>
        </View>

        {HOME_CATEGORIES.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("beauty_categoriesEmpty") || "Categories unavailable"}</Text>
          </View>
        ) : (
          <View style={styles.grid} testID="beauty-home-categories-grid">
            {HOME_CATEGORIES.map((c) => (
              <BeautyCategoryTile
                key={c.slug}
                slug={c.slug}
                href={c.href}
                labelKey={c.labelKey}
                photo={c.photo}
                glyph={c.glyph}
                testID={`beauty-cat-${c.slug}`}
              />
            ))}
          </View>
        )}

        <View style={[styles.sectionHead, { marginTop: 18 }]}>
          <Text style={styles.sectionTitle}>{tx("beauty_nearYou", "Near you")}</Text>
          <Pressable testID="auto-index-152f2a57" onPress={() => goDiscover()}>
            <Text style={styles.seeAll}>{tx("beauty_seeAll", "See all")}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.primary} style={{ marginTop: 16 }} />
        ) : error ? (
          <View>
            <Text style={styles.err}>{error}</Text>
            <Pressable testID="auto-index-7f7c02b7" onPress={() => void load()} style={styles.retry}>
              <Text style={styles.retryText}>{t("common_retry") || "Retry"}</Text>
            </Pressable>
          </View>
        ) : preview.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("beauty_emptyNearbyTitle") || t("beauty_emptyTitle")}</Text>
            <Text style={styles.emptyBody}>
              {t("beauty_emptyNearbyBody") || t("beauty_emptyBody") || "Nothing nearby yet."}
            </Text>
          </View>
        ) : (
          preview.map((r) => {
            const rating = Number(r.avgRating || 0);
            const fromPrice = (r as { startingPrice?: number; minPrice?: number }).startingPrice
              ?? (r as { minPrice?: number }).minPrice;
            const servicesLabel = Array.isArray(r.categories) && r.categories.length
              ? r.categories
                  .slice(0, 2)
                  .map((c) => {
                    const meta = c.slug ? beautyCategoryBySlug(c.slug) : undefined;
                    return meta ? tx(meta.labelKey, c.nameEn) : c.nameEn;
                  })
                  .filter(Boolean)
                  .join(" • ")
              : "";
            return (
              <Pressable
                testID="auto-index-60da5b02"
                key={r.id}
                style={styles.card}
                onPress={() => router.push(`/beauty/${r.id}` as any)}
              >
                <View style={styles.coverWrap}>
                  {r.coverUrl || r.logoUrl ? (
                    <Image
                      source={{ uri: (r.coverUrl || r.logoUrl) as string }}
                      style={styles.coverImg}
                    />
                  ) : (
                    <View style={[styles.coverImg, styles.coverFallback]} />
                  )}
                  <Pressable accessibilityRole="button" accessibilityLabel={tr("Save to favorites")}
                    style={styles.favOverlay}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      router.push("/beauty/favorites" as any);
                    }}
                    hitSlop={8}
                  >
                    <Feather name="heart" size={16} color={T.white} />
                  </Pressable>
                </View>
                <View style={styles.cardBody}>
                  <View style={styles.cardTitleRow}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{r.name}</Text>
                    {rating > 0 ? (
                      <Text style={styles.rating}>★ {rating.toFixed(1)}</Text>
                    ) : null}
                  </View>
                  {servicesLabel ? (
                    <Text style={styles.muted} numberOfLines={1}>{servicesLabel}</Text>
                  ) : null}
                  <Text style={styles.muted} numberOfLines={1}>
                    {[r.city, r.country].filter(Boolean).join(", ")}
                    {r.openNow ? ` · ${t("beauty_openNow") || "Open"}` : ""}
                  </Text>
                  <View style={styles.cardFooter}>
                    <Text style={styles.priceFrom}>
                      {fromPrice != null && Number(fromPrice) > 0
                        ? `${tx("beauty_fromPrice", "From")} ${formatBeautyMoney(Number(fromPrice), r.currency || "USD")}`
                        : tx("beauty_seeServices", "See services")}
                    </Text>
                    <Pressable
                      style={styles.bookBtn}
                      onPress={() => router.push(`/beauty/book?businessId=${r.id}` as any)}
                      testID={`beauty-home-book-${r.id}`}
                    >
                      <Text style={styles.bookBtnText}>{tx("beauty_book", "Book")}</Text>
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}

        <Pressable
          style={styles.viewAll}
          onPress={() => router.push("/beauty/categories" as any)}
          testID="beauty-view-all-categories"
        >
          <Text style={styles.viewAllText}>
            {t("beauty_viewAllCategories") || "View All Categories"}
          </Text>
          <Feather name="arrow-right" size={16} color={T.primary} />
        </Pressable>

        {rows.length > preview.length ? (
          <Pressable style={styles.viewAll} onPress={() => goDiscover()} testID="beauty-view-all-salons">
            <Text style={styles.viewAllText}>{tx("beauty_seeAll", "See all")}</Text>
            <Feather name="arrow-right" size={16} color={T.primary} />
          </Pressable>
        ) : null}

        {/* Owner establishment creation lives in profile / center — compact entry only. */}
        <Pressable
          style={styles.ownerLink}
          onPress={() => {
            if (!token) {
              router.push("/auth/login" as any);
              return;
            }
            router.push("/beauty/center" as any);
          }}
          testID="beauty-offer-service"
        >
          <Feather name="briefcase" size={16} color={T.primary} />
          <Text style={styles.ownerLinkText}>
            {tx("beauty_myEstablishment", "My establishment")}
          </Text>
          <Feather name="chevron-right" size={16} color={T.muted} />
        </Pressable>
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  privacy: {
    backgroundColor: "rgba(0,88,59,0.08)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  privacyText: { fontSize: 12, color: T.primaryDark, fontWeight: "600", lineHeight: 16 },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  brand: { fontSize: 22, fontWeight: "900", color: T.primaryDark, letterSpacing: -0.3 },
  brandSub: { fontSize: 12, color: T.muted, marginTop: 2 },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    alignItems: "center",
    justifyContent: "center",
  },
  locRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  locField: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  locText: { flex: 1, fontSize: 13, fontWeight: "700", color: T.text },
  mapBtn: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  mapBtnText: { fontSize: 12, fontWeight: "800", color: T.primaryDark },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  searchInput: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.text,
  },
  discoverBtn: {
    backgroundColor: T.primary,
    borderRadius: 14,
    width: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  locToggle: { flexDirection: "row", gap: 8, marginBottom: 16 },
  locChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
  },
  locChipActive: { backgroundColor: T.primary, borderColor: T.primary },
  locChipText: { fontSize: 12, fontWeight: "700", color: T.muted },
  locChipTextActive: { color: T.white },
  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: "900", color: T.text },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.secondary },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    justifyContent: "space-between",
    alignContent: "flex-start",
  },
  viewAll: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    borderRadius: 14,
    paddingVertical: 12,
    backgroundColor: T.white,
  },
  viewAllText: { fontSize: 13, fontWeight: "800", color: T.primary },
  card: {
    backgroundColor: T.white,
    borderRadius: 18,
    marginTop: 18,
    marginHorizontal: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    overflow: "hidden",
  },
  coverWrap: { width: "100%", aspectRatio: 16 / 9, backgroundColor: T.ivory },
  coverImg: { width: "100%", height: "100%" },
  coverFallback: { backgroundColor: "#E8EFEA" },
  favOverlay: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardBody: { padding: 14, gap: 4 },
  cardTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { flex: 1, fontWeight: "800", color: T.text, fontSize: 18 },
  rating: { fontSize: 13, fontWeight: "800", color: T.gold },
  muted: { color: T.muted, fontSize: 14 },
  cardFooter: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  priceFrom: { flex: 1, fontSize: 13, fontWeight: "700", color: T.text },
  bookBtn: {
    backgroundColor: T.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: "center",
  },
  bookBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  ownerLink: {
    marginTop: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  ownerLinkText: { flex: 1, fontSize: 13, fontWeight: "700", color: T.primaryDark },
  empty: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
  },
  emptyTitle: { fontWeight: "800", color: T.text, fontSize: 14 },
  emptyBody: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  err: { color: T.danger, marginTop: 12 },
  retry: { marginTop: 8, alignSelf: "flex-start", paddingVertical: 8, paddingHorizontal: 12 },
  retryText: { color: T.secondary, fontWeight: "800" },
});
