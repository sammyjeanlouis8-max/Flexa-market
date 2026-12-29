import { useLocalSearchParams, useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { useLanguage } from "@/context/LanguageContext";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { fetchAdminFlags, type WholesaleProduct } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminFlaggedProductsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const { country } = useLocalSearchParams<{ country?: string }>();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [rows, setRows] = useState<WholesaleProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [attempt, retry] = React.useReducer(n => n + 1, 0);
  useFocusEffect(useCallback(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError(null);
    fetchAdminFlags({ token, page, signal, country }).then(data => {
      if (signal.aborted) return;
      if (page > 1 && !data.products.length) {
        setPage(page - 1);
        return;
      }
      setRows(data.products);
      setHasMore(data.hasMore);
      setLoading(false);
    }).catch(() => {
      if (!signal.aborted) {
        setError(t("wholesale_adminLoadFailed"));
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [token, page, attempt, t, country]));

  return (
    <WholesaleGate>
      <WholesaleShell title={t("wholesale_titleAdminFlags") || "Flagged products"} subtitle={t("wholesale_subtitleAdminFlags") || "Active listings missing photos or warehouse"}>
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Pressable onPress={() => retry()} style={styles.row}><Text style={styles.error}>{error} · {t("wholesale_retry")}</Text></Pressable>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{tr("No integrity flags.")}</Text>
        ) : (
          <View style={styles.list}>
            {rows.map((p) => (
              <Pressable testID="auto-flags-84b8b607" key={p.id} style={styles.row} onPress={() => router.push(`/wholesale/products/${p.id}`)}>
                <Text style={styles.title}>{p.title}</Text>
                <Text style={styles.meta}>
                  {[(p.images?.length || 0) < 1 && tr("No photo"), p.warehouseId ? `${tr("Depot")} #${p.warehouseId}` : tr("No depot")].filter(Boolean).join(" · ")}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {!loading && (page > 1 || hasMore) && (
          <View style={styles.pager}>
            <Pressable disabled={page <= 1} onPress={() => setPage(page - 1)} style={styles.row}>
              <Text style={[styles.title, page <= 1 && { opacity: 0.4 }]}>{t("wholesale_prevPage")}</Text>
            </Pressable>
            <Text style={styles.title}>{page}</Text>
            <Pressable disabled={!hasMore || !!error} onPress={() => setPage(page + 1)} style={styles.row}>
              <Text style={[styles.title, (!hasMore || !!error) && { opacity: 0.4 }]}>{t("wholesale_nextPage")}</Text>
            </Pressable>
          </View>
        )}
      </WholesaleShell>
    </WholesaleGate>
  );
}

const styles = StyleSheet.create({
  pager: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16, flexWrap: "wrap" },
  list: { gap: 8 },
  row: {
    backgroundColor: T.white,
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontSize: 14, fontWeight: "700", color: T.ink },
  meta: { marginTop: 2, fontSize: 12, color: T.muted },
  empty: { color: T.muted },
  error: { color: T.danger, fontWeight: "700" },
});
