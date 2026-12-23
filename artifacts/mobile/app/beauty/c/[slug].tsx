import { Feather } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BeautyCountryPicker } from "@/components/beauty/BeautyCountryPicker";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import { useMarketplace } from "@/context/MarketplaceContext";
import { beautyCategoryBySlug } from "@/lib/beautyCategoriesCatalog";
import { fetchBeautyBusinesses, type BeautyBusiness } from "@/lib/beautyApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { beautyTheme as T } from "@/lib/beautyTheme";

export default function BeautyCategorySlugScreen() {
  const { t } = useLanguage();
  const tx = (key: string, fallback: string) => {
    const value = t(key);
    return !value || value === key ? fallback : value;
  };
  const { token, user } = useAuth();
  const { country: marketCountry, isAllCountries, setCountry } = useMarketplace();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const cat = beautyCategoryBySlug(String(slug || ""));
  const requestVersion = useRef(0);
  const browse = resolveStaffBrowseCountry({ user, marketCountry });
  const browseCountry = browse.country;
  const allCountries = browse.allCountries;

  const goAdd = useCallback(() => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    router.push({
      pathname: "/beauty/onboarding",
      params: cat?.slug ? { categorySlug: cat.slug } : undefined,
    } as any);
  }, [token, router, cat?.slug]);

  const [q, setQ] = useState("");
  const [minRating, setMinRating] = useState(0);
  // Never start with Open now / Mobile on — they hide closed shops like Extase barberia.
  // Mobile-delivery categories still default Mobile on.
  const [homeService, setHomeService] = useState(() => !!beautyCategoryBySlug(String(slug || ""))?.mobileDelivery);
  const [openNow, setOpenNow] = useState(false);
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const filtersActive = openNow || homeService || minRating > 0 || !!q.trim();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
        }
      } catch {
        /* country browse still works */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchBeautyBusinesses(
        {
          q: q.trim() || undefined,
          country: browseCountry,
          allCountries,
          categorySlug: cat?.slug,
          openNow: openNow || undefined,
          homeService: homeService || undefined,
          minRating: minRating > 0 ? minRating : undefined,
          nearby: lat != null && lng != null,
          radiusKm: lat != null && lng != null ? 40 : undefined,
          lat: lat ?? undefined,
          lng: lng ?? undefined,
          sortBy: lat != null && lng != null ? "distance" : "rating",
        },
        { token },
      );
      if (version !== requestVersion.current) return;
      setRows(list);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      setError(e?.message || t("beauty_loadError"));
      setRows([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [token, browseCountry, allCountries, q, cat?.slug, openNow, homeService, minRating, lat, lng, t]);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(id);
  }, [load]);

  const title = cat ? (t(cat.labelKey) !== cat.labelKey ? t(cat.labelKey) : cat.slug) : tx("beauty_tabDiscover", "Discover");
  const subtitle = cat?.mobileDelivery
    ? tx("beauty_mobileBannerBody", "Professionals who come to you.")
    : tx("beauty_discoverSubtitle", "");

  return (
    <BeautyShell title={title} subtitle={subtitle} scroll={false}>
      <View style={styles.root}>
      <ScrollView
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
        contentContainerStyle={{ paddingBottom: 96 }}
      >
        <TextInput
          style={styles.input}
          value={q}
          onChangeText={setQ}
          placeholder={t("beauty_searchPlaceholder")}
          placeholderTextColor={T.muted}
        />

        <BeautyCountryPicker
          value={isAllCountries ? marketCountry : browseCountry}
          onChange={(c) => {
            void setCountry(c);
          }}
        />

        <View style={styles.filters}>
          <Pressable testID="auto-slug-e0e37da9"
            style={[styles.chip, openNow && styles.chipOn]}
            onPress={() => setOpenNow((v) => !v)}
          >
            <Text style={[styles.chipText, openNow && styles.chipTextOn]}>
              {tx("beauty_openNow", "Open now")}
            </Text>
          </Pressable>
          <Pressable testID="auto-slug-2a1f328c"
            style={[styles.chip, homeService && styles.chipOn]}
            onPress={() => setHomeService((v) => !v)}
          >
            <Text style={[styles.chipText, homeService && styles.chipTextOn]}>
              {tx("beauty_homeService", "Home / mobile")}
            </Text>
          </Pressable>
          {[0, 3, 4].map((r) => (
            <Pressable testID="auto-slug-47c708f8"
              key={r}
              style={[styles.chip, minRating === r && styles.chipOn]}
              onPress={() => setMinRating(r)}
            >
              <Text style={[styles.chipText, minRating === r && styles.chipTextOn]}>
                {r === 0 ? tx("beauty_anyRating", "Any ★") : `${r}+ ★`}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 20 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty} testID="beauty-category-empty">
            <Text style={styles.emptyTitle}>{tx("beauty_emptyTitle", "No beauty providers nearby yet")}</Text>
            <Text style={styles.emptyBody}>
              {openNow
                ? tx(
                    "beauty_emptyOpenNow",
                    "Nothing open right now. Turn off “Open now” to see all providers.",
                  )
                : filtersActive
                  ? tx("beauty_emptyBody", "No professionals match these filters.")
                  : browseCountry
                    ? tx(
                        "beauty_emptyCountry",
                        `No approved providers in ${browseCountry} yet. Switch marketplace country if the shop is elsewhere.`,
                      )
                    : tx("beauty_emptyBody", "No professionals match these filters.")}
            </Text>
            {filtersActive ? (
              <Pressable
                testID="beauty-clear-filters"
                style={styles.clearBtn}
                onPress={() => {
                  setOpenNow(false);
                  setHomeService(false);
                  setMinRating(0);
                  setQ("");
                }}
              >
                <Text style={styles.clearBtnText}>
                  {tx("beauty_clearFilters", "Clear filters")}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              testID="beauty-category-add-empty"
              style={styles.addEmptyBtn}
              onPress={goAdd}
            >
              <Feather name="plus" size={16} color="#fff" />
              <Text style={styles.addEmptyBtnText}>
                {tx("beauty_addInCategory", "Add your business")}
              </Text>
            </Pressable>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-slug-b0f7161b"
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/beauty/${r.id}` as any)}
            >
              <View style={styles.row}>
                <View style={styles.thumb}>
                  {r.coverUrl || r.logoUrl ? (
                    <Image
                      source={{ uri: (r.coverUrl || r.logoUrl) as string }}
                      style={styles.thumbImg}
                    />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                    {r.openNow ? tx("beauty_openNow", "Open now") : tx("beauty_closed", "Closed")}
                    {` · ${r.city}`}
                    {r.homeServiceAvailable ? ` · ${tx("beauty_homeService", "Mobile")}` : ""}
                  </Text>
                  <Pressable testID="auto-slug-847ce765"
                    style={styles.book}
                    onPress={() => router.push(`/beauty/book?businessId=${r.id}` as any)}
                  >
                    <Text style={styles.bookText}>{tx("beauty_book", "Book")}</Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>

      <Pressable
        testID="beauty-category-add"
        style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 8 }]}
        onPress={goAdd}
        accessibilityRole="button"
        accessibilityLabel={tx("beauty_addInCategory", "Add your business")}
      >
        <Feather name="plus" size={22} color="#fff" />
        <Text style={styles.fabText}>{tx("beauty_add", "Add")}</Text>
      </Pressable>
      </View>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  input: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 13,
    color: T.ink,
    marginBottom: 10,
  },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipOn: { backgroundColor: T.rose, borderColor: T.rose },
  chipText: { fontSize: 12, fontWeight: "700", color: T.ink },
  chipTextOn: { color: T.white },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  row: { flexDirection: "row", gap: 12 },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "rgba(139,69,87,0.08)",
    overflow: "hidden",
  },
  thumbImg: { width: "100%", height: "100%" },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  book: {
    alignSelf: "flex-start",
    marginTop: 8,
    backgroundColor: T.rose,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  bookText: { color: T.white, fontWeight: "800", fontSize: 12 },
  empty: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  emptyTitle: { fontWeight: "800", color: T.ink },
  emptyBody: { color: T.muted, fontSize: 12, marginTop: 4 },
  clearBtn: {
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: T.rose,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  clearBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  addEmptyBtn: {
    alignSelf: "flex-start",
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.primary,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  addEmptyBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  fab: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.primary,
    borderRadius: 999,
    paddingHorizontal: 18,
    minHeight: 52,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  fabText: { color: "#fff", fontWeight: "900", fontSize: 15 },
  err: { color: "#b91c1c", marginTop: 12 },
});
