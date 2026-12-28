import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AutopartsShell } from "@/components/autoparts/AutopartsShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { networkErrorLabel } from "@/lib/i18nLabel";
import {
  fetchMyAutopartsOrders,
  fetchStoreAutopartsOrders,
  formatAutopartsMoney,
  type AutopartsOrder,
} from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsOrdersScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { scope } = useLocalSearchParams<{ scope?: string }>();
  const storeScope = scope === "store";
  const [rows, setRows] = useState<AutopartsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rawError, setError] = useState<string | null>(null);
  const error = networkErrorLabel(rawError, t);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(storeScope ? await fetchStoreAutopartsOrders({ token }) : await fetchMyAutopartsOrders({ token }));
    } catch (e: any) {
      setError(e?.message || t("autoparts_loadError") || "Error");
      setRows([]);
    }
  }, [token, t, storeScope]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  return (
    <AutopartsShell title={storeScope ? t("autoparts_storeOrders") || "Store orders" : t("autoparts_tabOrders") || "My Orders"} scroll={false}>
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
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <Text style={styles.empty}>{t("autoparts_emptyOrdersBody") || "No orders yet."}</Text>
        ) : (
          rows.map((o) => (
            <Pressable
              key={o.id}
              style={styles.card}
              onPress={() => router.push(`/autoparts/order/${o.id}${storeScope ? "?from=store" : ""}` as any)}
            >
              <View style={styles.row}>
                <Text style={styles.title}>#{o.id}</Text>
                <Text style={styles.price}>
                  {formatAutopartsMoney(o.total ?? o.totalMinor / 100, o.currency)}
                </Text>
              </View>
              <Text style={styles.meta}>
                {o.status} · {o.paymentStatus} · {o.fulfillmentMode}
              </Text>
            </Pressable>
          ))
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  title: { fontWeight: "800", color: T.ink },
  price: { fontWeight: "800", color: T.greenSoft },
  meta: { marginTop: 4, color: T.muted, fontSize: 11, textTransform: "uppercase" },
  empty: { color: T.muted, textAlign: "center", marginTop: 24 },
  err: { color: "#B91C1C", marginTop: 16 },
});
