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

const FOREST = "#146C43";
const FOREST_DARK = "#0F5434";
const MINT = "#ECFDF5";
const ORANGE = "#F97316";

const CANCELLED = new Set(["cancelled", "cancelled_by_customer", "cancelled_by_business"]);

type BookingFilter = "all" | "upcoming" | "pending" | "past" | "payment";

function needsPayment(status?: string | null): boolean {
  const s = String(status || "").toLowerCase();
  return !s || s === "unpaid" || s === "pending" || s === "requires_payment" || s === "failed";
}

export default function ServicesMyBookingsScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { id: focusId } = useLocalSearchParams<{ id?: string }>();
  const highlightId = Number(focusId) || 0;
  const [rows, setRows] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewFor, setReviewFor] = useState<number | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [filter, setFilter] = useState<BookingFilter>("all");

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

  const summary = useMemo(() => {
    const now = Date.now();
    let upcoming = 0;
    let pending = 0;
    let completed = 0;
    let unpaid = 0;
    for (const a of rows) {
      if (a.status === "pending_confirmation") pending += 1;
      if (a.status === "completed") completed += 1;
      if (needsPayment(a.paymentStatus) && a.status !== "cancelled" && a.status !== "completed") unpaid += 1;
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
          return needsPayment(a.paymentStatus) && a.status !== "cancelled" && a.status !== "completed";
        default:
          return true;
      }
    });
  }, [rows, filter]);

  const filterChips: Array<{ key: BookingFilter; label: string }> = [
    { key: "all", label: t("common_all") || "All" },
    { key: "upcoming", label: t("services_upcoming") || "Upcoming" },
    { key: "pending", label: t("services_pending") },
    { key: "past", label: t("services_past") || "Past" },
    { key: "payment", label: t("services_paymentDue") || "Payment" },
  ];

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
          <Text style={styles.heroEyebrow}>{t("services_myBookingsTitle")}</Text>
          <Text style={styles.heroTitle}>{t("services_myBookingsSubtitle")}</Text>
          {!loading && rows.length > 0 ? (
            <View style={styles.heroPill}>
              <Feather name="bookmark" size={14} color={FOREST_DARK} />
              <Text style={styles.heroPillText}>
                {summary.total} {t("services_bookings") || "bookings"}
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
              <Text style={styles.statLabel}>{t("services_upcoming") || "Upcoming"}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.pending}</Text>
              <Text style={styles.statLabel}>{t("services_pending")}</Text>
            </View>
            <View style={styles.statTile}>
              <Text style={styles.statVal}>{summary.unpaid}</Text>
              <Text style={styles.statLabel}>{t("services_paymentDue") || "Payment"}</Text>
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
            <Text style={styles.text}>{t("services_noBookings")}</Text>
            <Pressable testID="auto-my-bookings-a684278a" style={styles.primaryBtn} onPress={() => router.push("/services/discover" as any)}>
              <Text style={styles.primaryBtnText}>{t("services_tabDiscover")}</Text>
            </Pressable>
            <Pressable style={styles.quotesLink} onPress={() => router.push("/services/my-quotes" as any)}>
              <Text style={styles.safetyLinkText}>{t("services_myQuotes") || "My quotes"}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Pressable style={styles.quotesLink} onPress={() => router.push("/services/my-quotes" as any)}>
              <Text style={styles.safetyLinkText}>{t("services_myQuotes") || "My quotes"}</Text>
            </Pressable>
            {filteredRows.length === 0 ? (
              <Text style={styles.mutedCenter}>{t("services_noBookings")}</Text>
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
                    <Text style={styles.badge}>{servicesStatusLabel(a.status)}</Text>
                  </View>
                  <Text style={styles.svc}>{a.serviceNameSnapshot || t("services_services")}</Text>
                  <View style={styles.metaRow}>
                    <Feather name="clock" size={13} color={T.muted} />
                    <Text style={styles.muted}>
                      {new Date(a.startsAt).toLocaleString()} · {formatServicesMoney(a.total, a.currency)}
                    </Text>
                  </View>
                  {a.paymentStatus ? (
                    <View style={styles.metaRow}>
                      <Feather name="credit-card" size={13} color={T.muted} />
                      <Text style={styles.muted}>{servicesStatusLabel(a.paymentStatus)}</Text>
                    </View>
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
              ))
            )}
          </>
        )}
      </ScrollView>
    </ServicesShell>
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
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" },
  pinBtn: {
    backgroundColor: ORANGE,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  payBtn: {
    backgroundColor: FOREST,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reviewBtn: {
    backgroundColor: MINT,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  reviewBtnText: { color: FOREST_DARK, fontWeight: "800", fontSize: 12 },
  pinBtnText: { color: T.white, fontWeight: "800", fontSize: 12 },
  safetyLink: { paddingVertical: 8, paddingHorizontal: 4 },
  safetyLinkText: { color: FOREST, fontWeight: "800", fontSize: 12 },
  quotesLink: { paddingVertical: 8, marginBottom: 4 },
  cancel: { paddingVertical: 8 },
  cancelText: { color: "#b91c1c", fontWeight: "800", fontSize: 13 },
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