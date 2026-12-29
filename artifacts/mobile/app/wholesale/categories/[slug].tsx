import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import {
  fetchWholesaleProducts,
  formatMoney,
  type WholesaleProduct,
} from "@/lib/wholesaleApi";
import { findWholesaleCategory } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { RetryError } from "@/components/RetryError";
import { useScreenText } from "@/hooks/useScreenText";

export default function WholesaleCategorySlugScreen() {
  const tr = useScreenText();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const rawSlug = decodeURIComponent(String(slug || ""));
  const cat = findWholesaleCategory(rawSlug);
  const category = cat?.slug ?? rawSlug;
  const title = cat?.name ?? rawSlug;
  const { token, user } = useAuth();
  const { t, tx } = useLanguage();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const country = user?.country || marketCountry || "";

  const goAdd = () => {
    if (!token) {
      router.push("/auth/login" as any);
      return;
    }
    router.push("/wholesale/seller/new" as any);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!country) {
        setError(tr("Your account country is required."));
        setRows([]);
        return;
      }
      setRows(
        await fetchWholesaleProducts(
          { country, category, limit: 50 },
          { token },
        ),
      );
    } catch (e: any) {
      setError(e?.message || tr("Could not load. Try again."));
    } finally {
      setLoading(false);
    }
  }, [token, country, category]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <WholesaleGate>
      <WholesaleShell
        title={title || t("wholesale_categoryFallback") || "Category"}
        subtitle={(t("wholesale_subtitleVerifiedDepotsIn") || "Verified depots in {{country}}")
          .replace("{{country}}", country || "—")}
      >
        <View style={styles.root}>
          {loading ? (
            <ActivityIndicator color={T.accent} />
          ) : error ? (
            <RetryError message={error} onRetry={() => load()} />
          ) : rows.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.empty}>{tr("No products in this category for")} {country}.</Text>
              <Pressable
                testID="wholesale-category-empty-add"
                style={styles.emptyCta}
                onPress={goAdd}
              >
                <Text style={styles.emptyCtaText}>
                  {tx("wholesale_addProductCta", "Add product")}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.list}>
              {rows.map((p) => (
                <Pressable
                  testID="auto-slug-c7574224"
                  key={p.id}
                  style={styles.row}
                  onPress={() => router.push(`/wholesale/products/${p.id}`)}
                >
                  {p.images?.[0] ? (
                    <Image source={{ uri: p.images[0] }} style={styles.thumb} contentFit="cover" />
                  ) : (
                    <View style={styles.thumb} />
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.title}>{p.title}</Text>
                    <Text style={styles.meta}>
                      {formatMoney(p.unitPrice, p.currency)} {tr("· MOQ")} {p.minOrderQty}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
          <Pressable
            testID="wholesale-category-add"
            style={[styles.fab, { bottom: Math.max(insets.bottom, 12) + 8 }]}
            onPress={goAdd}
            accessibilityRole="button"
            accessibilityLabel={tx("wholesale_addProductCta", "Add product")}
          >
            <Feather name="plus" size={22} color="#fff" />
            <Text style={styles.fabText}>{tx("wholesale_addProductCta", "Add")}</Text>
          </Pressable>
        </View>
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 280 },
  list: { gap: 8, paddingBottom: 72 },
  emptyWrap: { gap: 12, paddingVertical: 24 },
  emptyCta: {
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  emptyCtaText: { color: "#fff", fontWeight: "800", fontSize: 14 },
  fab: {
    position: "absolute",
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  fabText: { color: "#fff", fontWeight: "900", fontSize: 15 },
  row: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  thumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: T.mint },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
