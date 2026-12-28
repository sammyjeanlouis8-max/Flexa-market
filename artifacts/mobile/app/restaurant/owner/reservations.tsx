import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { getApiBase } from "@/lib/api";
import { fetchRestaurantReservations, statusLabel } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

const reservationActions: Record<string, string[]> = {
  pending: ["confirmed", "rejected"],
  confirmed: ["completed", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
};

export default function OwnerReservationsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!restaurantId || !token) return;
    setError(null);
    try {
      setRows(await fetchRestaurantReservations(restaurantId, { token }));
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [restaurantId, token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function patch(id: number, status: string) {
    if (busy || !token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/restaurants/me/reservations/${id}`, {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t("restaurant_updateErrorLabel"));
      await load();
    } catch (e: any) {
      await load();
      setError(e?.message || t("restaurant_updateErrorLabel"));
    } finally { setBusy(false); }
  }

  return (
    <RestaurantShell title={t("restaurant_reservations") || "Reservations"} subtitle={t("restaurant_myReservationsSubtitle") || ""} scroll={false}>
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
        {error && <Text style={styles.err}>{error}</Text>}
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : rows.length === 0 ? (
          <Text style={styles.muted}>{t("restaurant_noReservations") || "No reservations yet."}</Text>
        ) : (
          rows.map((r) => (
            <View key={String(r.id)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>#{r.id}</Text>
                <Text style={styles.badge}>{statusLabel(String(r.status || ""), t)}</Text>
              </View>
              <Text style={styles.muted}>
                {r.quantity} × {r.dishName}
              </Text>
              {["refund_pending", "refunded", "canceled"].includes(r.paymentStatus) && (
                <Text style={styles.muted} accessibilityRole="text">
                  {t(r.paymentStatus === "refund_pending" ? "restaurant_reservationPaymentPending" :
                    r.paymentStatus === "refunded" ? "restaurant_reservationPaymentRefunded" : "restaurant_reservationPaymentCanceled")}
                </Text>
              )}
              <Text style={styles.muted}>{r.reservationDate} · {r.reservationTime}</Text>
              {r.specialInstructions ? <Text style={styles.muted}>{r.specialInstructions}</Text> : null}
              <View style={styles.row}>
                {(reservationActions[r.status] ?? []).map((s) => (
                  <Pressable testID="auto-reservations-ffcb651c" key={s} accessibilityRole="button" disabled={busy} style={styles.mini} onPress={() => void patch(Number(r.id), s)}>
                    <Text style={styles.miniText}>{t("restaurant_action_" + s)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between" },
  title: { fontWeight: "900", color: T.ink },
  badge: {
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    color: T.accent,
    backgroundColor: "rgba(26,107,71,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    overflow: "hidden",
  },
  muted: { marginTop: 4, fontSize: 12, color: T.muted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  mini: {
    minHeight: 44, justifyContent: "center",
    backgroundColor: "rgba(26,107,71,0.08)",
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  miniText: { fontSize: 12, fontWeight: "800", color: T.accent },
  err: { color: "#b91c1c" },
});
