import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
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
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  fetchAutopartsGarage,
  fetchAutopartsStores,
  type AutopartsGarageVehicle,
  type AutopartsStore,
} from "@/lib/autopartsApi";
import {
  AUTOPARTS_HERO_BANNER,
  AUTOPARTS_HOME_CATEGORIES,
  AUTOPARTS_PRIMARY_CATEGORIES,
  AUTOPARTS_VEHICLE_PHOTO,
} from "@/lib/autopartsCategoriesCatalog";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsHubScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<AutopartsStore[]>([]);
  const [garage, setGarage] = useState<AutopartsGarageVehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      const [stores, vehicles] = await Promise.all([
        fetchAutopartsStores({ country: user?.country || "Haiti", limit: 12 }, { token }),
        fetchAutopartsGarage({ token }).catch(() => [] as AutopartsGarageVehicle[]),
      ]);
      setRows(stores);
      setGarage(vehicles);
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Could not load stores");
      setRows([]);
    }
  }, [token, user?.country, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  const makes = useMemo(
    () => [...new Set(garage.map((v) => v.make).filter(Boolean))].sort(),
    [garage],
  );
  const models = useMemo(
    () =>
      [...new Set(garage.filter((v) => !make || v.make === make).map((v) => v.model).filter(Boolean))].sort(),
    [garage, make],
  );
  const years = useMemo(
    () =>
      [
        ...new Set(
          garage
            .filter((v) => (!make || v.make === make) && (!model || v.model === model))
            .map((v) => String(v.year))
            .filter(Boolean),
        ),
      ].sort((a, b) => Number(b) - Number(a)),
    [garage, make, model],
  );

  const goSearch = () => {
    router.push(
      `/autoparts/categories${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}` as any,
    );
  };

  const goVehicle = () => {
    const params = new URLSearchParams();
    if (make) params.set("make", make);
    if (model) params.set("model", model);
    if (year) params.set("year", year);
    const qs = params.toString();
    router.push((qs ? `/autoparts/garage?${qs}` : "/autoparts/garage") as any);
  };

  return (
    <AutopartsShell compactHeader scroll={false}>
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
        <View style={styles.hero}>
          <Image source={AUTOPARTS_HERO_BANNER} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <View style={styles.heroScrim} />
          <Text style={styles.heroTitle}>
            {t("autoparts_heroTitle") || "Find the Right Part"}{" "}
            <Text style={styles.heroAccent}>
              {t("autoparts_heroTitleAccent") || "for Your Vehicle"}
            </Text>
          </Text>
          <Text style={styles.heroBody}>
            {t("autoparts_heroSubtitle") || "Quality auto parts for your vehicle."}
          </Text>
          <Pressable
            style={styles.exploreBtn}
            onPress={() => router.push("/autoparts/categories" as any)}
            testID="autoparts-explore-parts"
          >
            <Text style={styles.exploreBtnText}>
              {t("autoparts_exploreParts") || "Explore Parts"} →
            </Text>
          </Pressable>
        </View>

        <View style={styles.searchRow}>
          <Feather name="search" size={16} color={T.muted} style={{ marginLeft: 12 }} />
          <TextInput
            style={styles.searchInput}
            value={q}
            onChangeText={setQ}
            placeholder={t("autoparts_searchPlaceholder") || "Search parts, OEM, brand…"}
            placeholderTextColor={T.muted}
            returnKeyType="search"
            onSubmitEditing={goSearch}
            testID="autoparts-search-input"
          />
          <Pressable style={styles.searchBtn} onPress={goSearch}>
            <Text style={styles.searchBtnText}>{t("search") || "Search"}</Text>
          </Pressable>
        </View>

        <View style={styles.scanRow} testID="autoparts-scan-actions">
          <Pressable
            style={[styles.scanCard, { backgroundColor: "#E8F5EE" }]}
            onPress={() => router.push("/smart-scan?mode=photo" as any)}
          >
            <Feather name="camera" size={18} color={T.greenSoft} />
            <Text style={styles.scanTitle}>{t("autoparts_searchByPhoto") || "Search by Photo"}</Text>
            <Text style={styles.scanSub}>{t("autoparts_searchByPhotoSub") || "Take or upload a part photo."}</Text>
          </Pressable>
          <Pressable
            style={[styles.scanCard, { backgroundColor: "#FFF3E8" }]}
            onPress={() => router.push("/smart-scan?mode=barcode" as any)}
          >
            <Feather name="maximize" size={18} color={T.orange} />
            <Text style={styles.scanTitle}>{t("autoparts_scanBarcode") || "Scan Barcode"}</Text>
            <Text style={styles.scanSub}>{t("autoparts_scanBarcodeSub") || "Find by product barcode."}</Text>
          </Pressable>
          <Pressable
            style={[styles.scanCard, { backgroundColor: "#EEF0FF" }]}
            onPress={() => router.push("/smart-scan?mode=qr" as any)}
          >
            <Feather name="grid" size={18} color="#4F46E5" />
            <Text style={styles.scanTitle}>{t("autoparts_scanQr") || "Scan QR Code"}</Text>
            <Text style={styles.scanSub}>{t("autoparts_scanQrSub") || "Quick product search."}</Text>
          </Pressable>
        </View>

        <View style={styles.vehicleCard} testID="autoparts-shop-by-vehicle">
          <View style={styles.vehicleHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionTitle}>
                <Feather name="truck" size={14} color={T.greenSoft} />{" "}
                {t("autoparts_shopByVehicle") || "Shop by Vehicle"}
              </Text>
              <Text style={styles.vehicleSub}>
                {t("autoparts_shopByVehicleSub") || "Find compatible parts for your car."}
              </Text>
            </View>
            <Image source={AUTOPARTS_VEHICLE_PHOTO} style={styles.vehiclePhoto} contentFit="cover" />
          </View>
          <View style={styles.vehicleRow}>
            <Pressable
              style={styles.select}
              onPress={() => {
                const next = makes[(makes.indexOf(make) + 1) % Math.max(makes.length, 1)] || "";
                setMake(makes.length ? next : "");
                setModel("");
                setYear("");
              }}
            >
              <Text style={styles.selectText} numberOfLines={1}>
                {make || t("autoparts_make") || "Make"}
              </Text>
            </Pressable>
            <Pressable
              style={styles.select}
              onPress={() => {
                const next = models[(models.indexOf(model) + 1) % Math.max(models.length, 1)] || "";
                setModel(models.length ? next : "");
                setYear("");
              }}
            >
              <Text style={styles.selectText} numberOfLines={1}>
                {model || t("autoparts_model") || "Model"}
              </Text>
            </Pressable>
            <Pressable
              style={styles.select}
              onPress={() => {
                const next = years[(years.indexOf(year) + 1) % Math.max(years.length, 1)] || "";
                setYear(years.length ? next : "");
              }}
            >
              <Text style={styles.selectText} numberOfLines={1}>
                {year || t("autoparts_year") || "Year"}
              </Text>
            </Pressable>
            <Pressable style={styles.findPartsBtn} onPress={goVehicle}>
              <Text style={styles.findPartsText}>{t("autoparts_findParts") || "Find Parts"}</Text>
            </Pressable>
          </View>
          {garage.length === 0 ? (
            <Pressable onPress={() => router.push("/autoparts/garage" as any)}>
              <Text style={styles.garageHint}>
                {t("autoparts_addVehicle") || "Add"} — {t("autoparts_emptyGarageBody") || "Add a vehicle to filter compatible parts."}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>{t("autoparts_categoriesTitle") || "Popular Categories"}</Text>
          <Pressable onPress={() => router.push("/autoparts/categories" as any)}>
            <Text style={styles.seeAll}>
              {(t("autoparts_seeAllCount") || "See All ({{count}})").replace(
                "{{count}}",
                String(AUTOPARTS_PRIMARY_CATEGORIES.length),
              )}
            </Text>
          </Pressable>
        </View>
        <View style={styles.catGrid} testID="autoparts-category-grid">
          {AUTOPARTS_HOME_CATEGORIES.map((c) => (
            <Pressable
              key={c.slug}
              style={styles.catTile}
              onPress={() => router.push(`/autoparts/categories?c=${c.slug}` as any)}
              testID={`autoparts-cat-${c.slug}`}
            >
              <Image source={c.photo} style={styles.catPhoto} contentFit="cover" />
              <Text style={styles.catLabel} numberOfLines={2}>
                {t(c.labelKey) || c.fallback}
              </Text>
            </Pressable>
          ))}
        </View>

        <Pressable
          style={styles.registerCta}
          onPress={() => router.push("/autoparts/register" as any)}
          testID="autoparts-register-cta"
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.registerTitle}>
              {t("autoparts_registerCta") || "Become an Auto Parts Seller"}
            </Text>
            <Text style={styles.registerBody}>
              {t("autoparts_registerHint") ||
                "Reach customers looking for automotive parts and accessories."}
            </Text>
          </View>
          <View style={styles.registerPill}>
            <Text style={styles.registerPillText}>{t("autoparts_register") || "Register Store"}</Text>
          </View>
        </Pressable>

        <View style={styles.sectionHead}>
          <Text style={styles.sectionTitle}>
            {t("autoparts_storesDirectory") || "Nearby Auto Parts Stores"}
          </Text>
          <Pressable onPress={() => router.push("/autoparts/stores" as any)}>
            <Text style={styles.seeAll}>{t("autoparts_seeAll") || "See all"}</Text>
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 16 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>
              {t("autoparts_emptyStoresTitle") || "No stores available in your area yet."}
            </Text>
            <Text style={styles.emptyBody}>
              {t("autoparts_emptyStoresBody") ||
                "Approved Auto Parts stores will appear here when available."}
            </Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {rows.map((store) => {
              const hasRating = (store.ratingCount || 0) > 0 && (store.avgRating || 0) > 0;
              return (
                <Pressable
                  key={store.id}
                  style={styles.storeCard}
                  onPress={() => router.push(`/autoparts/${store.id}` as any)}
                >
                  <View style={styles.storeCover}>
                    {store.coverUrl || store.logoUrl ? (
                      <Image
                        source={{ uri: (store.coverUrl || store.logoUrl) as string }}
                        style={StyleSheet.absoluteFillObject}
                        contentFit="cover"
                      />
                    ) : (
                      <Text style={styles.thumbLetter}>{store.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {store.name}{store.identityVerifiedBadge ? " ✓" : ""}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {[store.city, store.country].filter(Boolean).join(", ")}
                  </Text>
                  {hasRating ? (
                    <Text style={styles.rating}>★ {(store.avgRating || 0).toFixed(1)} ({store.ratingCount})</Text>
                  ) : null}
                  <Text style={styles.viewStore}>{t("autoparts_viewStore") || "View Store"} →</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  hero: {
    borderRadius: 18,
    padding: 18,
    marginBottom: 12,
    overflow: "hidden",
    minHeight: 168,
    justifyContent: "flex-end",
  },
  heroScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(11,57,41,0.72)",
  },
  heroTitle: { color: T.white, fontSize: 24, fontWeight: "900", lineHeight: 30 },
  heroAccent: { color: "#A7F3D0" },
  heroBody: { color: "rgba(255,255,255,0.88)", fontSize: 13, marginTop: 8, lineHeight: 18 },
  exploreBtn: {
    alignSelf: "flex-start",
    marginTop: 14,
    backgroundColor: T.orange,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  exploreBtnText: { color: T.white, fontSize: 13, fontWeight: "800" },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    marginBottom: 10,
  },
  searchInput: { flex: 1, paddingVertical: 12, paddingHorizontal: 8, fontSize: 14, color: T.ink },
  searchBtn: {
    marginRight: 6,
    backgroundColor: T.greenSoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchBtnText: { color: T.white, fontSize: 12, fontWeight: "800" },
  scanRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
  scanCard: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: "center",
  },
  scanTitle: { marginTop: 6, fontSize: 10, fontWeight: "800", color: T.green, textAlign: "center" },
  scanSub: { marginTop: 2, fontSize: 9, color: T.muted, textAlign: "center", lineHeight: 12 },
  vehicleCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 14,
  },
  vehicleHead: { flexDirection: "row", gap: 10, alignItems: "center" },
  vehicleSub: { fontSize: 11, color: T.muted, marginTop: 2 },
  vehiclePhoto: { width: 72, height: 48, borderRadius: 10 },
  vehicleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  select: {
    minWidth: "30%",
    flexGrow: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.blush,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  selectText: { fontSize: 12, fontWeight: "700", color: T.ink },
  findPartsBtn: {
    borderRadius: 12,
    backgroundColor: T.green,
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: "center",
  },
  findPartsText: { color: T.white, fontSize: 12, fontWeight: "800" },
  garageHint: { marginTop: 10, fontSize: 11, color: T.muted },
  registerCta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 14,
    marginTop: 8,
    marginBottom: 16,
  },
  registerTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  registerBody: { fontSize: 12, color: T.muted, marginTop: 2 },
  registerPill: { backgroundColor: T.orange, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  registerPillText: { color: T.white, fontSize: 11, fontWeight: "800" },
  sectionHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 4, marginBottom: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: T.ink },
  seeAll: { fontSize: 12, fontWeight: "700", color: T.greenSoft },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  catTile: {
    width: "23%",
    flexGrow: 1,
    maxWidth: "24%",
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    overflow: "hidden",
  },
  catPhoto: { width: "100%", aspectRatio: 1, backgroundColor: T.blushSoft },
  catLabel: {
    paddingHorizontal: 4,
    paddingVertical: 6,
    fontSize: 10,
    fontWeight: "800",
    color: T.green,
    textAlign: "center",
  },
  storeCard: {
    width: 220,
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: T.border,
    padding: 10,
  },
  storeCover: {
    height: 96,
    borderRadius: 12,
    backgroundColor: T.blushSoft,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: 8,
  },
  thumbLetter: { fontSize: 18, fontWeight: "900", color: T.green },
  cardTitle: { fontSize: 14, fontWeight: "800", color: T.ink },
  cardMeta: { fontSize: 11, color: T.muted, marginTop: 2 },
  rating: { fontSize: 12, fontWeight: "700", color: T.ink, marginTop: 4 },
  viewStore: { marginTop: 8, fontSize: 12, fontWeight: "800", color: T.greenSoft },
  empty: { padding: 20, alignItems: "center" },
  emptyTitle: { fontSize: 15, fontWeight: "800", color: T.ink, textAlign: "center" },
  emptyBody: { fontSize: 13, color: T.muted, textAlign: "center", marginTop: 6 },
  err: { color: "#B91C1C", fontSize: 13, marginTop: 12 },
});
