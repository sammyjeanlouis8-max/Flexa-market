import { useRouter, useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { cancelMyReservation, fetchMyReservations, statusLabel } from "@/lib/restaurantApi";
import { restaurantTheme as T } from "@/lib/restaurantTheme";
import { useScreenText } from "@/hooks/useScreenText";

export default function MyReservationsScreen() {
  const tr = useScreenText();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [cancelling, setCancelling] = useState<number | null>(null);
  const [cancelError, setCancelError] = useState(false);

  function reservationStatus(status: string) {
    const key = "restaurant_reservation" + status.replace(/^./, (c) => c.toUpperCase());
    const label = t(key);
    return label === key ? statusLabel(status) : label;
  }

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchMyReservations({ token }));
    } catch (e: any) {
      setError(e?.message || t("restaurant_loadError"));
    }
  }, [token, t]);

  async function cancel(id: number) {
    if (cancelling !== null || !rows.some((r) => r.id === id && r.status === "pending")) return;
    setCancelling(id);
    setCancelError(false);
    try {
      const { reservation } = await cancelMyReservation(id, { token });
      setRows((current) => current.map((r) => (r.id === id ? { ...r, status: reservation.status } : r)));
    } catch {
      setCancelError(true);
    } finally {
      await load();
      setCancelling(null);
    }
  }

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  return (
    <RestaurantShell
      title={t("restaurant_myReservations") || "My reservations"}
      subtitle={t("restaurant_myReservationsSubtitle") || ""}
      scroll={false}
    >
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setCancelError(false);
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={T.accent}
          />
        }
      >
        {cancelError && (
          <Text accessibilityRole="alert" style={styles.err}>
            {t("restaurant_cancelReservationError")}
          </Text>
        )}
        {loading ? (
          <ActivityIndicator color={T.accent} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <>
            <Text style={styles.muted}>{t("restaurant_noReservations") || "No reservations yet."}</Text>
            <Pressable
              testID="auto-my-reservations-dc92437a"
              style={styles.btn}
              onPress={() => router.push("/restaurant/discover" as any)}
            >
              <Text style={styles.btnText}>{t("restaurant_discoverTitle")}</Text>
            </Pressable>
          </>
        ) : (
          rows.map((r) => (
            <View key={String(r.id)} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>#{r.id}</Text>
                <Text style={styles.badge}>{reservationStatus(String(r.status ?? ""))}</Text>
              </View>
              {["refund_pending", "refunded", "canceled"].includes(r.paymentStatus) && (
                <Text style={styles.muted} accessibilityRole="text">
                  {t(r.paymentStatus === "refund_pending" ? "restaurant_reservationPaymentPending" :
                    r.paymentStatus === "refunded" ? "restaurant_reservationPaymentRefunded" : "restaurant_reservationPaymentCanceled")}
                </Text>
              )}
              <Text style={styles.muted}>{r.restaurantName || tr("Restaurant #{0}", r.restaurantId)}</Text>
              <Text style={styles.title}>
                {r.quantity} × {r.dishName}
              </Text>
              <Text style={styles.muted}>
                {r.reservationDate} · {r.reservationTime}
              </Text>
              {r.status === "pending" && (
                <Pressable
                  accessibilityRole="button"
                  testID={`cancel-reservation-${r.id}`}
                  disabled={cancelling !== null}
                  style={styles.btn}
                  onPress={() => void cancel(r.id)}
                >
                  {cancelling === r.id ? (
                    <ActivityIndicator color={T.white} />
                  ) : (
                    <Text style={styles.btnText}>{t("restaurant_cancelReservation")}</Text>
                  )}
                </Pressable>
              )}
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
    fontSize: 10,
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
  err: { color: "#b91c1c" },
  btn: {
    marginTop: 16,
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
});
