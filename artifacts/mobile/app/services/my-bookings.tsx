import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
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
  payServicesBooking,
  submitServicesReview,
  type ServicesBooking,
} from "@/lib/servicesApi";
import { presentServicesPayment } from "@/lib/servicesStripePay";
import { servicesTheme as T } from "@/lib/servicesTheme";

function needsPayment(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return !s || s === "unpaid" || s === "pending" || s === "requires_payment" || s === "failed";
}

export default function ServicesMyBookingsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewFor, setReviewFor] = useState<number | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);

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

  async function retryPay(id: number) {
    if (!token) return;
    setBusyId(id);
    setError(null);
    try {
      const paid = await payServicesBooking(id, { token }, { mode: "full" });
      const clientSecret = paid.payment?.clientSecret;
      if (!clientSecret) {
        setError(t("services_paymentUnavailable") || "Payment unavailable");
        return;
      }
      const result = await presentServicesPayment({
        clientSecret,
        bookingId: id,
        token,
        merchantDisplayName: "Flexa Services",
      });
      if (result.status === "completed" || result.status === "pending_verification") {
        await load();
      } else if (result.status === "failed" || result.status === "unavailable") {
        setError(result.message);
      }
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function submitReview(id: number) {
    if (!token) return;
    const overallRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
    setBusyId(id);
    try {
      await submitServicesReview(id, { token }, {
        overallRating,
        comment: comment.trim() || undefined,
      });
      setReviewFor(null);
      setComment("");
      setRating("5");
      Alert.alert(t("services_reviewThanks") || "Thanks for your review!");
      await load();
    } catch (e: any) {
      setError(e?.message || t("services_loadError"));
    } finally {
      setBusyId(null);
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
            <Pressable style={styles.quotesLink} onPress={() => router.push("/services/my-quotes" as any)}>
              <Text style={styles.safetyLinkText}>{t("services_myQuotes") || "My quotes"}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable style={styles.quotesLink} onPress={() => router.push("/services/my-quotes" as any)}>
              <Text style={styles.safetyLinkText}>{t("services_myQuotes") || "My quotes"}</Text>
            </Pressable>
            {rows.map((a) => (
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
                  {needsPayment(a.paymentStatus) && a.status !== "cancelled" && a.status !== "completed" ? (
                    <Pressable
                      style={styles.payBtn}
                      disabled={busyId === a.id}
                      onPress={() => void retryPay(a.id)}
                    >
                      <Text style={styles.pinBtnText}>
                        {t("services_retryPayment") || "Pay now"}
                      </Text>
                    </Pressable>
                  ) : null}
                  {a.status === "completed" ? (
                    <Pressable
                      style={styles.reviewBtn}
                      onPress={() => {
                        setReviewFor(a.id);
                        setRating("5");
                        setComment("");
                      }}
                    >
                      <Text style={styles.reviewBtnText}>
                        {t("services_leaveReview") || "Leave a review"}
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
                {reviewFor === a.id ? (
                  <View style={styles.reviewBox}>
                    <TextInput
                      style={styles.input}
                      value={rating}
                      onChangeText={setRating}
                      keyboardType="number-pad"
                      placeholder="1-5"
                      placeholderTextColor={T.muted}
                    />
                    <TextInput
                      style={[styles.input, { minHeight: 72 }]}
                      value={comment}
                      onChangeText={setComment}
                      multiline
                      placeholder={t("services_reviewPlaceholder") || "How was the service?"}
                      placeholderTextColor={T.muted}
                    />
                    <Pressable
                      style={styles.payBtn}
                      disabled={busyId === a.id}
                      onPress={() => void submitReview(a.id)}
                    >
                      <Text style={styles.pinBtnText}>
                        {t("services_submitReview") || "Submit review"}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
          </>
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
  payBtn: {
    backgroundColor: T.accent,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reviewBtn: {
    backgroundColor: "rgba(15,92,58,0.1)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reviewBtnText: { color: T.accent, fontWeight: "800", fontSize: 12 },
  pinBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  safetyLink: { paddingVertical: 8, paddingHorizontal: 4 },
  safetyLinkText: { color: T.green, fontWeight: "800", fontSize: 12 },
  quotesLink: { paddingVertical: 8, marginBottom: 4 },
  cancel: { paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
  reviewBox: { marginTop: 10, gap: 8 },
  input: {
    backgroundColor: T.blushSoft,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
  },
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
