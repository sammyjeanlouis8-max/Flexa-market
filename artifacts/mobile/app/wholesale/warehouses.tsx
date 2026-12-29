import { Feather } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AlibabaManufacturerCard,
  groupNativeManufacturers,
} from "@/components/wholesale/AlibabaManufacturerCard";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { resolveStaffBrowseCountry } from "@/lib/staffBrowseCountry";
import {
  fetchWarehouses,
  fetchWholesaleProductsPage,
  type WholesaleProduct,
  type WholesaleWarehouse,
} from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleWarehousesBrowseScreen() {
  const tr = useScreenText();
  const { token, user } = useAuth();
  const { country } = useMarketplace();
  const browse = resolveStaffBrowseCountry({ user, marketCountry: country });
  const { t } = useLanguage();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [warehouses, setWarehouses] = useState<WholesaleWarehouse[]>([]);
  const [products, setProducts] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const marketplaceCountry = browse.allCountries
    ? ""
    : browse.country || user?.country || country || "Haiti";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [wh, page] = await Promise.all([
        fetchWarehouses(
          {
            country: browse.allCountries ? undefined : marketplaceCountry || undefined,
            verified: true,
            limit: 50,
          },
          { token: token ?? null },
        ).catch(() => [] as WholesaleWarehouse[]),
        fetchWholesaleProductsPage(
          {
            q: q.trim() || undefined,
            country: browse.allCountries ? undefined : marketplaceCountry || undefined,
            limit: 80,
            offset: 0,
          },
          { token: token ?? null },
        ),
      ]);
      setWarehouses(wh);
      setProducts(page.products || []);
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, q, marketplaceCountry, browse.allCountries]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const makers = useMemo(() => {
    const grouped = groupNativeManufacturers(products);
    if (grouped.length > 0) return grouped;
    return warehouses.map((w) => ({
      sellerId: w.sellerId,
      name: w.sellerName || w.name,
      avatar: null as string | null,
      verified: w.verificationStatus === "verified",
      city: w.city,
      country: w.country,
      warehouseName: w.name,
      productCount: 0,
      products: [] as WholesaleProduct[],
    }));
  }, [products, warehouses]);

  return (
    <WholesaleGate>
      <WholesaleShell
        title={t("wholesale_manufacturersTitle") || "Manufacturers"}
        subtitle={
          t("wholesale_manufacturersSubtitle")
          || "Verified suppliers with warehouse stock and MOQ pricing"
        }
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.modeTabs}>
          {[
            { label: t("wholesale.home.aiMode") || t("wholesale_modeAi") || "AI Mode", href: "/wholesale/search" },
            { label: t("wholesale.home.products") || t("wholesale_modeProducts") || "Products", href: "/wholesale" },
            { label: t("wholesale_manufacturersTitle") || t("wholesale_modeManufacturers") || "Manufacturers", href: "/wholesale/warehouses", on: true },
            { label: t("wholesale.home.global") || t("wholesale_modeGlobal") || "Global", href: "/wholesale/map" },
          ].map((tab) => (
            <Pressable
              key={tab.href}
              accessibilityRole="tab"
              accessibilityState={{ selected: !!tab.on }}
              onPress={() => !tab.on && router.push(tab.href as any)}
              style={styles.modeTab}
            >
              <Text style={[styles.modeTabText, tab.on && styles.modeTabOn]}>{tab.label}</Text>
              {tab.on ? <View style={styles.modeUnderline} /> : null}
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.searchRow}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder={t("wholesale_searchManufacturers") || "Search manufacturers…"}
            placeholderTextColor={T.muted}
            style={styles.search}
            onSubmitEditing={() => void load()}
            returnKeyType="search"
          />
          <Pressable
            testID="alibaba-fabricants-search"
            accessibilityLabel={t("wholesale_searchManufacturers")}
            style={styles.searchBtn}
            onPress={() => void load()}
          >
            <Feather name="search" size={20} color={T.white} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <RetryError message={error} onRetry={() => load()} />
        ) : makers.length === 0 ? (
          <Text style={styles.empty}>
            {t("wholesale_noManufacturers") || "No verified manufacturers yet."}
          </Text>
        ) : (
          <View style={styles.list} testID="alibaba-fabricants-feed">
            {makers.map((m) => (
              <AlibabaManufacturerCard key={m.sellerId} item={m} />
            ))}
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  modeTabs: {
    flexDirection: "row",
    gap: 16,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  modeTab: { paddingBottom: 8 },
  modeTabText: { fontSize: 14, fontWeight: "600", color: T.muted },
  modeTabOn: { fontWeight: "800", color: T.ink },
  modeUnderline: {
    marginTop: 6,
    alignSelf: "center",
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: T.forest,
  },
  searchRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  search: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#E5E5E5",
    paddingHorizontal: 14,
    color: T.ink,
    fontSize: 14,
  },
  searchBtn: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: T.forest,
    alignItems: "center",
    justifyContent: "center",
  },
  list: { gap: 12 },
  empty: { marginTop: 20, textAlign: "center", color: T.muted, fontSize: 13 },
  error: { marginTop: 12, color: T.danger, fontSize: 13 },
});
