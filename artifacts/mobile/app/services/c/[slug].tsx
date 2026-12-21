import { CategoryResultImage } from "@/components/CategoryResultImage";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { servicesCategoryBySlug } from "@/lib/servicesCategoriesCatalog";
import { fetchServicesBusinesses, type ServicesBusiness } from "@/lib/servicesApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesCategorySlugScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, isReady } = useMarketplace();
  const router = useRouter();
  const { slug } = useLocalSearchParams<{ slug?: string }>();
  const cat = servicesCategoryBySlug(String(slug || ""));
  const browse = resolveStaffBrowseCountry({ user, marketCountry });

  const [q, setQ] = useState("");
  const [minRating, setMinRating] = useState(0);
  const [homeService, setHomeService] = useState(!!cat?.mobileDelivery);
  const [openNow, setOpenNow] = useState(false);
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);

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

  const requestVersion = useRef(0);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      if (!cat || cat.domain !== "local" || (!browse.country && !browse.allCountries)) {
        setRows([]);
        setError(t("services_loadError"));
        return;
      }
      const result = await fetchServicesBusinesses(
        {
          q: q.trim() || undefined,
          country: browse.country,
          allCountries: browse.allCountries,
          domain: "local",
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
      setRows(result);
    } catch (e: any) {
      if (version !== requestVersion.current) return;
      setError(e?.message || t("services_loadError"));
      setRows([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [token, browse.country, browse.allCountries, q, cat, openNow, homeService, minRating, lat, lng, t]);

  useEffect(() => {
    setLoading(true);
    if (!isReady) return;
    const id = setTimeout(() => void load(), 200);
    return () => {
      clearTimeout(id);
      requestVersion.current += 1;
    };
  }, [load, isReady]);

  const title = cat ? t(cat.labelKey) || cat.slug : t("services_tabDiscover");
  const subtitle = cat?.mobileDelivery
    ? t("services_mobileBannerBody") || "Professionals who come to you."
    : t("services_discoverSubtitle") || "";

  return (
    <ServicesShell title={title} subtitle={subtitle} scroll={false}>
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
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        <TextInput
          style={styles.input}
          value={q}
          onChangeText={setQ}
          placeholder={t("services_searchPlaceholder")}
          placeholderTextColor={T.muted}
        />

        <View style={styles.filters}>
          <Pressable testID="auto-slug-1af2bc51"
            style={[styles.chip, openNow && styles.chipOn]}
            onPress={() => setOpenNow((v) => !v)}
          >
            <Text style={[styles.chipText, openNow && styles.chipTextOn]}>
              {t("services_openNow") || "Open now"}
            </Text>
          </Pressable>
          <Pressable testID="auto-slug-aa698e91"
            style={[styles.chip, homeService && styles.chipOn]}
            onPress={() => setHomeService((v) => !v)}
          >
            <Text style={[styles.chipText, homeService && styles.chipTextOn]}>
              {t("services_homeService") || "Home / mobile"}
            </Text>
          </Pressable>
          {[0, 3, 4].map((r) => (
            <Pressable testID="auto-slug-04170d1b"
              key={r}
              style={[styles.chip, minRating === r && styles.chipOn]}
              onPress={() => setMinRating(r)}
            >
              <Text style={[styles.chipText, minRating === r && styles.chipTextOn]}>
                {r === 0 ? t("services_anyRating") || "Any ★" : `${r}+ ★`}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 20 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("services_emptyTitle")}</Text>
            <Text style={styles.emptyBody}>
              {t("services_emptyBody") || "No professionals match these filters."}
            </Text>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-slug-c4b5c143"
              key={r.id}
              style={styles.card}
              onPress={() => router.push(`/services/${r.id}` as any)}
            >
              <View style={styles.row}>
                <CategoryResultImage uri={r.coverUrl || r.logoUrl} style={styles.thumb} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                    {r.openNow ? t("services_openNow") : t("services_closed")}
                    {` · ${r.city}`}
                    {r.homeServiceAvailable ? ` · ${t("services_homeService") || "Mobile"}` : ""}
                  </Text>
                  <Pressable testID="auto-slug-be330d30"
                    style={styles.book}
                    onPress={() => router.push(`/services/book?businessId=${r.id}` as any)}
                  >
                    <Text style={styles.bookText}>{t("services_book") || "Book"}</Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: "rgba(15,92,58,0.08)",
    overflow: "hidden",
  },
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
  err: { color: "#b91c1c", marginTop: 12 },
});
