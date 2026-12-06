import { useLocalSearchParams, useRouter } from "expo-router";
import * as Location from "expo-location";
import React, { useCallback, useEffect, useState } from "react";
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
import { servicesTheme as T } from "@/lib/servicesTheme";

type DomainFilter = "all" | "local" | "digital";

export default function ServicesDiscoverScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: shoppingCountry } = useMarketplace();
  const router = useRouter();
  const browseCountry = (user?.country?.trim() || shoppingCountry?.trim() || "").trim() || undefined;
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
  }, [token, browseCountry, q, domain, openNow, lat, lng]);

  useEffect(() => {
    const id = setTimeout(() => {
      void load();
    }, 200);
    return () => clearTimeout(id);
  }, [load]);

  const chips: Array<{ id: DomainFilter; label: string }> = [
    { id: "all", label: t("services_allDomains") || "All" },
    { id: "local", label: t("services_localServices") || "Local" },
    { id: "digital", label: t("services_digitalServices") || "Digital" },
  ];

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
            tintColor={T.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <TextInput
          style={styles.input}
          placeholder={t("services_searchPlaceholder")}
          placeholderTextColor={T.muted}
          value={q}
          onChangeText={setQ}
          autoCorrect={false}
        />
        {mapView ? (
          <View style={styles.mapBanner}>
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
        ) : null}
        {geoDenied ? (
          <Text style={styles.hint}>
            {t("services_locationPermissionHint")
              || "Location is optional. Browse by country or enable location for nearby local pros."}
          </Text>
        ) : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips}>
          {chips.map((chip) => {
            const active = domain === chip.id;
            return (
              <Pressable testID="auto-discover-bd5e8c30"
                key={chip.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setDomain(chip.id)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
          <Pressable testID="auto-discover-b2f823e5"
            style={[styles.chip, openNow && styles.chipActive]}
            onPress={() => setOpenNow((v) => !v)}
          >
            <Text style={[styles.chipText, openNow && styles.chipTextActive]}>{t("services_openNow")}</Text>
          </Pressable>
        </ScrollView>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>
            {error === "auth"
              ? t("common_sessionExpired")
              : error === "restricted"
                ? t("services_staffPreviewOnly")
                : t("services_loadError")}
          </Text>
        ) : rows.length === 0 ? (
          <Text style={styles.muted}>{t("services_emptyTitle")}</Text>
        ) : (
          rows.map((r) => (
            <Pressable testID="auto-discover-0b449ae9" key={r.id} style={styles.card} onPress={() => router.push(`/services/${r.id}` as any)}>
              <View style={styles.row}>
                <View style={styles.thumb}>
                  {(r.coverUrl || r.logoUrl) ? (
                    <Image source={{ uri: (r.coverUrl || r.logoUrl) as string }} style={styles.thumbImg} />
                  ) : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title}>{r.name}</Text>
                  <Text style={styles.muted}>
                    {(r.avgRating ?? 0) > 0 ? `★ ${(r.avgRating ?? 0).toFixed(1)} · ` : ""}
                    {r.openNow ? t("services_openNow") : t("services_closed")}
                    {r.distanceKm != null ? ` · ${r.distanceKm} km` : ` · ${r.city}`}
                  </Text>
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: T.ink,
    marginBottom: 10,
  },
  hint: { fontSize: 11, color: T.muted, marginBottom: 8, lineHeight: 15 },
  mapBanner: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    padding: 12,
    marginBottom: 10,
  },
  mapBannerTitle: { fontWeight: "800", color: T.ink, fontSize: 14 },
  mapBannerBody: { color: T.muted, fontSize: 12, marginTop: 4, lineHeight: 16 },
  chips: { marginBottom: 10, maxHeight: 44 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    marginRight: 8,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  row: { flexDirection: "row", gap: 12 },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: "rgba(15,92,58,0.08)", overflow: "hidden" },
  thumbImg: { width: "100%", height: "100%" },
  title: { fontWeight: "800", color: T.ink },
  muted: { color: T.muted, fontSize: 12, marginTop: 2 },
  err: { color: "#b91c1c", marginTop: 16 },
});
