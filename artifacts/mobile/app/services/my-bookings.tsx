import { useFocusEffect, useRouter } from "expo-router";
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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  servicesStatusLabel,
  cancelServicesBooking,
  fetchMyServicesBookings,
  formatServicesMoney,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

export default function ServicesMyBookingsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchMyServicesBookings({ token }));
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
      setRows([]);
    }
  }, [token, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function cancel(id: number) {
    try {
      const updated = await cancelServicesBooking(id, { token: token! });
      setRows((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (e: any) {
      setError(e?.message || t("services_cancelFailed"));
    }
  }

  const canCancel = (status: string) =>
    ["pending_confirmation", "confirmed", "rescheduled"].includes(status);

  return (
    <ServicesShell title={t("services_myBookingsTitle")} subtitle={t("services_myBookingsSubtitle")} scroll={false}>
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
          <>
            <Text style={styles.text}>{t("services_noBookings")}</Text>
            <Pressable testID="auto-my-bookings-a684278a" style={styles.btn} onPress={() => router.push("/services/discover" as any)}>
              <Text style={styles.btnText}>{t("services_tabDiscover")}</Text>
            </Pressable>
          </>
        ) : (
          rows.map((a) => (
            <View key={a.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>#{a.id}</Text>
                <Text style={styles.badge}>{servicesStatusLabel(a.status)}</Text>
              </View>
              <Text style={styles.svc}>{a.serviceNameSnapshot || t("services_services")}</Text>
              <Text style={styles.muted}>
                {new Date(a.startsAt).toLocaleString()} · {formatServicesMoney(a.total, a.currency)}
              </Text>
              {a.paymentStatus ? (
                <Text style={styles.muted}>{servicesStatusLabel(a.paymentStatus)}</Text>
              ) : null}
              <View style={styles.actions}>
                {["confirmed", "on_the_way", "arrived", "in_progress"].includes(a.status) ? (
                  <Pressable testID="auto-my-bookings-b7fd7d97"
                    style={styles.pinBtn}
                    onPress={() => router.push(`/services/pins?bookingId=${a.id}` as any)}
                  >
                    <Text style={styles.pinBtnText}>
                      {t("services_safetyEnterPins") || "Enter PINs"}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable testID="auto-my-bookings-3ccf4471"
                  style={styles.safetyLink}
                  onPress={() => router.push("/services/safety" as any)}
                >
                  <Text style={styles.safetyLinkText}>
                    {t("services_safetyCenter") || "Safety Center"}
                  </Text>
                </Pressable>
                {canCancel(a.status) ? (
                  <Pressable testID="auto-my-bookings-489b1075" style={styles.cancel} onPress={() => void cancel(a.id)}>
                    <Text style={styles.cancelText}>{t("services_cancel")}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </ServicesShell>
  );
}

const styles = StyleSheet.create({
  text: { fontWeight: "700", color: T.ink },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  badge: {
    color: T.accent,
    fontWeight: "700",
    fontSize: 11,
    textTransform: "capitalize",
    backgroundColor: "rgba(15,92,58,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  svc: { fontWeight: "700", color: T.ink, marginTop: 8, fontSize: 14 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10, alignItems: "center" },
  pinBtn: {
    backgroundColor: T.orange,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pinBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  safetyLink: { paddingVertical: 8, paddingHorizontal: 4 },
  safetyLinkText: { color: T.green, fontWeight: "800", fontSize: 12 },
  cancel: { paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
  btn: {
    marginTop: 14,
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  btnText: { color: T.white, fontWeight: "800" },
  err: { color: "#b91c1c", marginTop: 12 },
});
