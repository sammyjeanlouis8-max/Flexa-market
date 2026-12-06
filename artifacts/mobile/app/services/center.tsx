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
import { ServicesShell } from "@/components/services/ServicesShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  servicesStatusLabel,
  fetchServicesCenterBookings,
  fetchServicesCenterOverview,
  fetchMyServicesBusinesses,
  formatServicesMoney,
  patchServicesBookingStatus,
  updateMyServicesBusiness,
  type ServicesBooking,
  type ServicesBusiness,
  type ServicesCenterStats,
} from "@/lib/servicesApi";
import { servicesTheme as T } from "@/lib/servicesTheme";

const LINKS = [
  { path: "/services/center-services", titleKey: "services_services", bodyKey: "services_servicesManage" },
  { path: "/services/center-staff", titleKey: "services_staff", bodyKey: "services_staffManage" },
  { path: "/services/center-portfolio", titleKey: "services_portfolio", bodyKey: "services_portfolioManage" },
  { path: "/services/center-calendar", titleKey: "services_calendar", bodyKey: "services_calendarSubtitle" },
  { path: "/services/center-revenue", titleKey: "services_revenue", bodyKey: "services_revenueManage" },
  { path: "/services/center-quotes", titleKey: "services_quotes", bodyKey: "services_quotesManage" },
  { path: "/services/center-reviews", titleKey: "services_reviews", bodyKey: "services_reviewsManage" },
  { path: "/services/center-settings", titleKey: "services_settings", bodyKey: "services_settingsManage" },
] as const;

export default function ServicesCenterScreen() {
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ businessId?: string }>();
  const bidParam = Number(params.businessId) || 0;

  const [mine, setMine] = useState<ServicesBusiness[]>([]);
  const [stats, setStats] = useState<ServicesCenterStats | null>(null);
  const [bookings, setBookings] = useState<ServicesBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const active = mine.find((b) => (bidParam ? b.id === bidParam : true)) ?? mine[0];

  const load = useCallback(async () => {
    setMsg(null);
    try {
      const list = await fetchMyServicesBusinesses({ token });
      setMine(list);
      const current = list.find((b) => (bidParam ? b.id === bidParam : true)) ?? list[0];
      if (current) {
        const [overview, appts] = await Promise.all([
          fetchServicesCenterOverview(current.id, { token }),
          fetchServicesCenterBookings(current.id, { token }, { limit: 8 }),
        ]);
        setStats(overview.stats);
        setBookings(appts);
      } else {
        setStats(null);
        setBookings([]);
      }
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
    }
  }, [token, bidParam, t]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
    }, [load]),
  );

  async function toggleClosed() {
    if (!active || !token) return;
    try {
      const updated = await updateMyServicesBusiness(
        active.id,
        { temporarilyClosed: !active.temporarilyClosed },
        { token },
      );
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
    }
  }

  async function submitForReview() {
    if (!active || !token) return;
    try {
      const updated = await updateMyServicesBusiness(active.id, { submit: true }, { token });
      setMine((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
      setMsg(t("services_submitted"));
    } catch (e: any) {
      setMsg(e?.message || t("services_submitFailed"));
    }
  }

  async function setApptStatus(id: number, status: string) {
    if (!token) return;
    try {
      const updated = await patchServicesBookingStatus(id, status, { token });
      setBookings((prev) => prev.map((a) => (a.id === id ? updated : a)));
      if (active) {
        const overview = await fetchServicesCenterOverview(active.id, { token });
        setStats(overview.stats);
      }
    } catch (e: any) {
      setMsg(e?.message || t("services_loadError"));
    }
  }

  return (
    <ServicesShell title={t("services_centerTitle")} subtitle={t("services_centerSubtitle")} scroll={false}>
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
        contentContainerStyle={{ paddingBottom: 28 }}
      >
        {loading ? (
          <ActivityIndicator color={T.accent} style={{ marginTop: 24 }} />
        ) : mine.length === 0 ? (
          <>
            <Text style={styles.text}>{t("services_noBusiness")}</Text>
            <Pressable testID="auto-center-a961d904" style={styles.btn} onPress={() => router.push("/services/onboarding" as any)}>
              <Text style={styles.btnText}>{t("services_addBusiness")}</Text>
            </Pressable>
            <Pressable testID="auto-center-3ff23d01" style={[styles.outlineBtn, { marginTop: 10 }]} onPress={() => router.push("/services/verification" as any)}>
              <Text style={styles.outlineBtnText}>
                {t("services_verificationTitle") || "Provider identity verification"}
              </Text>
            </Pressable>
          </>
        ) : !active ? (
          <Text style={styles.text}>{t("services_notFound")}</Text>
        ) : (
          <>
            <Pressable
              style={[styles.btn, { marginBottom: 10 }]}
              onPress={() =>
                router.push({
                  pathname: "/services/center-services",
                  params: { businessId: String(active.id), add: "1" },
                } as any)
              }
              testID="services-center-add-service"
            >
              <Text style={styles.btnText}>{t("services_addService") || "+ Add Service"}</Text>
            </Pressable>
            <Pressable
              style={[styles.outlineBtn, { marginBottom: 12 }]}
              onPress={() => router.push("/services/verification" as any)}
              testID="services-center-verification"
            >
              <Text style={styles.outlineBtnText}>
                {t("services_verificationTitle") || "Complete identity verification"}
              </Text>
            </Pressable>
            {mine.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                {mine.map((b) => {
                  const selected = b.id === active.id;
                  return (
                    <Pressable testID="auto-center-9f60adce"
                      key={b.id}
                      style={[styles.chip, selected && styles.chipActive, { marginRight: 8 }]}
                      onPress={() => router.setParams({ businessId: String(b.id) } as any)}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextActive]}>{b.name}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.title}>{active.name}</Text>
              <Text style={styles.muted}>
                {servicesStatusLabel(active.status)}
                {active.temporarilyClosed ? ` · ${t("services_closed")}` : ""}
              </Text>
              <View style={styles.actions}>
                <Pressable testID="auto-center-bc3fe189" style={styles.outlineBtn} onPress={() => void toggleClosed()}>
                  <Text style={styles.outlineBtnText}>
                    {active.temporarilyClosed ? t("services_markOpen") : t("services_markClosed")}
                  </Text>
                </Pressable>
                {["draft", "additional_info_required", "rejected"].includes(active.status) ? (
                  <Pressable testID="auto-center-f1847e8e" style={styles.btn} onPress={() => void submitForReview()}>
                    <Text style={styles.btnText}>{t("services_submitReview")}</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statVal}>{stats?.todayBookings ?? 0}</Text>
                <Text style={styles.statLabel}>{t("services_today")}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statVal}>{stats?.pendingConfirmation ?? 0}</Text>
                <Text style={styles.statLabel}>{t("services_pending")}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statVal}>
                  {formatServicesMoney(stats?.revenue ?? 0, active.currency || "USD")}
                </Text>
                <Text style={styles.statLabel}>{t("services_revenue")}</Text>
              </View>
            </View>

            {LINKS.map((link) => (
              <Pressable testID="auto-center-70e36282"
                key={link.path}
                style={styles.linkCard}
                onPress={() =>
                  router.push({ pathname: link.path, params: { businessId: String(active.id) } } as any)
                }
              >
                <Text style={styles.linkTitle}>{t(link.titleKey)}</Text>
                <Text style={styles.muted}>{t(link.bodyKey)}</Text>
              </Pressable>
            ))}

            <Text style={styles.section}>{t("services_recentBookings")}</Text>
            {bookings.length === 0 ? (
              <Text style={styles.muted}>{t("services_noBookings")}</Text>
            ) : (
              bookings.map((a) => (
                <View key={a.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.title}>#{a.id}</Text>
                    <Text style={styles.badge}>{servicesStatusLabel(a.status)}</Text>
                  </View>
                  <Text style={styles.muted}>
                    {a.serviceNameSnapshot || "Service"} · {new Date(a.startsAt).toLocaleString()}
                  </Text>
                  {a.status === "pending_confirmation" ? (
                    <View style={styles.actions}>
                      <Pressable testID="auto-center-3bd012d8" style={styles.btn} onPress={() => void setApptStatus(a.id, "confirmed")}>
                        <Text style={styles.btnText}>{t("services_confirm")}</Text>
                      </Pressable>
                      <Pressable testID="auto-center-2d5ef9a9"
                        style={styles.outlineBtn}
                        onPress={() => void setApptStatus(a.id, "cancelled_by_business")}
                      >
                        <Text style={styles.outlineBtnText}>{t("services_cancel")}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {a.status === "confirmed" ? (
                    <Pressable testID="auto-center-44a4afb1" style={styles.outlineBtn} onPress={() => void setApptStatus(a.id, "checked_in")}>
                      <Text style={styles.outlineBtnText}>{t("services_checkIn")}</Text>
                    </Pressable>
                  ) : null}
                  {["checked_in", "in_progress"].includes(a.status) ? (
                    <Pressable testID="auto-center-3a581938" style={styles.btn} onPress={() => void setApptStatus(a.id, "completed")}>
                      <Text style={styles.btnText}>{t("services_complete")}</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))
            )}

            {msg ? <Text style={styles.msg}>{msg}</Text> : null}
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
  title: { fontWeight: "800", color: T.ink, fontSize: 15 },
  muted: { color: T.muted, fontSize: 12, marginTop: 4 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  btn: {
    backgroundColor: T.accent,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    alignSelf: "flex-start",
  },
  btnText: { color: T.white, fontWeight: "800", fontSize: 13 },
  outlineBtn: {
    backgroundColor: T.white,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
    alignSelf: "flex-start",
  },
  outlineBtnText: { color: T.ink, fontWeight: "800", fontSize: 13 },
  statsRow: { flexDirection: "row", gap: 8, marginVertical: 8 },
  stat: {
    flex: 1,
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  statVal: { fontWeight: "900", color: T.ink, fontSize: 16 },
  statLabel: { color: T.muted, fontSize: 11, marginTop: 4, fontWeight: "600" },
  linkCard: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  linkTitle: { fontWeight: "800", color: T.ink, fontSize: 15 },
  section: { marginTop: 16, marginBottom: 8, fontWeight: "800", fontSize: 16, color: T.ink },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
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
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: T.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  chipActive: { backgroundColor: T.accent, borderColor: T.accent },
  chipText: { color: T.ink, fontWeight: "700", fontSize: 12 },
  chipTextActive: { color: T.white },
  msg: { color: T.accent, marginTop: 10, fontWeight: "700" },
});
