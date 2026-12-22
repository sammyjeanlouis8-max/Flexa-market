import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
  formatBeautyDateTime,
  formatBeautyMoney,
  payBeautyAppointment,
  rescheduleBeautyAppointment,
  submitBeautyReview,
  verifyBeautyAppointmentPayment,
  type BeautyAppointment,
} from "@/lib/beautyApi";
import { presentBeautyPayment } from "@/lib/beautyStripePay";
import { beautyTheme as T } from "@/lib/beautyTheme";

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const CANCELLED = new Set(["cancelled", "cancelled_by_customer", "cancelled_by_business"]);

type ApptFilter = "all" | "upcoming" | "pending" | "past" | "payment";

function needsPayment(a: BeautyAppointment): boolean {
  if (a.paymentStatus === "pay_at_location") return false;
  if (["paid", "deposit_paid", "refunded"].includes(String(a.paymentStatus))) return false;
  return ["pending_confirmation", "confirmed", "rescheduled"].includes(String(a.status));
}

export default function BeautyMyAppointmentsScreen() {
  const { t } = useLanguage();
  const { token, user } = useAuth();
  const router = useRouter();
  const { id: focusId } = useLocalSearchParams<{ id?: string }>();
  const highlightId = Number(focusId) || 0;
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
  const [filter, setFilter] = useState<ApptFilter>("all");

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

  const summary = useMemo(() => {
    const now = Date.now();
    let upcoming = 0;
    let pending = 0;
    let completed = 0;
    let unpaid = 0;
    for (const a of rows) {
      if (a.status === "pending_confirmation") pending += 1;
      if (a.status === "completed") completed += 1;
      if (needsPayment(a)) unpaid += 1;
      const ts = new Date(a.startsAt).getTime();
      if (ts > now && !CANCELLED.has(a.status) && a.status !== "completed") upcoming += 1;
    }
    return { total: rows.length, upcoming, pending, completed, unpaid };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const now = Date.now();
    return rows.filter((a) => {
      switch (filter) {
        case "upcoming":
          return (
            new Date(a.startsAt).getTime() > now &&
            !CANCELLED.has(a.status) &&
            a.status !== "completed"
          );
        case "pending":
          return a.status === "pending_confirmation";
        case "past":
          return (
            a.status === "completed" ||
            CANCELLED.has(a.status) ||
            new Date(a.startsAt).getTime() <= now
          );
        case "payment":
          return needsPayment(a);
        default:
          return true;
      }
    });
  }, [rows, filter]);

  const filterChips: Array<{ key: ApptFilter; label: string }> = [
    { key: "all", label: t("common_all") || "All" },
    { key: "upcoming", label: t("beauty_upcoming") || "Upcoming" },
    { key: "pending", label: t("beauty_pending") },
    { key: "past", label: t("beauty_past") || "Past" },
    { key: "payment", label: t("beauty_paymentDue") || "Payment" },
  ];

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
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load().finally(() => setRefreshing(false));
            }}
            tintColor={FOREST}
          />
        }
      >
        <LinearGradient
          colors={[FOREST, FOREST_DARK]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <Text style={styles.heroEyebrow}>{t("beauty_myAppointmentsTitle")}</Text>
          <Text style={styles.heroTitle}>{t("beauty_myAppointmentsSubtitle")}</Text>
          {!loading && rows.length > 0 ? (
            <View style={styles.heroPill}>
              <Feather name="calendar" size={14} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>
                {summary.total} {t("beauty_appointments")}
              </Text>
            </View>
          ) : null}
        </LinearGradient>

        {!loading && rows.length > 0 ? (
          <View style={styles.statsGrid}>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.total}</Text>
              <Text style={styles.statLabel}>{t("common_all") || "Total"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.upcoming}</Text>
              <Text style={styles.statLabel}>{t("beauty_upcoming") || "Upcoming"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.pending}</Text>
              <Text style={styles.statLabel}>{t("beauty_pending")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.unpaid}</Text>
              <Text style={styles.statLabel}>{t("beauty_paymentDue") || "Payment"}</Text>
            </View>
          </View>
        ) : null}

        {!loading && rows.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
            {filterChips.map((chip) => {
              const selected = filter === chip.key;
              return (
                <Pressable
                  key={chip.key}
                  style={[styles.chip, selected && styles.chipActive, { marginRight: 8 }]}
                  onPress={() => setFilter(chip.key)}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextActive]}>{chip.label}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {loading ? (
          <ActivityIndicator color={FOREST} style={{ marginTop: 24 }} />
        ) : error ? (
          <Text style={styles.err}>{error}</Text>
        ) : rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.text}>{t("beauty_noAppointments")}</Text>
            <Pressable style={styles.primaryBtn} onPress={() => router.push("/beauty/discover" as any)}>
              <Text style={styles.primaryBtnText}>{t("beauty_tabDiscover")}</Text>
            </Pressable>
          </View>
        ) : filteredRows.length === 0 ? (
          <Text style={styles.mutedCenter}>{t("beauty_noAppointments")}</Text>
        ) : (
          filteredRows.map((a) => (
            <View key={a.id} style={[styles.card, highlightId === a.id ? { borderColor: FOREST, borderWidth: 2 } : null]}>
              <View style={styles.rowBetween}>
                <View style={styles.idRow}>
                  <View style={styles.iconTile}>
                    <Feather name="hash" size={14} color={FOREST_DARK} />
                  </View>
                  <Text style={styles.title}>#{a.id}</Text>
                </View>
                <Text style={styles.badge}>{beautyStatusLabel(a.status)}</Text>
              </View>
              <Text style={styles.svc}>{a.serviceNameSnapshot || t("beauty_services")}</Text>
              <View style={styles.metaRow}>
                <Feather name="clock" size={13} color={T.muted} />
                <Text style={styles.muted}>
                  {formatBeautyDateTime(a.startsAt, a.timezone)}
                  {a.timezone ? ` · ${t("beauty_salonLocalTime") || "Heure locale du salon"}` : ""}
                </Text>
              </View>
              <View style={styles.metaRow}>
                <Feather name="dollar-sign" size={13} color={T.muted} />
                <Text style={styles.muted}>{formatBeautyMoney(a.total, a.currency)}</Text>
              </View>
              {a.paymentStatus ? (
                <View style={styles.metaRow}>
                  <Feather name="credit-card" size={13} color={T.muted} />
                  <Text style={styles.muted}>{beautyStatusLabel(a.paymentStatus)}</Text>
                </View>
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
  scrollContent: { paddingBottom: 28 },
  hero: {
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    borderRadius: 16,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: "800",
    color: "rgba(255,255,255,0.75)",
    letterSpacing: 0.8,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  heroTitle: { fontSize: 16, fontWeight: "700", color: MINT, lineHeight: 22 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    marginTop: 12,
    backgroundColor: MINT,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  heroPillText: { fontSize: 12, fontWeight: "800", color: FOREST_DARK },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  statTile: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: MINT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#A7F3D0",
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: "center",
  },
  statVal: { fontWeight: "900", color: FOREST_DARK, fontSize: 16 },
  statLabel: { color: "#64748B", fontSize: 10, marginTop: 4, fontWeight: "700", textAlign: "center" },
  chipRow: { marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  chipActive: { backgroundColor: FOREST, borderColor: FOREST },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  text: { fontWeight: "700", color: T.ink },
  emptyCard: {
    backgroundColor: T.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    gap: 12,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 16,
    backgroundColor: ORANGE,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  card: {
    backgroundColor: T.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  idRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconTile: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: MINT,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  badge: {
    color: FOREST,
    fontWeight: "700",
    fontSize: 11,
    textTransform: "capitalize",
    backgroundColor: MINT,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  svc: { fontWeight: "700", color: T.ink, marginTop: 10, fontSize: 14 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  muted: { color: T.muted, fontSize: 12 },
  mutedCenter: { color: T.muted, textAlign: "center", marginTop: 16, fontWeight: "600" },
  actions: { marginTop: 12, gap: 8 },
  payBtn: {
    alignSelf: "flex-start",
    backgroundColor: FOREST,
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
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: T.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  refreshBtnText: { color: T.ink, fontWeight: "800", fontSize: 13 },
  cancel: { alignSelf: "flex-start", paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
  reviewBtn: {
    alignSelf: "flex-start",
    backgroundColor: MINT,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  reviewBtnText: { color: FOREST_DARK, fontWeight: "800", fontSize: 13 },
  reviewBox: { marginTop: 10, gap: 8 },
  input: {
    backgroundColor: MINT,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#A7F3D0",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: T.ink,
  },
  err: { color: "#b91c1c", marginTop: 12 },
});