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
import { BeautyShell } from "@/components/beauty/BeautyShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  beautyStatusLabel,
  cancelBeautyAppointment,
  fetchMyBeautyAppointments,
  formatBeautyMoney,
  payBeautyAppointment,
  rescheduleBeautyAppointment,
  submitBeautyReview,
  verifyBeautyAppointmentPayment,
  type BeautyAppointment,
} from "@/lib/beautyApi";
import { presentBeautyPayment } from "@/lib/beautyStripePay";
import { beautyTheme as T } from "@/lib/beautyTheme";

function needsPayment(a: BeautyAppointment): boolean {
  if (a.paymentStatus === "pay_at_location") return false;
  if (["paid", "deposit_paid", "refunded"].includes(String(a.paymentStatus))) return false;
  return ["pending_confirmation", "confirmed", "rescheduled"].includes(String(a.status));
}

export default function BeautyMyAppointmentsScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<BeautyAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reviewFor, setReviewFor] = useState<number | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [rescheduleFor, setRescheduleFor] = useState<number | null>(null);
  const [rescheduleAt, setRescheduleAt] = useState("");

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await fetchMyBeautyAppointments({ token }));
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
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
      const updated = await cancelBeautyAppointment(id, { token: token! });
      setRows((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (e: any) {
      setError(e?.message || t("beauty_cancelFailed"));
    }
  }

  async function refreshPayment(id: number) {
    if (!token) return;
    setBusyId(id);
    setError(null);
    try {
      const verified = await verifyBeautyAppointmentPayment(id, { token });
      if (verified.appointment) {
        setRows((prev) => prev.map((a) => (a.id === id ? verified.appointment! : a)));
      } else {
        await load();
      }
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function retryPay(a: BeautyAppointment) {
    if (!token) return;
    setBusyId(a.id);
    setError(null);
    try {
      const paid = await payBeautyAppointment(a.id, { token }, {
        mode: a.paymentStatus === "deposit_paid" ? "full" : "full",
        idempotencyKey: `my-appt-retry-${a.id}-${Date.now()}`,
      });
      const clientSecret = paid.payment?.clientSecret;
      if (!clientSecret) {
        setError(t("beauty_paymentUnavailable") || "Payment unavailable. Try again later.");
        return;
      }
      const result = await presentBeautyPayment({
        clientSecret,
        appointmentId: a.id,
        token,
        country: user?.country,
        merchantDisplayName: "Séduire Beauty",
      });
      if (result.status === "canceled") {
        setError(t("beauty_paymentCanceled") || "Payment canceled.");
      } else if (result.status === "failed" || result.status === "unavailable") {
        setError(result.message);
      }
      // Always reconcile from server — never trust browser/sheet alone.
      const verified = await verifyBeautyAppointmentPayment(a.id, { token }).catch(() => null);
      if (verified?.appointment) {
        setRows((prev) => prev.map((row) => (row.id === a.id ? verified.appointment! : row)));
      } else {
        await load();
      }
    } catch (e: any) {
      setError(e?.message || t("beauty_bookFailed") || "Payment failed");
    } finally {
      setBusyId(null);
    }
  }

  async function submitReview(id: number) {
    if (!token) return;
    const overallRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 5)));
    setBusyId(id);
    try {
      await submitBeautyReview(id, { token }, {
        overallRating,
        comment: comment.trim() || undefined,
      });
      setReviewFor(null);
      setComment("");
      setRating("5");
      Alert.alert(t("beauty_reviewThanks") || "Thanks for your review!");
      await load();
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  async function confirmReschedule(id: number) {
    if (!token || !rescheduleAt.trim()) {
      setError(t("beauty_rescheduleRequired") || "Enter a new ISO date/time");
      return;
    }
    setBusyId(id);
    try {
      const startsAt = new Date(rescheduleAt).toISOString();
      const updated = await rescheduleBeautyAppointment(id, { token }, { startsAt });
      setRows((prev) => prev.map((a) => (a.id === id ? updated : a)));
      setRescheduleFor(null);
      setRescheduleAt("");
    } catch (e: any) {
      setError(e?.message || t("beauty_loadError"));
    } finally {
      setBusyId(null);
    }
  }

  const canCancel = (status: string) =>
    ["pending_confirmation", "confirmed", "rescheduled"].includes(status);

  return (
    <BeautyShell title={t("beauty_myAppointmentsTitle")} subtitle={t("beauty_myAppointmentsSubtitle")} scroll={false}>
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
            <Text style={styles.text}>{t("beauty_noAppointments")}</Text>
            <Pressable style={styles.btn} onPress={() => router.push("/beauty/discover" as any)}>
              <Text style={styles.btnText}>{t("beauty_tabDiscover")}</Text>
            </Pressable>
          </>
        ) : (
          rows.map((a) => (
            <View key={a.id} style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.title}>#{a.id}</Text>
                <Text style={styles.badge}>{beautyStatusLabel(a.status)}</Text>
              </View>
              <Text style={styles.svc}>{a.serviceNameSnapshot || t("beauty_services")}</Text>
              <Text style={styles.muted}>
                {new Date(a.startsAt).toLocaleString()} · {formatBeautyMoney(a.total, a.currency)}
              </Text>
              {a.paymentStatus ? (
                <Text style={styles.muted}>{beautyStatusLabel(a.paymentStatus)}</Text>
              ) : null}
              <View style={styles.actions}>
                {needsPayment(a) ? (
                  <Pressable
                    style={[styles.payBtn, busyId === a.id && { opacity: 0.6 }]}
                    disabled={busyId === a.id}
                    onPress={() => void retryPay(a)}
                  >
                    {busyId === a.id ? (
                      <ActivityIndicator color={T.white} />
                    ) : (
                      <Text style={styles.payBtnText}>
                        {t("beauty_retryPayment") || "Retry payment"}
                      </Text>
                    )}
                  </Pressable>
                ) : null}
                <Pressable
                  style={styles.refreshBtn}
                  disabled={busyId === a.id}
                  onPress={() => void refreshPayment(a.id)}
                >
                  <Text style={styles.refreshBtnText}>
                    {t("beauty_refreshStatus") || "Refresh status"}
                  </Text>
                </Pressable>
                {canCancel(a.status) ? (
                  <Pressable
                    style={styles.refreshBtn}
                    onPress={() => {
                      setRescheduleFor(a.id);
                      setRescheduleAt(a.startsAt.slice(0, 16).replace("T", " "));
                    }}
                  >
                    <Text style={styles.refreshBtnText}>
                      {t("beauty_reschedule") || "Reschedule"}
                    </Text>
                  </Pressable>
                ) : null}
                {canCancel(a.status) ? (
                  <Pressable style={styles.cancel} onPress={() => void cancel(a.id)}>
                    <Text style={styles.cancelText}>{t("beauty_cancel")}</Text>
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
                      {t("beauty_leaveReview") || "Leave a review"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {rescheduleFor === a.id ? (
                <View style={styles.reviewBox}>
                  <TextInput
                    style={styles.input}
                    value={rescheduleAt}
                    onChangeText={setRescheduleAt}
                    placeholder="YYYY-MM-DD HH:mm"
                    placeholderTextColor={T.muted}
                  />
                  <Pressable
                    style={styles.payBtn}
                    disabled={busyId === a.id}
                    onPress={() => void confirmReschedule(a.id)}
                  >
                    <Text style={styles.payBtnText}>
                      {t("beauty_confirmReschedule") || "Confirm"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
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
                    placeholder={t("beauty_reviewPlaceholder") || "How was your visit?"}
                    placeholderTextColor={T.muted}
                  />
                  <Pressable
                    style={styles.payBtn}
                    disabled={busyId === a.id}
                    onPress={() => void submitReview(a.id)}
                  >
                    <Text style={styles.payBtnText}>
                      {t("beauty_submitReview") || "Submit review"}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ))
        )}
      </ScrollView>
    </BeautyShell>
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
    backgroundColor: "rgba(139,69,87,0.1)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  svc: { fontWeight: "700", color: T.ink, marginTop: 8, fontSize: 14 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  actions: { marginTop: 10, gap: 8 },
  payBtn: {
    alignSelf: "flex-start",
    backgroundColor: T.accent,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 120,
    alignItems: "center",
  },
  payBtnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  refreshBtn: {
    alignSelf: "flex-start",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    backgroundColor: T.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  refreshBtnText: { color: T.ink, fontWeight: "800", fontSize: 13 },
  cancel: { alignSelf: "flex-start", paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
  reviewBtn: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(139,69,87,0.12)",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  reviewBtnText: { color: T.accent, fontWeight: "800", fontSize: 13 },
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
