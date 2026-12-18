import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useMarketplace } from "@/context/MarketplaceContext";
import { fetchWholesaleProducts } from "@/lib/wholesaleApi";
import { WHOLESALE_CATEGORIES, findWholesaleCategory } from "@/lib/wholesaleTaxonomy";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

export default function WholesaleCategoriesScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const { country: marketCountry } = useMarketplace();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const country = user?.country || marketCountry || "";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!country) {
        setError("Your account country is required.");
        setCounts({});
        return;
      }
      const products = await fetchWholesaleProducts({ country, limit: 100 }, { token });
      const map: Record<string, number> = {};
      for (const p of products) {
        const resolved = findWholesaleCategory(p.category);
        if (!resolved) continue;
        map[resolved.slug] = (map[resolved.slug] || 0) + 1;
      }
      setCounts(map);
    } catch (e: any) {
      setError(e?.message || "Failed to load categories");
    } finally {
      setLoading(false);
    }
  }, [token, country]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const subtitle = useMemo(
    () => (country ? `B2B wholesale categories · ${country}` : "Browse by category"),
    [country],
  );

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleCategories") || "Categories"} subtitle={subtitle}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            {WHOLESALE_CATEGORIES.map((c) => {
              const count = counts[c.slug] ?? 0;
              return (
                <Pressable
                  key={c.slug}
                  testID={`wholesale-category-${c.slug}`}
                  style={styles.row}
                  onPress={() => router.push(`/wholesale/categories/${encodeURIComponent(c.slug)}` as any)}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title}>{c.name}</Text>
                    <Text style={styles.subs} numberOfLines={1}>
                      {c.subcategories.slice(0, 3).join(" · ")}
                    </Text>
                  </View>
                  <Text style={styles.meta}>{count > 0 ? String(count) : "—"}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, paddingBottom: 24 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    gap: 10,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  subs: { marginTop: 2, fontSize: 11, fontWeight: "500", color: T.muted },
  meta: { fontSize: 13, fontWeight: "800", color: T.accent },
  error: { color: "#B91C1C" },
});
