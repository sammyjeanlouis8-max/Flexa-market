import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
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
import { fetchAutopartsRequests } from "@/lib/autopartsApi";
import { autopartsTheme as T } from "@/lib/autopartsTheme";

export default function AutopartsRequestsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchAutopartsRequests({ token });
      setRows(Array.isArray(data) ? data : (data as any)?.requests || []);
    } catch (e: any) {
      setRows([]);
      setError(e?.message || t("autoparts_loadError") || "Could not load");
    }
  }, [token, t]);

  useEffect(() => {
    setLoading(true);
    void load().finally(() => setLoading(false));
  }, [load]);

  return (
    <AutopartsShell title={t("autoparts_myRequests") || "My requests"} scroll={false}>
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
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <Pressable style={styles.action} onPress={() => router.push("/autoparts/request" as any)}>
          <Text style={styles.actionText}>+ {t("autoparts_requestPart") || "Request"}</Text>
        </Pressable>
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 20 }} />
        ) : error ? (
          <Text style={styles.error}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{t("autoparts_emptyRequestsTitle") || "No requests"}</Text>
            <Text style={styles.emptyBody}>
              {t("autoparts_emptyRequestsBody") || "Create a part request to receive offers."}
            </Text>
            <Pressable style={styles.cta} onPress={() => router.push("/autoparts/request" as any)}>
              <Text style={styles.ctaText}>{t("autoparts_requestPart") || "Request a part"}</Text>
            </Pressable>
          </View>
        ) : (
          rows.map((row) => (
            <View key={row.id} style={styles.card}>
              <Text style={styles.title}>{row.title}</Text>
              <Text style={styles.meta}>
                {[row.vehicleMake, row.vehicleModel, row.vehicleYear].filter(Boolean).join(" ") || "—"}
                {row.oemNumber ? ` · OEM ${row.oemNumber}` : ""}
              </Text>
              <Text style={styles.status}>
                {row.status}
                {row.offerCount != null ? ` · ${row.offerCount} offers` : ""}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </AutopartsShell>
  );
}

const styles = StyleSheet.create({
  action: {
    backgroundColor: T.white,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionText: { color: T.accent, fontWeight: "800", fontSize: 11 },
  error: { color: "#b91c1c", fontSize: 13 },
  empty: {
    alignItems: "center",
    padding: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    backgroundColor: T.white,
    gap: 8,
  },
  emptyTitle: { fontWeight: "800", color: T.ink },
  emptyBody: { color: T.muted, fontSize: 12, textAlign: "center" },
  cta: {
    marginTop: 8,
    backgroundColor: T.accent,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  ctaText: { color: T.white, fontWeight: "800", fontSize: 12 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.border,
    padding: 12,
    marginBottom: 8,
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 14 },
  meta: { marginTop: 4, color: T.muted, fontSize: 12 },
  status: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "800",
    color: T.accent,
    textTransform: "uppercase",
  },
});
