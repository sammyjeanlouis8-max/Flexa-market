import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchServicesBusinesses, type ServicesBusiness } from "@/lib/servicesApi";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import { servicesTheme as T } from "@/lib/servicesTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

type DomainFilter = "all" | "local" | "digital";

export default function ServicesDiscoverScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: shoppingCountry } = useMarketplace();
  const router = useRouter();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: shoppingCountry });
  const browseCountry = browse.country;
  const params = useLocalSearchParams<{ q?: string; domain?: string; view?: string }>();
  const [q, setQ] = useState(typeof params.q === "string" ? params.q : "");
  const [domain, setDomain] = useState<DomainFilter>(
    params.domain === "local" || params.domain === "digital" ? params.domain : "all",
  );
  const mapView = params.view === "map";
  const [openNow, setOpenNow] = useState(false);
  const [rows, setRows] = useState<ServicesBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<"auth" | "restricted" | "load" | null>(null);
  const [lat, setLat] = useState<number | null>(null);
  const [lng, setLng] = useState<number | null>(null);
  const [geoDenied, setGeoDenied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted" || cancelled) {
          if (!cancelled) setGeoDenied(true);
          return;
        }
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (!cancelled) {
          setLat(pos.coords.latitude);
          setLng(pos.coords.longitude);
          setGeoDenied(false);
        }
      } catch {
        if (!cancelled) setGeoDenied(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const isDigital = domain === "digital";
      setRows(
        await fetchServicesBusinesses(
          {
            q: q.trim() || undefined,
            country: browseCountry,
            allCountries: browse.allCountries,
            domain: domain === "all" ? undefined : domain,
            openNow: openNow || undefined,
            nearby: !isDigital && lat != null && lng != null,
            radiusKm: !isDigital && lat != null && lng != null ? 40 : undefined,
            lat: !isDigital ? (lat ?? undefined) : undefined,
            lng: !isDigital ? (lng ?? undefined) : undefined,
            sortBy: !isDigital && lat != null && lng != null ? "distance" : "rating",
          },
          { token },
        ),
      );
    } catch (e: any) {
      const raw = String(e?.message || "");
      if (/401|unauthorized/i.test(raw)) setError("auth");
      else if (/403|restricted|disabled|preview|country/i.test(raw)) setError("restricted");
      else setError("load");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [token, browseCountry, browse.allCountries, q, domain, openNow, lat, lng]);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(id);
  }, [load]);

  const chips: Array<{ id: DomainFilter; label: string; icon: keyof typeof Feather.glyphMap }> = [
    { id: "all", label: t("services_allDomains") || "All", icon: "grid" },
    { id: "local", label: t("services_localServices") || "Local", icon: "map-pin" },
    { id: "digital", label: t("services_digitalServices") || "Digital", icon: "monitor" },
  ];

  const openCount = useMemo(() => rows.filter((r) => r.openNow).length, [rows]);

  return (
    <ServicesShell title={t("services_discoverTitle")} subtitle={t("services_discoverSubtitle")} scroll={false}>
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
          <Text style={styles.heroEyebrow}>{t("services_discoverTitle")}</Text>
          <Text style={styles.heroTitle}>{t("services_discoverSubtitle")}</Text>
          <View style={styles.heroMeta}>
            {browseCountry ? (
              <View style={styles.heroPill}>
                <Feather name="map-pin" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText} numberOfLines={1}>
                  {browseCountry}
                  {domain !== "digital" && lat != null && lng != null ? " · 40 km" : ""}
                </Text>
              </View>
            ) : null}
            {!loading && rows.length > 0 ? (
              <View style={styles.heroPill}>
                <Feather name="briefcase" size={13} color={FOREST_DARK} />
                <Text style={styles.heroPillText}>{rows.length}</Text>
              </View>
            ) : null}
          </View>
        </LinearGradient>

        <View style={styles.searchWrap}>
          <Feather name="search" size={18} color={T.muted} style={styles.searchIcon} />
          <TextInput
            style={styles.search}
            placeholder={t("services_searchPlaceholder")}
            placeholderTextColor={T.muted}
            value={q}
            onChangeText={setQ}
            autoCorrect={false}
          />
          {q.length > 0 ? (
            <Pressable onPress={() => setQ("")} hitSlop={8}>
              <Feather name="x-circle" size={18} color={T.muted} />
            </Pressable>
          ) : null}
        </View>

        {mapView ? (
          <View style={styles.mapBanner}>
            <Feather name="map" size={18} color={FOREST} />
            <View style={{ flex: 1 }}>
              <Text style={styles.mapBannerTitle}>{t("services_mapTitle") || "Services nearby"}</Text>
              <Text style={styles.mapBannerBody}>
                {t("services_mapNativeHint")
                  || "Map mode: sorted by distance. Open a pro for directions."}
              </Text>
              {lat != null && lng != null ? (
                <Text style={styles.hint}>
                  GPS {lat.toFixed(3)}, {lng.toFixed(3)}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
        {geoDenied ? (
          <Text style={styles.hint}>
            {t("services_locationPermissionHint")
              || "Location is optional. Browse by country or enable location for nearby local pros."}
          </Text>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
          {chips.map((chip) => {
            const active = domain === chip.id;
            return (
              <Pressable testID="auto-discover-bd5e8c30"
                key={chip.id}
                style={[styles.typeChip, active && styles.typeChipActive]}
                onPress={() => setDomain(chip.id)}
              >
                <Feather name={chip.icon} size={14} color={active ? T.white : FOREST_DARK} />
                <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.filterRow}>
          <Pressable testID="auto-discover-b2f823e5"
            style={[styles.chip, openNow && styles.chipOn]}
            onPress={() => setOpenNow((v) => !v)}
          >
            <Feather name="clock" size={13} color={openNow ? T.white : FOREST_DARK} />
            <Text style={[styles.chipText, openNow && styles.chipTextOn]}>{t("services_openNow")}</Text>
          </Pressable>
          {!loading && rows.length > 0 && openCount > 0 ? (
            <View style={styles.countChip}>
              <Text style={styles.countChipText}>
                {openCount} {t("services_openNow")}
              </Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.section}>
          {t("services_discoverTitle")}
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
                  ? t("services_staffPreviewOnly")
                  : t("services_loadError")}
            </Text>
          </View>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconTile}>
              <Feather name="briefcase" size={22} color={FOREST_DARK} />
            </View>
            <Text style={styles.emptyTitle}>{t("services_emptyTitle")}</Text>
          </View>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-discover-0b449ae9" key={r.id} style={styles.card} onPress={() => router.push(`/services/${r.id}` as any)}>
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
                    {r.openNow ? t("services_openNow") : t("services_closed")}
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color="#CBD5E1" style={{ alignSelf: "center" }} />
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>
    </ServicesShell>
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
  hint: { fontSize: 11, color: T.muted, marginBottom: 8, lineHeight: 15 },
  mapBanner: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    marginBottom: 10,
  },
  mapBannerTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  mapBannerBody: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 16 },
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