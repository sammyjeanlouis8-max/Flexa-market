import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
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
import { BeautyCountryPicker } from "@/components/beauty/BeautyCountryPicker";
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchBeautyBusinesses, type BeautyBusiness } from "@/lib/beautyApi";
import { resolveBeautyBrowseCountry } from "@/lib/beautyBrowseCountry";
import { beautyTheme as T } from "@/lib/beautyTheme";
import { useScreenText } from "@/hooks/useScreenText";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const TYPES = [
  { id: "all", labelKey: "beauty_catAll", icon: "grid" as const },
  { id: "beauty_studio", labelKey: "beauty_catStudio", icon: "scissors" as const },
  { id: "barbershop", labelKey: "beauty_catBarbershop", icon: "user" as const },
  { id: "independent_beauty", labelKey: "beauty_catIndependent", icon: "heart" as const },
  { id: "mobile_beauty", labelKey: "beauty_catMobile", icon: "truck" as const },
] as const;

export default function BeautyDiscoverScreen() {
  const tr = useScreenText();
  const { t, tx } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry, setCountry } = useMarketplace();
  const router = useRouter();
  const searchParams = useLocalSearchParams<{ q?: string; serviceLocation?: string }>();
  const [q, setQ] = useState(() => String(searchParams.q || ""));
  const [businessType, setBusinessType] = useState("all");
  const [openNow, setOpenNow] = useState(false);
  const [homeService, setHomeService] = useState(() => String(searchParams.serviceLocation || "") === "at_customer");
  const [rows, setRows] = useState<BeautyBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const requestVersion = useRef(0);
  const browse = resolveBeautyBrowseCountry({ user, marketCountry });
  const browseCountry = browse.country;
  const allCountries = browse.allCountries;

  useEffect(() => {
    if (searchParams.q != null) setQ(String(searchParams.q));
  }, [searchParams.q]);

  useEffect(() => {
    if (searchParams.serviceLocation != null) {
      setHomeService(String(searchParams.serviceLocation) === "at_customer");
    }
  }, [searchParams.serviceLocation]);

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
          businessType: businessType === "all" ? undefined : businessType,
          openNow: openNow || undefined,
          homeService: homeService || undefined,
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
      const raw = String(e?.message || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (/403|restricted|disabled|preview|country/i.test(raw)) setError("restricted");
      else setError("load");
      setRows([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [token, browseCountry, allCountries, q, businessType, openNow, homeService, lat, lng]);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(id);
  }, [load]);

  const openCount = useMemo(() => rows.filter((r) => r.openNow).length, [rows]);
  const sectionTitle = useMemo(() => t("beauty_discoverTitle") || t("beauty_nearYou") || "Discover", [t]);

  return (
    <BeautyShell title={t("beauty_discoverTitle")} subtitle={t("beauty_discoverSubtitle")} scroll={false}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
        contentContainerStyle={styles.scrollContent}
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_discoverTitle")}</Text>
          <Text style={styles.heroTitle}>{t("beauty_discoverSubtitle")}</Text>
          <View style={styles.heroMeta}>
            {browseCountry ? (
              <View style={styles.heroPill}>
                <Feather name="map-pin" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText} numberOfLines={1}>
                  {browseCountry}
                  {lat != null && lng != null ? " · 40 km" : ""}
                </Text>
              </View>
            ) : null}
            {!loading && rows.length > 0 ? (
              <View style={styles.heroPill}>
                <Feather name="compass" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>{rows.length}</Text>
              </View>
            ) : null}
          </View>
        </LinearGradient>

        <View style={styles.searchWrap}>
          <Feather name="search" size={18} color={T.muted} style={styles.searchIcon} />
          <TextInput
            style={styles.search}
            placeholder={t("beauty_searchPlaceholder")}
            placeholderTextColor={T.muted}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
          />
          {q.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={tr("Close")} onPress={() => setQ("")} hitSlop={8}>
              <Feather name="x-circle" size={18} color={T.muted} />
            </Pressable>
          ) : null}
        </View>

        <BeautyCountryPicker
          value={browse.allCountries ? "__ALL__" : browseCountry}
          onChange={(c) => {
            void setCountry(c);
          }}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
          {TYPES.map((type) => {
            const active = businessType === type.id;
            return (
              <Pressable testID="auto-discover-5b9b6fe9"
                key={type.id}
                style={[styles.typeChip, active && styles.typeChipActive]}
                onPress={() => setBusinessType(type.id)}
              >
                <Feather name={type.icon} size={14} color={active ? T.white : FOREST_DARK} />
                <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{t(type.labelKey)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.filterRow}>
          <Pressable testID="auto-discover-ae2f89bf"
            style={[styles.chip, openNow && styles.chipOn]}
            onPress={() => setOpenNow((v) => !v)}
          >
            <Feather name="clock" size={13} color={openNow ? T.white : FOREST_DARK} />
            <Text style={[styles.chipText, openNow && styles.chipTextOn]}>{t("beauty_openNow")}</Text>
          </Pressable>
          <Pressable
            testID="beauty-discover-home-service"
            style={[styles.chip, homeService && styles.chipOn]}
            onPress={() => setHomeService((v) => !v)}
          >
            <Feather name="truck" size={13} color={homeService ? T.white : FOREST_DARK} />
            <Text style={[styles.chipText, homeService && styles.chipTextOn]}>{tx("beauty_homeService", "Mobile")}</Text>
          </Pressable>
          {!loading && rows.length > 0 && openCount > 0 ? (
            <View style={styles.countChip}>
              <Text style={styles.countChipText}>
                {openCount} {t("beauty_openNow")}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.section}>
          {sectionTitle}
          {!loading && !error ? ` (${rows.length})` : ""}
        </Text>

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <View style={styles.emptyCard}>
            <Feather name="alert-circle" size={22} color="#b91c1c" />
            <Text style={styles.err}>
              {error === "auth"
                ? t("common_sessionExpired")
                : error === "restricted"
                  ? t("beauty_staffPreviewOnly")
                  : t("beauty_loadError")}
            </Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="scissors" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>{t("beauty_emptyTitle")}</Text>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-discover-018abc37" key={r.id} style={styles.card} onPress={() => router.push(`/beauty/${r.id}` as any)}>
              <View style={styles.cardRow}>
                <View style={styles.thumb}>
                  {(r.coverUrl || r.logoUrl) ? (
                    <Image source={{ uri: (r.coverUrl || r.logoUrl) as string }} style={styles.thumbImg} />
                  ) : (
                    <View style={styles.thumbPlaceholder}>
                      <Feather name="image" size={20} color={FOREST} />
                    </View>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.name}</Text>
                  <View style={styles.metaRow}>
                    <Feather name="star" size={12} color={ORANGE} />
                    <Text style={styles.muted}>
                      {(r.avgRating ?? 0) > 0 ? `${(r.avgRating ?? 0).toFixed(1)}` : "—"}
                    </Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Feather name="map-pin" size={12} color={T.muted} />
                    <Text style={styles.muted} numberOfLines={1}>
                      {r.distanceKm != null ? `${r.distanceKm} km` : r.city}
                    </Text>
                  </View>
                  <Text style={[styles.badge, r.openNow ? styles.badgeOpen : null]}>
                    {r.openNow ? t("beauty_openNow") : t("beauty_closed")}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#CBD5E1" style={{ alignSelf: "center" }} />
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </BeautyShell>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 28 },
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
  heroTitle: { fontSize: 16, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroMeta: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: "100%",
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 12,
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  searchIcon: { marginRight: 8 },
  search: { flex: 1, paddingVertical: 12, fontSize: 14, color: T.ink },
  typeRow: { gap: 8, paddingBottom: 8 },
  typeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.white,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  typeChipActive: { backgroundColor: FOREST, borderColor: FOREST },
  typeChipText: { color: FOREST_DARK, fontWeight: "800", fontSize: 12 },
  typeChipTextActive: { color: T.white },
  filterRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: MINT,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  chipOn: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { color: FOREST_DARK, fontWeight: "800", fontSize: 12 },
  chipTextOn: { color: T.white },
  countChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  countChipText: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  section: { fontSize: 16, fontWeight: "800", color: FOREST_DARK, marginTop: 8, marginBottom: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardRow: { flexDirection: "row", gap: 12 },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: 14,
    backgroundColor: MINT,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
  muted: { color: T.muted, fontSize: 12, flex: 1 },
  badge: {
    alignSelf: "flex-start",
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#F1F5F9",
    color: "#64748B",
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  badgeOpen: { backgroundColor: MINT, color: FOREST_DARK, borderWidth: 1, borderColor: "#A7F3D0" },
  err: { color: "#b91c1c", fontWeight: "700" },
  emptyCard: {
    marginTop: 8,
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
  },
  emptyIconTile: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  emptyTitle: { color: T.ink, fontWeight: "900", fontSize: 15 },
});